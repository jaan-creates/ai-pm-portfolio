import { decodeHTML } from "entities";

/** Display and extraction share this normalizer, including for older stored previews. */
export function normalizeSourceDescription(value: string, source?: string | null) {
  let text = value;
  for (let pass = 0; pass < 3; pass++) {
    const decoded = decodeHTML(text);
    if (decoded === text) break;
    text = decoded;
  }
  text = text.replace(/\\r\\n|\\n/g, "\n").replace(/\r\n?/g, "\n")
    .split("\n").map((line) => line.replace(/[^\S\n]+/gu, " ").trim()).join("\n").trim();
  let host = "";
  try { host = new URL(source?.includes("://") ? source : `https://${source || ""}`).hostname.toLowerCase(); } catch { /* Unknown sources keep their text. */ }
  const social = /(^|\.)(instagram\.com|twitter\.com|x\.com)$/.test(host);
  if (!social) return text;

  // Only remove a complete, recognizable provider wrapper at the start. Never strip
  // engagement words, dates, numbers, or calls to action from the caption itself.
  const counts = String.raw`[\d,.]+\s*[KMB]?\s+(?:likes?|comments?|views?|shares?)`;
  const prefix = new RegExp(String.raw`^(?:${counts})(?:\s*[,·]\s*${counts})*\s*[-–—]\s*[^\n]{1,100}?\s+on\s+[^\n:]{3,60}:\s*`, "iu");
  const attribution = /^(?:[\w.@-]{1,100})\s+on\s+(?:[A-Z][a-z]+\s+\d{1,2},?\s+\d{4})\s*:\s*/u;
  const cleaned = text.replace(prefix, "").replace(attribution, "");
  if (cleaned === text) return text;
  text = cleaned.trim();
  if (/^["“]/u.test(text) && /["”]\.?$/u.test(text)) text = text.slice(1).replace(/["”]\.?$/u, "");
  return text.trim();
}

export function itemDescription(item: { original_url?: string | null; canonical_url?: string | null; source_domain?: string | null; ai_metadata?: { preview_description?: unknown } | null }) {
  const value = item.ai_metadata?.preview_description;
  return typeof value === "string" ? normalizeSourceDescription(value, item.original_url || item.canonical_url || item.source_domain) : "";
}
