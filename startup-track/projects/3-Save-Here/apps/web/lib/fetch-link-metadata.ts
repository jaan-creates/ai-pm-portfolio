import { Parser } from "htmlparser2";
import { extractedText, parsePageMetadata } from "./metadata-parser";
import { isGenericSourceTitle, normalizeTitle } from "./item-text";
import { normalizeSourceDescription } from "./source-description";
import { requestPublicSource, isSafePublicUrl } from "./public-source";
import { extractPdfMetadata } from "./pdf-metadata";
import type { EnrichmentReason } from "./enrichment-result";
import type { LinkMetadata } from "./source-metadata";

export function extractLinkMetadata(html: string, sourceUrl: string): LinkMetadata {
  const parsed = parsePageMetadata(html);
  let imageUrl: string | null = null;
  if (parsed.image) {
    try { const candidate = new URL(parsed.image, sourceUrl).toString(); if (isSafePublicUrl(candidate)) imageUrl = candidate; } catch { /* Keep the source. */ }
  }
  const id = youtubeId(sourceUrl);
  imageUrl ||= id ? `https://img.youtube.com/vi/${id}/hqdefault.jpg` : null;
  const description = parsed.description ? normalizeSourceDescription(parsed.description, sourceUrl) : null;
  return { title: parsed.title, description, imageUrl, descriptionSource: parsed.descriptionSource, descriptionTruncated: parsed.descriptionTruncated, ...(description !== parsed.description ? { rawDescription: parsed.description } : {}) };
}

export function youtubeId(sourceUrl: string) {
  try {
    const url = new URL(sourceUrl);
    if (!(url.hostname === "youtube.com" || url.hostname.endsWith(".youtube.com") || url.hostname === "youtu.be")) return null;
    const id = url.hostname === "youtu.be" ? url.pathname.slice(1) : url.searchParams.get("v") ?? url.pathname.match(/\/(?:shorts|embed)\/([^/?]+)/)?.[1];
    return id && /^[\w-]+$/.test(id) ? id : null;
  } catch { return null; }
}

/** Embed markup is parsed only as text. Scripts and attribution never reach the UI. */
export function extractEmbedCaption(html: string, sourceUrl: string): string | null {
  const paragraphs: string[] = [];
  let depth = 0;
  let paragraphDepth = 0;
  let text = "";
  new Parser({
    onopentag(name) { depth++; if (name === "p" && !paragraphDepth) { paragraphDepth = depth; text = ""; } if (name === "br" && paragraphDepth) text += "\n"; },
    ontext(value) { if (paragraphDepth) text += value; },
    onclosetag() { if (depth === paragraphDepth) { const value = extractedText(text); if (value) paragraphs.push(value); paragraphDepth = 0; } depth--; },
  }, { decodeEntities: true }).end(html);
  const caption = paragraphs.find((p) => !/^(?:view this post on instagram|a post shared by|view post|pic\.(?:twitter|x)\.com)/i.test(p));
  return caption ? normalizeSourceDescription(caption, sourceUrl) : null;
}

async function fetchYoutubeOembed(sourceUrl: string, signal: AbortSignal): Promise<LinkMetadata | null> {
  if (!youtubeId(sourceUrl)) return null;
  const result = await requestPublicSource(`https://www.youtube.com/oembed?url=${encodeURIComponent(sourceUrl)}&format=json`, signal, true);
  if (!result.response) return null;
  try {
    const payload = JSON.parse(result.response.body.toString("utf8"));
    return { title: typeof payload.title === "string" ? normalizeTitle(extractedText(payload.title)) : null, description: null, imageUrl: typeof payload.thumbnail_url === "string" && isSafePublicUrl(payload.thumbnail_url) ? payload.thumbnail_url : null };
  } catch { return null; }
}
async function fetchSocialOembed(sourceUrl: string, signal: AbortSignal): Promise<LinkMetadata | null> {
  const url = new URL(sourceUrl);
  const instagram = /(^|\.)instagram\.com$/.test(url.hostname) && /^\/(p|reel|tv)\/[^/]+/.test(url.pathname);
  const x = /(^|\.)(x|twitter)\.com$/.test(url.hostname) && /\/status\/\d+/.test(url.pathname);
  if (!instagram && !x) return null;
  const api = new URL(instagram ? "https://graph.facebook.com/v27.0/instagram_oembed" : "https://publish.x.com/oembed");
  api.searchParams.set("url", `${url.origin}${url.pathname}`);
  api.searchParams.set(instagram ? "omitscript" : "omit_script", "true");
  const result = await requestPublicSource(api.toString(), signal, true);
  if (!result.response) return null;
  try {
    const payload = JSON.parse(result.response.body.toString("utf8"));
    const description = typeof payload.html === "string" ? extractEmbedCaption(payload.html, sourceUrl) : null;
    return description ? { title: null, description: description.slice(0, 50_000), imageUrl: null, descriptionSource: "structured", descriptionTruncated: description.length > 50_000 } : null;
  } catch { return null; }
}

export async function fetchLinkMetadata(sourceUrl: string, signal = AbortSignal.timeout(20_000)): Promise<{ metadata?: LinkMetadata; reason?: EnrichmentReason; thumbnailSource?: string }> {
  if (!isSafePublicUrl(sourceUrl)) return { reason: "unsafe_url" };
  const [page, oembed] = await Promise.all([requestPublicSource(sourceUrl, signal), fetchYoutubeOembed(sourceUrl, signal)]);
  let pageMetadata: LinkMetadata | undefined;
  let reason = page.reason;
  if (page.response) {
    if (page.response.mime === "application/pdf") {
      const pdf = await extractPdfMetadata(page.response.body, page.response.url, signal);
      pageMetadata = pdf.metadata; reason = pdf.reason;
    } else {
      pageMetadata = extractLinkMetadata(page.response.body.toString("utf8"), page.response.url);
      const socialHost = /(^|\.)(instagram|twitter|x)\.com$/.test(new URL(page.response.url).hostname);
      if (socialHost && (/^(?:log\s?in|sign\s?up).*(?:instagram|twitter|x)\b/i.test(pageMetadata.title || "") || /^(?:log\s?in|sign\s?up|create an account).*(?:instagram|twitter)\b/i.test(pageMetadata.description || ""))) {
        pageMetadata = undefined;
        reason = "restricted";
      }
    }
  }
  const social = !pageMetadata?.description ? await fetchSocialOembed(sourceUrl, signal) : null;
  const videoId = youtubeId(sourceUrl);
  const defaultImage = videoId ? `https://img.youtube.com/vi/${videoId}/hqdefault.jpg` : null;
  const pageImage = pageMetadata?.imageUrl !== defaultImage ? pageMetadata?.imageUrl : null;
  const imageUrl = pageImage || oembed?.imageUrl || defaultImage;
  const title = pageMetadata?.title && !isGenericSourceTitle(pageMetadata.title) ? pageMetadata.title : oembed?.title || null;
  if (!pageMetadata && !oembed && !social && !imageUrl) return { reason: reason || "metadata_unavailable" };
  return { metadata: { ...pageMetadata, title, description: pageMetadata?.description || social?.description || null, imageUrl,
    ...(social && !pageMetadata?.description ? { descriptionSource: social.descriptionSource, descriptionTruncated: social.descriptionTruncated } : {}) }, reason,
    thumbnailSource: pageImage ? "public_page" : oembed?.imageUrl ? "youtube_oembed" : imageUrl ? "youtube_thumbnail" : undefined };
}
