import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { enrichCapturedItem } from "./link-enrichment";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
const { get, lookup } = vi.hoisted(() => ({ get: vi.fn(), lookup: vi.fn() }));
vi.mock("node:https", () => ({ get }));
vi.mock("node:dns/promises", () => ({ lookup }));
beforeEach(() => { lookup.mockResolvedValue([{ address: "8.8.8.8", family: 4 }]); });

function provider(available: boolean) {
  get.mockImplementation((options, callback) => {
    const request = Object.assign(new EventEmitter(), { destroy: vi.fn() });
    queueMicrotask(() => {
      const oembed = options.path.startsWith("/oembed?");
      const response = Object.assign(new PassThrough(), { statusCode: available && oembed ? 200 : 503, headers: { "content-type": oembed ? "application/json" : "text/html" } });
      callback(response);
      response.end(oembed ? JSON.stringify({ title: "Provider title", thumbnail_url: "https://img.youtube.com/vi/abc/hqdefault.jpg" }) : "");
    });
    return request;
  });
}
afterEach(() => vi.unstubAllGlobals());
describe("persisted link metadata", () => {
  function client(titleSource = "source") {
    const read = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), is: vi.fn().mockReturnThis(), maybeSingle: vi.fn().mockResolvedValue({ data: { title: "Video", title_source: titleSource, ai_metadata: {}, search_document: "" } }) };
    const write = { eq: vi.fn().mockReturnThis(), is: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(), maybeSingle: vi.fn().mockResolvedValue({ data: { id: "item" }, error: null }) };
    const update = vi.fn().mockReturnValue(write);
    return { db: { from: vi.fn().mockReturnValueOnce(read).mockReturnValueOnce({ update }) } as unknown as SupabaseClient, update, write };
  }
  it("persists provider thumbnail and source while preserving a user-edited generic title", async () => {
    provider(true);
    const fixture = client("user");
    expect(await enrichCapturedItem(fixture.db, "owner", "item", "https://youtu.be/abc")).toBe(true);
    expect(fixture.update).toHaveBeenCalledWith(expect.objectContaining({ thumbnail_url: "https://img.youtube.com/vi/abc/hqdefault.jpg", thumbnail_source: "youtube_oembed", ai_metadata: expect.objectContaining({ preview_image_url: "https://img.youtube.com/vi/abc/hqdefault.jpg" }) }));
    expect(fixture.write.eq).toHaveBeenCalledWith("title_source", "user");
  });
  it("keeps a deterministic YouTube thumbnail when provider metadata fails", async () => {
    provider(false);
    const fixture = client();
    expect(await enrichCapturedItem(fixture.db, "owner", "item", "https://youtu.be/abc")).toBe(true);
    expect(fixture.update).toHaveBeenCalledWith(expect.objectContaining({ thumbnail_url: "https://img.youtube.com/vi/abc/hqdefault.jpg", thumbnail_source: "youtube_thumbnail" }));
  });
});
