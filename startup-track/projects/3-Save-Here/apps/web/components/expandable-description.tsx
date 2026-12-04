"use client";
import { useState } from "react";
import { descriptionPreview } from "@/lib/item-text";

export function ExpandableDescription({ text, source, truncated }: { text: string; source?: unknown; truncated?: unknown }) {
  const [expanded, setExpanded] = useState(false);
  return <div className="detail-section">
    <span className="detail-label">Extracted description</span>
    <p className="full-description">{expanded ? text : descriptionPreview(text)}</p>
    {text.length > 500 && <button className="show-more-button" type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? "See less" : "See more"}</button>}
    {source !== "structured" && <p className="description-provenance">Public source preview. The provider may not expose the complete post.</p>}
    {truncated === true && <p className="description-provenance">Description exceeds the 50,000-character limit. Open the original for the rest.</p>}
  </div>;
}
