export type LinkMetadata = {
  title: string | null;
  description: string | null;
  imageUrl: string | null;
  descriptionSource?: "structured" | "public_preview" | "pdf_metadata" | "pdf_excerpt" | null;
  descriptionTruncated?: boolean;
  rawDescription?: string | null;
  contentType?: "pdf";
  pdfPages?: number;
  excerptPages?: number;
};
