import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as exportLibrary } from "./export/route";
import { POST as validateImport } from "./import/validate/route";
import { GET as previewAssets } from "./items/[id]/assets/route";
import { POST as search } from "./search/route";

const { createAdminClient, getUser, from, eq, limit } = vi.hoisted(() => ({
  createAdminClient: vi.fn(),
  getUser: vi.fn(),
  from: vi.fn(),
  eq: vi.fn(),
  limit: vi.fn(),
}));

vi.mock("@/lib/supabase-admin", () => ({ createAdminClient }));

const owner = "test-owner";
const token = "synthetic-owner-session";
const itemId = "synthetic-item";
const savedAt = "2026-12-02T00:00:00Z";
const base = {
  id: itemId,
  title: "Desk lighting guide",
  user_note: "Warm lighting\nfor a small office",
  saved_at: savedAt,
};

function request(path: string, body?: unknown, bearer = token) {
  return new Request(`http://localhost/${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: bearer ? { Authorization: `Bearer ${bearer}` } : {},
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

const routes = {
  search: (bearer?: string) => search(request("v1/search", { query: "lighting   office" }, bearer === undefined ? `bearer ${token}` : bearer)),
  export: (bearer?: string) => exportLibrary(request("v1/export", undefined, bearer)),
  restore: (bearer?: string) => validateImport(request("v1/import/validate", {
    format: "save-here-export", version: 1, items: [base], assets: [],
  }, bearer)),
  preview: (bearer?: string) => previewAssets(request("v1/items/test/assets", undefined, bearer), {
    params: Promise.resolve({ id: itemId }),
  }),
};

beforeEach(() => {
  vi.resetAllMocks();
  getUser.mockImplementation(async (value) => value === token
    ? { data: { user: { id: owner } }, error: null }
    : { data: { user: null }, error: new Error("test session rejected") });
  const response = { data: [base], error: null };
  limit.mockResolvedValue(response);
  const forItems = {
    select: vi.fn().mockReturnThis(),
    eq,
    is: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnValue({ ...response, limit }),
    in: vi.fn().mockResolvedValue(response),
  };
  const forAssets = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    in: vi.fn().mockResolvedValue({ data: [], error: null }),
    order: vi.fn().mockResolvedValue({ data: [], error: null }),
  };
  eq.mockReturnValue(forItems);
  from.mockImplementation((name) => name === "items" ? forItems : forAssets);
  createAdminClient.mockReturnValue({ client: { auth: { getUser }, from } });
});

describe("owner session routes", () => {
  it("finds a saved link by a loose multiword query", async () => {
    const result = await routes.search();
    expect(result.status).toBe(200);
    expect(getUser).toHaveBeenCalledWith(token);
    expect(eq).toHaveBeenCalledWith("owner_id", owner);
    expect((await result.json()).results).toEqual([
      { id: itemId, score: 22, matched_in: ["title", "note"] },
    ]);
  });

  it("ranks the expected item for five loose searches in a mixed library", async () => {
    limit.mockResolvedValue({ data: [
      base,
      { id: "recipe", title: "Weeknight meals", user_note: "Pasta in one pan", saved_at: savedAt },
      { id: "video", title: "Upper-body mobility", user_note: "Exercises for shoulder pain", saved_at: savedAt },
      { id: "book", title: "The City and Its Walls", topics: ["Japanese fiction"], saved_at: savedAt },
      { id: "travel", title: "Underwater notes", ai_metadata: { preview_description: "Scuba diving in Thailand" }, saved_at: savedAt },
      { id: "unrelated", title: "Committee minutes", saved_at: savedAt },
    ], error: null });
    for (const [query, expected] of [
      ["office lighting", itemId],
      ["one-pan pasta", "recipe"],
      ["shoulder exercises", "video"],
      ["Japanese novel", "book"],
      ["Thailand diving", "travel"],
    ]) {
      const response = await search(request("v1/search", { query }));
      expect(response.status).toBe(200);
      const body = await response.json() as { results: { id: string }[] };
      expect(body.results[0]?.id, query).toBe(expected);
    }
  });

  it("exports for an authenticated owner without caching their data", async () => {
    const result = await routes.export();
    expect(result.status).toBe(200);
    expect(result.headers.get("cache-control")).toBe("no-store");
    expect(getUser).toHaveBeenCalledWith(token);
  });

  it("validates an export for the signed-in owner without writing", async () => {
    const result = await routes.restore();
    expect(result.status).toBe(200);
    expect(await result.json()).toMatchObject({ valid: true });
  });

  it("opens evidence previews for an authenticated owner", async () => {
    const result = await routes.preview();
    expect(result.status).toBe(200);
    expect(getUser).toHaveBeenCalledWith(token);
    expect(from).toHaveBeenCalledWith("assets");
    expect(await result.json()).toEqual({ assets: [] });
  });

  it.each(Object.entries(routes))("%s rejects absent or expired sessions without reading data", async (_name, run) => {
    expect((await run("")).status).toBe(401);
    expect((await run("synthetic-expired-session")).status).toBe(401);
    expect(from).not.toHaveBeenCalled();
  });
});
