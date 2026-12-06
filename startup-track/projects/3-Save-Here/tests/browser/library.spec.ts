import { expect, test, type Page } from "@playwright/test";

type SavedItem = ReturnType<typeof item>;
function item(index: number) {
  return { id: `item-${index}`, title: `Saved recipe ${index}`, title_source: "source", thumbnail_url: index === 0 ? "https://images.example.invalid/tall.svg" : null as string | null,
    user_note: "For the weekend", original_url: "https://example.invalid/post", canonical_url: null, source_domain: "example.invalid", content_type: "article", intent: "unknown", capture_quality: "metadata", status: "pending", processing_status: "partial", saved_at: "2026-12-01T00:00:00.000Z", topics: [] as string[],
    ai_metadata: { preview_description: "Full ingredients.\n\n" + "A cooking instruction. ".repeat(80) + "FINAL RECIPE STEP", description_source: "structured" } as Record<string, unknown> };
}
type Fixture = { items: SavedItem[]; retry?: string; retryWait?: Promise<void>; expired?: boolean; saveFails?: boolean; requests: number };
async function openLibrary(page: Page, count = 2) {
  page.on("pageerror", (error) => console.error("BROWSER ERROR", error.message));
  const state: Fixture = { items: Array.from({ length: count }, (_, i) => item(i)), requests: 0 };
  const user = { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1", aud: "authenticated", role: "authenticated", email: "synthetic@example.invalid", app_metadata: { provider: "google" }, user_metadata: {}, created_at: "2026-12-01T00:00:00Z" };
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const access = `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ sub: user.id, aud: "authenticated", role: "authenticated", exp: Math.floor(Date.now() / 1000) + 3600 })}.synthetic-signature`;
  await page.addInitScript(({ user, access }) => localStorage.setItem("sb-fixture-auth-token", JSON.stringify({ access_token: access, refresh_token: "synthetic-refresh", token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user })), { user, access });
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (process.env.DEBUG_BROWSER) console.log("REQUEST", Date.now(), route.request().method(), url.hostname, url.pathname);
    if (url.hostname === "images.example.invalid") {
      await new Promise((resolve) => setTimeout(resolve, 350));
      return route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="700"><rect width="400" height="700" fill="#485d35"/></svg>' });
    }
    if (url.hostname === "fixture.supabase.co") {
      if (url.pathname === "/auth/v1/user") return route.fulfill({ json: user });
      if (url.pathname === "/rest/v1/items") return route.fulfill({ json: state.items });
      return route.fulfill({ json: [] });
    }
    if (url.hostname !== "127.0.0.1") return route.abort();
    if (url.pathname === "/api/auth/config") return route.fulfill({ json: { url: "https://fixture.supabase.co", anonKey: "synthetic-public-key-for-browser-tests" } });
    if (/\/v1\/items\/[^/]+\/assets$/.test(url.pathname)) return route.fulfill({ json: { assets: [] } });
    if (/\/v1\/items\/[^/]+\/reprocess$/.test(url.pathname)) {
      state.requests++;
      if (state.retryWait) await state.retryWait;
      if (state.expired) return route.fulfill({ status: 401, json: { error: "Your session expired. Please sign in again." } });
      const outcome = state.retry || "updated";
      if (outcome === "updated") state.items[0] = { ...state.items[0], title: "Updated travel guide", ai_metadata: { preview_description: "A hotel stay in Munnar", description_source: "structured" } };
      const message = outcome === "updated" ? "Details refreshed." : outcome === "unchanged" ? "Details checked. No additional public details were found." : outcome === "unavailable" ? "Refresh completed, but details couldn’t be retrieved. Your saved link is unchanged. The source restricts public access." : "The source took too long. Try again shortly.";
      return route.fulfill({ status: outcome === "temporary_failure" ? 503 : 200, json: { result: outcome, message } });
    }
    if (/\/v1\/items\/[^/]+$/.test(url.pathname) && route.request().method() === "PATCH") {
      if (state.saveFails) return route.fulfill({ status: 503, json: { error: "Could not save title" } });
      const id = url.pathname.split("/").at(-1);
      const body = route.request().postDataJSON();
      const entry = state.items.find((row) => row.id === id)!;
      Object.assign(entry, body, { title_source: "user" });
      return route.fulfill({ json: { item: entry } });
    }
    if (url.pathname === "/v1/search") return route.fulfill({ json: { results: [] } });
    if (url.pathname === "/api/share") { state.items.unshift({ ...item(99), thumbnail_url: null }); return route.fulfill({ json: { saved: true, result: "created" } }); }
    return route.continue();
  });
  await page.goto("/");
  await expect(page.getByText(`${count} saved ${count === 1 ? "item" : "items"}`, { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(page.locator(".library-loading")).toHaveCount(0, { timeout: 30_000 });
  await expect(page.locator(".personal-grid .media-card")).toHaveCount(count);
  return state;
}

for (const count of [0, 1, 2, 3, 9]) {
  test(`masonry places ${count} saves without overlaps`, async ({ page }) => {
    await openLibrary(page, count);
    const cards = page.locator(".personal-grid .media-card");
    if (!count) { await expect(page.getByText("Your first save is waiting.")).toBeVisible(); return; }
    await expect(page.locator('.masonry-grid[data-measured="true"]')).toBeVisible();
    await expect.poll(async () => cards.first().locator("img").evaluateAll((imgs) => imgs.every((img) => (img as HTMLImageElement).complete))).toBe(true);
    await page.waitForTimeout(100);
    const boxes = await cards.evaluateAll((nodes) => nodes.map((node) => { const box = node.getBoundingClientRect(); return { x: box.x, y: box.y, right: box.right, bottom: box.bottom }; }));
    if (count > 1) { expect(boxes[1].x).toBeGreaterThan(boxes[0].x); expect(Math.abs(boxes[0].y - boxes[1].y)).toBeLessThan(2); }
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const overlap = Math.min(boxes[i].right, boxes[j].right) - Math.max(boxes[i].x, boxes[j].x) > 1 && Math.min(boxes[i].bottom, boxes[j].bottom) - Math.max(boxes[i].y, boxes[j].y) > 1;
      expect(overlap).toBe(false);
    }
  });
}

test("edits titles only in the detail popup and persists after reload", async ({ page }) => {
  await openLibrary(page);
  await expect(page.locator(".personal-grid textarea, .personal-grid input")).toHaveCount(0);
  await page.locator(".personal-grid .card-title").first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Edit title", exact: true }).click();
  const title = dialog.getByRole("textbox", { name: "Title", exact: true });
  await expect(title).toBeFocused();
  await title.fill("A cancelled title");
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.locator(".personal-grid .card-title").first()).toHaveText("Saved recipe 0");
  await dialog.getByRole("button", { name: "Edit title", exact: true }).click();
  await title.fill(Array(30).fill("a").join(" "));
  await expect(dialog.getByRole("button", { name: "Save title", exact: true })).toBeDisabled();
  await expect(dialog.getByRole("alert")).toContainText("under 30");
  await title.fill("Hotel stays in Munnar");
  await dialog.screenshot({ path: `test-results/title-editor-${test.info().project.name}.png` });
  await dialog.getByRole("button", { name: "Save title", exact: true }).click();
  await expect(dialog.getByText("Title saved.", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Close details" }).click();
  await expect(page.locator(".personal-grid .card-title").first()).toHaveText("Hotel stays in Munnar");
  await page.reload();
  await expect(page.locator(".personal-grid .card-title").first()).toHaveText("Hotel stays in Munnar", { timeout: 30_000 });
});

test("keeps failed title edits and allows cancel", async ({ page }) => {
  const state = await openLibrary(page); state.saveFails = true;
  await page.locator(".personal-grid .card-title").first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Edit title", exact: true }).click();
  await dialog.getByRole("textbox", { name: "Title", exact: true }).fill("Unsaved title");
  await dialog.getByRole("button", { name: "Save title", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("not saved");
  await expect(dialog.getByRole("textbox", { name: "Title", exact: true })).toHaveValue("Unsaved title");
});

test("shows the full extracted description with see more and see less", async ({ page }) => {
  await openLibrary(page); await page.locator(".personal-grid .card-title").first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator(".full-description")).not.toContainText("FINAL RECIPE STEP");
  await dialog.getByRole("button", { name: "See more", exact: true }).click();
  await expect(dialog.locator(".full-description")).toContainText("FINAL RECIPE STEP");
  await dialog.getByRole("button", { name: "See less", exact: true }).click();
  await expect(dialog.locator(".full-description")).not.toContainText("FINAL RECIPE STEP");
});

for (const outcome of ["updated", "unchanged", "unavailable", "temporary_failure"]) {
  test(`retry explains ${outcome} and updates an open detail view`, async ({ page }) => {
    const state = await openLibrary(page); state.retry = outcome;
    let releaseRetry = () => {};
    state.retryWait = new Promise<void>((resolve) => { releaseRetry = resolve; });
    await page.locator(".personal-grid .card-title").first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "Refresh details", exact: true }).click();
    try { await expect(dialog.getByRole("button", { name: "Refreshing…", exact: true })).toBeDisabled(); } finally { releaseRetry(); }
    if (outcome === "updated") {
      await expect(dialog.getByRole("heading", { name: "Updated travel guide" })).toBeVisible();
      await expect(dialog.locator(".suggested-tags")).toContainText("travel");
      await expect(dialog.locator(".full-description")).toContainText("Munnar");
    } else await expect(dialog.locator('[role="status"]')).toContainText(outcome === "unchanged" ? "No additional" : outcome === "unavailable" ? "restricts" : "too long");
    expect(state.requests).toBe(1);
    await dialog.getByRole("button", { name: "Close details" }).click();
    if (outcome === "updated") await expect(page.locator(".personal-grid .card-title").first()).toHaveText("Updated travel guide");
    else await expect(page.locator(".personal-grid")).not.toContainText(outcome === "unchanged" ? "No additional" : outcome === "unavailable" ? "restricts" : "too long");
  });
}

test("explains an expired session without losing the save", async ({ page }) => {
  const state = await openLibrary(page); state.expired = true;
  await page.locator(".personal-grid .card-title").first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Refresh details", exact: true }).click();
  await expect(dialog.locator('[role="status"]')).toContainText("session expired");
  await expect(dialog.getByRole("heading", { name: "Saved recipe 0" })).toBeVisible();
});

test("reflows after saving and filtering without putting two cards in one column", async ({ page }) => {
  await openLibrary(page, 1);
  await page.getByRole("textbox", { name: "Paste a link" }).fill("https://example.invalid/new");
  await page.getByRole("button", { name: "Save link", exact: true }).click();
  const cards = page.locator(".personal-grid .media-card");
  await expect(cards).toHaveCount(2);
  await expect.poll(async () => { const first = await cards.nth(0).boundingBox(); const second = await cards.nth(1).boundingBox(); return first && second && second.x > first.x && Math.abs(first.y - second.y) < 2; }).toBeTruthy();
  await page.getByRole("textbox", { name: "Search your saved items" }).fill("recipe 99");
  await expect(cards).toHaveCount(1);
  await page.getByRole("textbox", { name: "Search your saved items" }).fill("");
  await expect(cards).toHaveCount(2);
  await page.screenshot({ path: `test-results/masonry-${test.info().project.name}.png`, fullPage: true });
});


test("refresh status stays in details for restricted sources", async ({ page }) => {
  const state = await openLibrary(page); state.items[0].processing_status = "failed"; state.retry = "unavailable";
  await page.reload();
  const grid = page.locator(".personal-grid");
  await grid.locator(".card-title").first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Refresh details", exact: true }).click();
  await expect(dialog.locator('[role="status"]')).toContainText("restricts public access");
  await dialog.getByRole("button", { name: "Close details" }).click();
  await expect(grid.getByRole("button", { name: "Refresh details", exact: true })).toHaveCount(0);
  await expect(grid).not.toContainText("restricts public access");
  await expect(grid.getByRole("button", { name: "Add evidence", exact: true })).toHaveCount(0);
  expect(state.requests).toBe(1);
});

test("popup traps focus and Escape returns to its card", async ({ page }) => {
  await openLibrary(page);
  const card = page.locator(".personal-grid .media-card").first();
  await card.focus(); await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: "Close details" })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(dialog.getByRole("link", { name: "Open original source" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("button", { name: "Close details" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(card).toBeFocused();
});

test("keeps cleaned legacy social descriptions in details", async ({ page }) => {
  const state = await openLibrary(page, 1);
  state.items[0] = { ...state.items[0], title: "AI Engineer in 2027", original_url: "https://www.instagram.com/reel/id/", source_domain: "www.instagram.com", thumbnail_url: null,
    ai_metadata: { preview_description: '16K likes, 7,494 comments - khaliladib11 on October 29, 2026: "Want to be AI Engineer in 2027?\\n\\nComment project bellow and I will send you the full list".' } };
  await page.reload();
  const card = page.locator(".personal-grid .media-card");
  await expect(card.locator(".metadata-summary")).toHaveCount(0);
  await expect(card).not.toContainText("Comment project bellow");
  await expect(card).not.toContainText("7,494");
  await card.locator(".card-title").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator(".full-description")).toHaveText("Want to be AI Engineer in 2027?\n\nComment project bellow and I will send you the full list");
  await expect(dialog.locator(".full-description")).not.toContainText("khaliladib11");
  await dialog.locator(".full-description").scrollIntoViewIfNeeded();
  await dialog.screenshot({ path: `test-results/clean-caption-${test.info().project.name}.png` });
});

test("detail actions copy the original URL without rendering the domain/status row", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (value: string) => { (window as Window & { copiedUrl?: string }).copiedUrl = value; } } }));
  const state = await openLibrary(page, 1);
  const original = "https://youtube.com/watch?v=abc&t=124&list=xyz#chapter";
  state.items[0].original_url = original;
  state.items[0].canonical_url = "https://youtube.com/watch?v=abc";
  state.items[0].source_domain = "youtube.com";
  await page.reload();
  await page.locator(".personal-grid .card-title").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator(".detail-source")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Copy link", exact: true }).click();
  await expect(dialog.getByText("Copied", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => (window as Window & { copiedUrl?: string }).copiedUrl)).toBe(original);
  await expect(dialog.getByRole("link", { name: "Open original source" })).toHaveAttribute("href", original);
});

test("clipboard denial shows a useful failure instead of Copied", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async () => { throw new Error("Denied"); } } }));
  await openLibrary(page, 1);
  await page.locator(".personal-grid .card-title").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Copy link", exact: true }).click();
  await expect(dialog.getByText("Couldn’t copy the link. Try Share or Open original.", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Copied", { exact: true })).toHaveCount(0);
});

test("PDF excerpts are identified separately from complete post descriptions", async ({ page }) => {
  const state = await openLibrary(page, 1);
  state.items[0].ai_metadata = { preview_description: "A PDF excerpt", description_source: "pdf_excerpt", excerpt_pages: 10, description_truncated: true };
  state.items[0].content_type = "pdf";
  await page.reload();
  await page.locator(".personal-grid .card-title").click();
  await expect(page.getByRole("dialog").getByText("PDF text excerpt from the first 10 pages. Open the original for the complete document.", { exact: true })).toBeVisible();
});
