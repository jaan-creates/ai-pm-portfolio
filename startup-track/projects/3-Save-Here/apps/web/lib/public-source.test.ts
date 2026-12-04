import { beforeEach, describe, expect, it, vi } from "vitest";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { gzipSync, brotliCompressSync, deflateSync } from "node:zlib";
import { requestPublicSource, HTML_BYTE_LIMIT, PDF_BYTE_LIMIT } from "./public-source";
import { fetchLinkMetadata } from "./fetch-link-metadata";
import { pdfFixture } from "./pdf-fixture";
const { get, lookup } = vi.hoisted(() => ({ get: vi.fn(), lookup: vi.fn() }));
vi.mock("node:https", () => ({ get }));
vi.mock("node:dns/promises", () => ({ lookup }));
type Reply = { status?: number; mime?: string; body?: string | Buffer; headers?: Record<string, string>; timeout?: boolean; aborted?: boolean };
function responses(resolve: (options: { headers: { host: string }; path: string }) => Reply) {
  get.mockImplementation((options, callback) => {
    const request = Object.assign(new EventEmitter(), { destroy: vi.fn() });
    queueMicrotask(() => {
      const reply = resolve(options);
      if (reply.timeout) { request.emit("timeout"); return; }
      const response = Object.assign(new PassThrough(), { statusCode: reply.status ?? 200, headers: { "content-type": reply.mime ?? "text/html", ...reply.headers } });
      callback(response);
      if (reply.aborted) response.emit("aborted");
      else response.end(reply.body ?? "");
    });
    return request;
  });
}
beforeEach(() => { vi.clearAllMocks(); lookup.mockResolvedValue([{ address: "8.8.8.8", family: 4 }]); });
describe("bounded public source fetching", () => {
  it("accepts the reported Instagram page size and actually parses its details", async () => {
    responses(() => ({ body: '<meta property="og:title" content="AI agent evaluation"><meta property="og:description" content=\'250 likes, 11 comments - arnitly on September 25, 2026: "Most AI agents passed every eval first."\'><meta property="og:image" content="https://cdn.example.com/photo.jpg">' + " ".repeat(1_090_000) }));
    expect((await fetchLinkMetadata("https://www.instagram.com/p/id/")).metadata).toMatchObject({ title: "AI agent evaluation", description: "Most AI agents passed every eval first.", imageUrl: "https://cdn.example.com/photo.jpg" });
  });
  it.each([["gzip", gzipSync], ["br", brotliCompressSync], ["deflate", deflateSync]] as const)("decodes %s pages before parsing", async (encoding, encode) => {
    responses(() => ({ body: encode(Buffer.from('<meta name="description" content="Full caption">')), headers: { "content-encoding": encoding } }));
    expect((await fetchLinkMetadata("https://example.com/article")).metadata?.description).toBe("Full caption");
  });
  it("bounds decompressed bytes as well as wire bytes", async () => {
    responses(() => ({ body: gzipSync(Buffer.from("x".repeat(HTML_BYTE_LIMIT + 1))), headers: { "content-encoding": "gzip" } }));
    expect(await requestPublicSource("https://example.com/article", AbortSignal.timeout(5000))).toMatchObject({ reason: "size_limit" });
  });
  it("rejects declared and streamed oversized pages and PDFs", async () => {
    for (const mime of ["text/html", "application/pdf"]) {
      const limit = mime === "application/pdf" ? PDF_BYTE_LIMIT : HTML_BYTE_LIMIT;
      for (const declared of [true, false]) {
        responses(() => ({ mime, ...(declared ? { headers: { "content-length": String(limit + 1) } } : { body: Buffer.alloc(limit + 1) }) }));
        expect(await requestPublicSource("https://example.com/file", AbortSignal.timeout(5000))).toMatchObject({ reason: "size_limit" });
      }
    }
  });
  it("uses response MIME for PDF extraction even without a .pdf extension", async () => {
    responses(() => ({ mime: "application/pdf", body: pdfFixture(1, "Stored PDF description") }));
    expect((await fetchLinkMetadata("https://example.com/download?id=123")).metadata).toMatchObject({ contentType: "pdf", title: "Document title", description: "Stored PDF description" });
  });
  it("checks every redirect destination, rejects private DNS, and bounds redirect loops", async () => {
    responses(() => ({ status: 302, headers: { location: "http://127.0.0.1/private" } }));
    expect(await requestPublicSource("https://example.com/file", AbortSignal.timeout(5000))).toMatchObject({ reason: "unsafe_url" });
    lookup.mockResolvedValue([{ address: "192.168.1.20", family: 4 }]);
    expect(await requestPublicSource("https://example.com/file", AbortSignal.timeout(5000))).toMatchObject({ reason: "unsafe_url" });
    lookup.mockResolvedValue([{ address: "8.8.8.8", family: 4 }]);
    responses(() => ({ status: 302, headers: { location: "/again" } }));
    const before = get.mock.calls.length;
    expect((await requestPublicSource("https://example.com/file", AbortSignal.timeout(5000))).reason).toBe("metadata_unavailable");
    expect(get.mock.calls.length - before).toBe(4);
  });
  it.each([{ timeout: true }, { aborted: true }])("reports interrupted responses instead of claiming empty metadata", async (reply) => {
    responses(() => reply);
    expect((await requestPublicSource("https://example.com/file", AbortSignal.timeout(5000))).reason).toBe(reply.timeout ? "timeout" : "network_error");
  });
  it("rejects unsupported content and handles malformed provider responses", async () => {
    responses(() => ({ mime: "image/jpeg" }));
    expect((await requestPublicSource("https://example.com/file", AbortSignal.timeout(5000))).reason).toBe("unsupported_type");
    responses((options) => options.headers.host === "graph.facebook.com" ? { mime: "application/json", body: "not json" } : { body: "" });
    expect((await fetchLinkMetadata("https://instagram.com/p/id/")).metadata?.description).toBeNull();
  });
  it("tries the supported public caption fallback when the page has no caption", async () => {
    responses((options) => options.headers.host === "graph.facebook.com" ? { mime: "application/json", body: JSON.stringify({ html: '<blockquote><p>Recovered caption<br>Second line</p><p>A post shared by author</p></blockquote>' }) } : { body: "" });
    expect((await fetchLinkMetadata("https://instagram.com/p/id/")).metadata).toMatchObject({ description: "Recovered caption\nSecond line", descriptionSource: "structured" });
  });
  it("does not save an HTTP 200 login wall as post details", async () => {
    responses((options) => options.headers.host === "graph.facebook.com" ? { status: 403, mime: "application/json" } : { body: '<meta property="og:title" content="Login • Instagram"><meta name="description" content="Log in to Instagram to see photos">' });
    expect(await fetchLinkMetadata("https://instagram.com/p/private/")).toMatchObject({ reason: "restricted" });
    expect((await fetchLinkMetadata("https://instagram.com/p/private/")).metadata).toBeUndefined();
  });
});
