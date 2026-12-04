import { describe, expect, it } from "vitest";
import { extractPdfMetadata } from "./pdf-metadata";
import { pdfFixture } from "./pdf-fixture";

describe("bounded PDF extraction", () => {
  it("recovers metadata and prefers the PDF subject over page text", async () => {
    expect(await extractPdfMetadata(pdfFixture(1, "A useful description"), "https://example.com/doc.pdf", AbortSignal.timeout(10_000))).toMatchObject({ metadata: { title: "Document title", description: "A useful description", descriptionSource: "pdf_metadata", contentType: "pdf", pdfPages: 1 } });
  });
  it("labels a bounded ten-page excerpt and supplies a filename fallback", async () => {
    const result = await extractPdfMetadata(pdfFixture(12, "", ""), "https://example.com/Designing-Systems.pdf", AbortSignal.timeout(10_000));
    expect(result.metadata).toMatchObject({ title: "Designing Systems", descriptionSource: "pdf_excerpt", descriptionTruncated: true, excerptPages: 10, pdfPages: 12 });
    expect(result.metadata?.description).toContain("PDF page 10 readable text");
    expect(result.metadata?.description).not.toContain("page 11");
  });
  it("rejects incorrect signatures and damaged documents without inventing details", async () => {
    for (const text of ["<html>Not a PDF</html>", "%PDF-1.7 broken"]) expect(await extractPdfMetadata(Buffer.from(text), "https://example.com/doc.pdf", AbortSignal.timeout(10_000))).toMatchObject({ reason: "invalid_document" });
  });
  it("terminates parsing when its deadline expires", async () => {
    expect(await extractPdfMetadata(pdfFixture(), "https://example.com/doc.pdf", AbortSignal.timeout(1))).toMatchObject({ reason: "timeout" });
  });
});
