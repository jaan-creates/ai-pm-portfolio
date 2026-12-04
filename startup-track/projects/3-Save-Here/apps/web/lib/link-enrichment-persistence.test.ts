import { afterEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { enrichCapturedItem } from "./link-enrichment";
vi.mock("node:dns/promises", () => ({ lookup: vi.fn().mockResolvedValue([]) }));
afterEach(() => vi.unstubAllGlobals());
describe("persisted link metadata", () => {
  function client(titleSource = "source") {
    const read = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), is: vi.fn().mockReturnThis(), maybeSingle: vi.fn().mockResolvedValue({ data: { title: "Video", title_source: titleSource, ai_metadata: {}, search_document: "" } }) };
    const write = { eq: vi.fn().mockReturnThis(), is: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(), maybeSingle: vi.fn().mockResolvedValue({ data: { id: "item" }, error: null }) };
    const update = vi.fn().mockReturnValue(write);
    return { db: { from: vi.fn().mockReturnValueOnce(read).mockReturnValueOnce({ update }) } as unknown as SupabaseClient, update, write };
  }
  it("persists provider thumbnail and source while preserving a user-edited generic title", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ title: "Provider title", thumbnail_url: "https://img.youtube.com/vi/abc/hqdefault.jpg" }))));
    const fixture = client("user");
    expect(await enrichCapturedItem(fixture.db, "owner", "item", "https://youtu.be/abc")).toBe(true);
    expect(fixture.update).toHaveBeenCalledWith(expect.objectContaining({ thumbnail_url: "https://img.youtube.com/vi/abc/hqdefault.jpg", thumbnail_source: "youtube_oembed", ai_metadata: expect.objectContaining({ preview_image_url: "https://img.youtube.com/vi/abc/hqdefault.jpg" }) }));
    expect(fixture.write.eq).toHaveBeenCalledWith("title_source", "user");
  });
  it("keeps a deterministic YouTube thumbnail when provider metadata fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("provider unavailable")));
    const fixture = client();
    expect(await enrichCapturedItem(fixture.db, "owner", "item", "https://youtu.be/abc")).toBe(true);
    expect(fixture.update).toHaveBeenCalledWith(expect.objectContaining({ thumbnail_url: "https://img.youtube.com/vi/abc/hqdefault.jpg", thumbnail_source: "youtube_thumbnail" }));
  });
});
