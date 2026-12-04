import { describe, expect, it } from "vitest";
import { itemDescription, normalizeSourceDescription } from "./source-description";
import { deriveItemTags } from "./item-tags";
import { extractLinkMetadata } from "./link-enrichment";
import { extractEmbedCaption } from "./fetch-link-metadata";

const caption = "Want to be AI Engineer in 2027?\n\nComment project bellow and I will send you the full list";
const raw = `16K likes, 7,494 comments - khaliladib11 on October 29, 2026: "${caption}".`;
describe("source-aware social captions", () => {
  it("removes only the engagement and attribution wrapper, retaining the exact caption", () => {
    expect(normalizeSourceDescription(raw, "https://www.instagram.com/reel/id/")).toBe(caption);
    expect(normalizeSourceDescription(raw.replaceAll("\n", "\\n").replaceAll('"', "&quot;"), "instagram.com")).toBe(caption);
  });
  it("preserves ordinary numbers, dates, engagement words, and CTAs inside the body", () => {
    const text = "How 16K likes changed my recipe.\nPublished on October 29, 2026.\nComment project below for the list.";
    expect(normalizeSourceDescription(text, "https://x.com/user/status/123")).toBe(text);
    expect(normalizeSourceDescription(raw, "https://example.com/article")).toBe(raw);
  });
  it("cleans legacy items for shared rendering and tag inputs without attributing the author", () => {
    const item = { original_url: "https://instagram.com/p/id", ai_metadata: { preview_description: raw } };
    expect(itemDescription(item)).toBe(caption);
    expect(deriveItemTags(item)).toContain("learning");
    expect(deriveItemTags({ original_url: item.original_url, ai_metadata: { preview_description: '16 likes, 4 comments - recipe on October 29, 2026: "A normal day".' } })).not.toContain("recipe");
  });
  it("prefers a caption over a longer noisy preview and preserves raw preview when cleaned", () => {
    const metadata = extractLinkMetadata(`<meta name="description" content='${raw}'><script type="application/json">${JSON.stringify({ caption })}</script>`, "https://instagram.com/p/id");
    expect(metadata.description).toBe(caption);
    expect(metadata.descriptionSource).toBe("structured");
    expect(extractLinkMetadata(`<meta name="description" content='${raw}'>`, "https://instagram.com/p/id").rawDescription).toBe(raw);
  });
  it("extracts embed caption paragraphs and line breaks without scripts or author/date footer", () => {
    expect(extractEmbedCaption('<blockquote><p>View this post on Instagram</p><p>Actual caption<br>Second line</p><p>A post shared by Someone</p></blockquote><script>alert(1)</script>', "https://instagram.com/p/id")).toBe("Actual caption\nSecond line");
    expect(extractEmbedCaption('<blockquote><p>Post body <a href="https://x.com/test">link</a></p>— Name <a>May 2026</a></blockquote>', "https://x.com/test/status/123")).toBe("Post body link");
  });
});
