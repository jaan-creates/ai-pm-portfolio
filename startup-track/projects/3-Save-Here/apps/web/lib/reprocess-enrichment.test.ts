import { beforeEach, describe, expect, it, vi } from "vitest";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import type { SupabaseClient } from "@supabase/supabase-js";
import { refreshCapturedItem } from "./link-enrichment";
const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("node:https", () => ({ get }));
vi.mock("node:dns/promises", () => ({ lookup: vi.fn().mockResolvedValue([{ address: "8.8.8.8", family: 4 }]) }));

function fixture(overrides: Record<string, unknown> = {}, conflict = false) {
  const item = { title: "Saved article", title_source: "source", topics: [], thumbnail_url: null, ai_metadata: {}, updated_at: "2026-12-01T00:00:00Z", ...overrides };
  const read = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), is: vi.fn().mockReturnThis(), maybeSingle: vi.fn().mockResolvedValue({ data: item, error: null }) };
  const write = { eq: vi.fn().mockReturnThis(), is: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(), maybeSingle: vi.fn().mockResolvedValue({ data: conflict ? null : { id: "item" }, error: null }) };
  const update = vi.fn().mockReturnValue(write);
  return { client: { from: vi.fn().mockReturnValueOnce(read).mockReturnValueOnce({ update }) } as unknown as SupabaseClient, update, write };
}
function page(status: number, html = "", timeout = false) {
  get.mockImplementation((_options, callback) => {
    const request = Object.assign(new EventEmitter(), { destroy: vi.fn() });
    queueMicrotask(() => {
      if (timeout) { request.emit("timeout"); return; }
      const response = Object.assign(new PassThrough(), { statusCode: status, headers: { "content-type": "text/html" } });
      callback(response);
      response.end(html);
    });
    return request;
  });
}
beforeEach(() => { vi.clearAllMocks(); });
describe("observable, non-destructive reprocessing", () => {
  it("refreshes full descriptions and compacts source titles", async () => {
    const title = Array(40).fill("titleword").join(" ");
    const full = "Full caption.\n\n" + "recipe step ".repeat(150) + "LAST STEP";
    page(200, `<meta property="og:title" content="${title}"><script type="application/ld+json">${JSON.stringify({ articleBody: full })}</script>`);
    const f = fixture();
    expect((await refreshCapturedItem(f.client, "owner", "item", "https://example.com/post")).result).toBe("updated");
    const update = f.update.mock.calls[0][0];
    expect(update.title.length).toBeLessThanOrEqual(240);
    expect(update.title.split(" ").length).toBeLessThanOrEqual(29);
    expect(update.ai_metadata.source_title).toBe(title);
    expect(update.ai_metadata.preview_description).toBe(full);
    expect(update.topics).toContain("recipe");
    expect(f.write.eq).toHaveBeenCalledWith("owner_id", "owner");
    expect(f.write.eq).toHaveBeenCalledWith("updated_at", "2026-12-01T00:00:00Z");
  });
  it("reports unchanged when a source returns the same data", async () => {
    page(200, '<meta property="og:title" content="Existing title"><meta name="description" content="Existing description">');
    const f = fixture({ title: "Existing title", ai_metadata: { preview_description: "Existing description" } });
    expect((await refreshCapturedItem(f.client, "owner", "item", "https://example.com/post")).result).toBe("unchanged");
  });
  it.each([[403, "restricted"], [404, "not_found"]])("explains HTTP %s while preserving stored context", async (status, reason) => {
    page(Number(status));
    const f = fixture({ title: "My title", title_source: "user", thumbnail_url: "https://example.com/photo.jpg", ai_metadata: { preview_description: "Useful saved caption" } });
    expect(await refreshCapturedItem(f.client, "owner", "item", "https://example.com/post")).toMatchObject({ result: "unavailable", reason });
    expect(f.update.mock.calls[0][0]).toMatchObject({ thumbnail_url: "https://example.com/photo.jpg", ai_metadata: { preview_description: "Useful saved caption" } });
    expect(f.update.mock.calls[0][0]).not.toHaveProperty("title");
  });
  it("makes timeouts retryable and retains the source", async () => {
    page(200, "", true);
    const f = fixture();
    expect(await refreshCapturedItem(f.client, "owner", "item", "https://example.com/post")).toMatchObject({ result: "temporary_failure", reason: "timeout" });
  });
  it("does not replace a full caption with a shorter public preview", async () => {
    page(200, '<meta name="description" content="Short preview">');
    const full = "This is the previously saved complete caption with all the recipe steps.";
    const f = fixture({ ai_metadata: { preview_description: full, description_source: "structured" } });
    await refreshCapturedItem(f.client, "owner", "item", "https://example.com/post");
    expect(f.update.mock.calls[0][0].ai_metadata).toMatchObject({ preview_description: full, description_source: "structured" });
  });
  it("preserves concurrent edits when the optimistic update matches no row", async () => {
    page(200, '<meta name="description" content="New description">');
    const f = fixture({}, true);
    expect(await refreshCapturedItem(f.client, "owner", "item", "https://example.com/post")).toMatchObject({ result: "unchanged", message: expect.stringContaining("latest edits were preserved") });
  });
  it("does not report tag derivation as successful external extraction", async () => {
    page(200, "<html>No metadata</html>");
    const f = fixture({ user_note: "Tech learning" });
    expect(await refreshCapturedItem(f.client, "owner", "item", "https://example.com/post")).toMatchObject({ result: "unavailable", received_fields: [], changed_fields: [], message: expect.stringContaining("Refresh completed") });
    expect(f.update.mock.calls[0][0].topics).toContain("learning");
    expect(f.update.mock.calls[0][0].ai_metadata).not.toHaveProperty("metadata_fetched_at");
  });
  it("reports exactly the fields recovered and excludes protected user titles", async () => {
    page(200, '<meta property="og:title" content="Provider title"><meta name="description" content="New caption">');
    const f = fixture({ title: "My edited title", title_source: "user" });
    const result = await refreshCapturedItem(f.client, "owner", "item", "https://example.com/post");
    expect(result).toMatchObject({ result: "updated", received_fields: ["title", "description"], changed_fields: ["description"], message: "Description refreshed." });
    expect(f.update.mock.calls[0][0]).not.toHaveProperty("title");
  });
  it("does not mistake new tags for changed details when the source data is unchanged", async () => {
    page(200, '<meta name="description" content="Existing useful caption">');
    const f = fixture({ title: "Existing title", user_note: "Tech learning", ai_metadata: { preview_description: "Existing useful caption" } });
    expect(await refreshCapturedItem(f.client, "owner", "item", "https://example.com/post")).toMatchObject({ result: "unchanged", changed_fields: [] });
  });
});
