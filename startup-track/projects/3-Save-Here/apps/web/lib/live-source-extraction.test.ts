import { afterAll, describe, expect, it } from "vitest";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fetchLinkMetadata } from "./fetch-link-metadata";

const enabled = process.env.LIVE_SOURCE_TESTS === "1";
const results: Record<string, unknown>[] = [];
// Explicitly opt-in: real public reads, no account/session credentials and no DB writes.
describe.skipIf(!enabled)("reported public sources", () => {
  it.each([
    { name: "instagram-large-page", url: "https://www.instagram.com/p/DdtUD0EDKD4/", expected: /AI agents/i, thumbnail: true },
    { name: "instagram-caption", url: "https://www.instagram.com/reel/DfEsrlDNQGt/", expected: /Want to be AI Engineer in 2027/i, thumbnail: true },
    { name: "lucas-pdf", url: "https://0-lucas.github.io/digital-garden/99.-Books/Martin-Kleppmann---Designing-Data-Intensive-Applications_-O%E2%80%99Reilly-Media-(2017).pdf", expected: /Designing Data.Intensive Applications/i, thumbnail: false },
  ])("retrieves $name", async ({ name, url, expected, thumbnail }) => {
    const start = Date.now();
    const result = await fetchLinkMetadata(url);
    const metadata = result.metadata;
    results.push({ name, checked_at: new Date().toISOString(), duration_ms: Date.now() - start, reason: result.reason || null, title: metadata?.title || null, description_characters: metadata?.description?.length || 0, description_source: metadata?.descriptionSource, has_thumbnail: Boolean(metadata?.imageUrl), pdf_pages: metadata?.pdfPages, excerpt_pages: metadata?.excerptPages });
    expect(metadata, JSON.stringify(results.at(-1))).toBeDefined();
    expect([metadata?.title, metadata?.description].join(" ")).toMatch(expected);
    expect(metadata?.description?.length).toBeGreaterThan(20);
    if (thumbnail) expect(metadata?.imageUrl).toBeTruthy();
    expect(metadata?.description).not.toMatch(/^\d[\d,.KMB]*\s+likes/i);
    if (name === "instagram-caption") expect(metadata?.description).toContain("Comment project bellow and I will send you the full list");
    if (name === "lucas-pdf") expect(metadata?.contentType).toBe("pdf");
  }, 30_000);
});
afterAll(() => {
  if (!enabled) return;
  const directory = resolve(process.cwd(), "../../test-results");
  mkdirSync(directory, { recursive: true });
  writeFileSync(resolve(directory, "live-extraction.json"), JSON.stringify(results, null, 2));
});
