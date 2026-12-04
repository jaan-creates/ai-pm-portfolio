import { Parser } from "htmlparser2";
import { decodeHTML } from "entities";
import { MAX_DESCRIPTION_CHARACTERS } from "./item-text";

export function extractedText(value: string) {
  let text = value;
  for (let pass = 0; pass < 3; pass++) {
    const decoded = decodeHTML(text);
    if (decoded === text) break;
    text = decoded;
  }
  return text.replace(/\\r\\n|\\n/g, "\n").replace(/\r\n?/g, "\n")
    .split("\n").map((line) => line.replace(/[^\S\n]+/gu, " ").trim()).join("\n").trim();
}

export function parsePageMetadata(html: string) {
  const meta = new Map<string, string>();
  const structured: Array<{ text: string; rank: number }> = [];
  let title = "";
  let inTitle = false;
  let script: string | null = null;
  let scriptType = "";
  const scripts: Array<{ type: string; text: string }> = [];
  const parser = new Parser({
    onopentag(name, attributes) {
      if (name === "meta") {
        const key = (attributes.property || attributes.name || "").toLowerCase();
        if (key && attributes.content && !meta.has(key)) meta.set(key, extractedText(attributes.content));
      }
      if (name === "title") inTitle = true;
      if (name === "script") { script = ""; scriptType = attributes.type || ""; }
    },
    ontext(text) {
      if (inTitle) title += text;
      if (script !== null) script += text;
    },
    onclosetag(name) {
      if (name === "title") inTitle = false;
      if (name === "script" && script !== null) { scripts.push({ type: scriptType, text: script }); script = null; }
    },
  }, { decodeEntities: true });
  parser.write(html);
  parser.end();

  let embeddedImage = "";
  let visited = 0;
  function visit(value: unknown, isLinkedData: boolean, depth = 0) {
    if (depth > 20 || ++visited > 10_000 || !value || typeof value !== "object") return;
    if (Array.isArray(value)) { for (const entry of value) visit(entry, isLinkedData, depth + 1); return; }
    const object = value as Record<string, unknown>;
    for (const key of ["display_url", "thumbnail_src", "thumbnailUrl", "image"]) {
      const candidate = object[key];
      if (!embeddedImage && typeof candidate === "string") embeddedImage = candidate;
    }
    for (const key of ["articleBody", "caption", ...(isLinkedData ? ["description"] : [])]) {
      const text = object[key];
      if (typeof text === "string" && text.trim()) structured.push({ text: extractedText(text), rank: key === "description" ? 1 : 2 });
    }
    const edges = (object.edge_media_to_caption as { edges?: Array<{ node?: { text?: unknown } }> } | undefined)?.edges;
    for (const edge of edges ?? []) if (typeof edge.node?.text === "string") structured.push({ text: extractedText(edge.node.text), rank: 3 });
    for (const child of Object.values(object)) visit(child, isLinkedData, depth + 1);
  }
  for (const entry of scripts) {
    if (!/^(application\/ld\+json|application\/json)$/i.test(entry.type)) continue;
    try { visit(JSON.parse(entry.text), entry.type.toLowerCase() === "application/ld+json"); } catch { /* Broken structured data does not discard public metadata. */ }
  }
  const preview = meta.get("og:description") || meta.get("twitter:description") || meta.get("description") || "";
  const full = structured.sort((a, b) => b.rank - a.rank || b.text.length - a.text.length)[0]?.text || "";
  const description = full || preview;
  return {
    title: extractedText(meta.get("og:title") || meta.get("twitter:title") || title) || null,
    description: description ? description.slice(0, MAX_DESCRIPTION_CHARACTERS) : null,
    descriptionSource: description ? (full ? "structured" : "public_preview") as "structured" | "public_preview" : null,
    descriptionTruncated: description.length > MAX_DESCRIPTION_CHARACTERS,
    image: meta.get("og:image") || meta.get("twitter:image") || meta.get("twitter:image:src") || embeddedImage,
  };
}
