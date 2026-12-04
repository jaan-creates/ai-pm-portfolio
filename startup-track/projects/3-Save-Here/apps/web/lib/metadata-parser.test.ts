import { describe, expect, it } from "vitest";
import { parsePageMetadata } from "./metadata-parser";
describe("complete metadata descriptions", () => {
  it("preserves apostrophes in double quotes and quotes in single quotes", () => {
    expect(parsePageMetadata(`<meta property="og:description" content="Here's a full recipe with the final step.">`).description).toBe("Here's a full recipe with the final step.");
    expect(parsePageMetadata(`<meta content='A "complete" description' property='og:description'>`).description).toBe('A "complete" description');
  });
  it("decodes entities, Unicode and multiline descriptions", () => {
    expect(parsePageMetadata(`<meta name="description" content="Crème &amp; café&#10;&#10;Mix &quot;gently&quot; 🥗">`).description).toBe('Crème & café\n\nMix "gently" 🥗');
  });
  it("prefers structured full captions over a short Open Graph preview", () => {
    const full = "Ingredients\n\n" + "cooking step ".repeat(200) + "FINAL STEP";
    const html = `<meta property="og:description" content="Short preview"><script type="application/ld+json">${JSON.stringify({ "@type": "SocialMediaPosting", articleBody: full })}</script>`;
    expect(parsePageMetadata(html)).toMatchObject({ description: full, descriptionSource: "structured", descriptionTruncated: false });
  });
  it("recognizes public Instagram caption JSON and ignores invalid scripts", () => {
    const html = '<script type="application/json">{"edge_media_to_caption":{"edges":[{"node":{"text":"Full caption"}}]}}</script><script type="application/ld+json">broken</script>';
    expect(parsePageMetadata(html).description).toBe("Full caption");
  });
  it("makes the 50,000-character safety ceiling explicit", () => {
    const result = parsePageMetadata(`<meta name="description" content="${"x".repeat(50_100)}">`);
    expect(result.description).toHaveLength(50_000);
    expect(result.descriptionTruncated).toBe(true);
  });
});
