import type { SupabaseClient } from "@supabase/supabase-js";
import { parsePageMetadata, extractedText } from "./metadata-parser";
import { compactTitle, normalizeTitle } from "./item-text";
import { deriveItemTags } from "./item-tags";
import { enrichmentFailure, type EnrichmentReason, type EnrichmentResult } from "./enrichment-result";

const MAX_HTML_BYTES = 1_000_000;
export type LinkMetadata = {
  title: string | null; description: string | null; imageUrl: string | null;
  descriptionSource?: "structured" | "public_preview" | null;
  descriptionTruncated?: boolean;
};
export function deriveSuggestedTags(_sourceUrl: string, title: string | null, description: string | null) {
  return deriveItemTags({ title, ai_metadata: { preview_description: description } });
}
function isGenericTitle(value: string | null) {
  return !value || new Set(["youtube", "instagram", "x", "twitter", "video", "reel", "post", "article", "saved item", "saved link", "saved article"]).has(normalizeTitle(value).toLowerCase());
}
function isPrivateHostname(hostname: string) {
  const host = hostname.toLowerCase().replace(/[\[\]]/g, "");
  return host === "localhost" || host.endsWith(".local") || host === "::1";
}
function isPrivateIp(address: string) {
  const value = address.toLowerCase().replace(/[\[\]]/g, "");
  if (value === "::" || value === "::1" || /^(fc|fd|fe[89ab]|ff)/.test(value)) return true;
  const mapped = value.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/)?.[1] ?? value;
  // Hex IPv4-mapped addresses must not bypass the private-range checks.
  if (mapped.startsWith("::ffff:")) return true;
  const octets = mapped.split(".").map(Number);
  if (octets.length !== 4 || octets.some((v) => !Number.isInteger(v) || v < 0 || v > 255)) return false;
  return octets[0] === 10 || octets[0] === 127 || octets[0] === 0 || octets[0] >= 224 ||
    octets[0] === 192 && octets[1] === 168 || octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31 ||
    octets[0] === 169 && octets[1] === 254 || octets[0] === 100 && octets[1] >= 64 && octets[1] <= 127;
}
export function isSafePublicUrl(value: string) {
  try { const url = new URL(value); return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password && !isPrivateHostname(url.hostname) && !isPrivateIp(url.hostname); }
  catch { return false; }
}
async function resolvePublicAddress(hostname: string) {
  const { lookup } = await import("node:dns/promises");
  const addresses = await lookup(hostname, { all: true, verbatim: true });
  return addresses.length && !addresses.some((v) => isPrivateIp(v.address)) ? addresses[0] : null;
}
function youtubeId(sourceUrl: string) {
  try {
    const url = new URL(sourceUrl);
    if (!(url.hostname === "youtube.com" || url.hostname.endsWith(".youtube.com") || url.hostname === "youtu.be")) return null;
    const id = url.hostname === "youtu.be" ? url.pathname.slice(1) : url.searchParams.get("v") ?? url.pathname.match(/\/(?:shorts|embed)\/([^/?]+)/)?.[1];
    return id && /^[\w-]+$/.test(id) ? id : null;
  } catch { return null; }
}
export function extractLinkMetadata(html: string, sourceUrl: string): LinkMetadata {
  const parsed = parsePageMetadata(html);
  let imageUrl: string | null = null;
  if (parsed.image) {
    try { const candidate = new URL(parsed.image, sourceUrl).toString(); if (isSafePublicUrl(candidate)) imageUrl = candidate; } catch { /* Keep the source. */ }
  }
  const id = youtubeId(sourceUrl);
  imageUrl ||= id ? `https://img.youtube.com/vi/${id}/hqdefault.jpg` : null;
  return { title: parsed.title, description: parsed.description, imageUrl, descriptionSource: parsed.descriptionSource, descriptionTruncated: parsed.descriptionTruncated };
}
type PageResult = { metadata?: LinkMetadata; reason?: EnrichmentReason };
async function requestPublicHtml(url: string, signal: AbortSignal, redirectsLeft = 3): Promise<PageResult> {
  if (!isSafePublicUrl(url)) return { reason: "unsafe_url" };
  if (signal.aborted) return { reason: "timeout" };
  const parsed = new URL(url);
  const address = await Promise.race([resolvePublicAddress(parsed.hostname).catch(() => null), new Promise<null>((resolve) => signal.addEventListener("abort", () => resolve(null), { once: true }))]);
  if (!address) return { reason: signal.aborted ? "timeout" : "network_error" };
  if (signal.aborted) return { reason: "timeout" };
  const transport = parsed.protocol === "https:" ? await import("node:https") : await import("node:http");
  return new Promise((resolve) => {
    const request = transport.get({
      hostname: address.address, port: parsed.port || undefined, path: `${parsed.pathname}${parsed.search}`,
      headers: { accept: "text/html,application/xhtml+xml", "user-agent": "SaveHereBot/0.2 (+personal-library)", host: parsed.host },
      servername: parsed.hostname,
      lookup: (_host, _options, callback) => callback(null, address.address, address.family),
      timeout: 4_000, signal,
    }, (response) => {
      const status = response.statusCode ?? 0;
      const location = response.headers.location;
      if (status >= 300 && status < 400 && location && redirectsLeft > 0) {
        response.resume();
        try {
          const next = new URL(location, parsed);
          if (/\/(accounts\/login|login|signin)(?:\/|$)/i.test(next.pathname)) resolve({ reason: "restricted" });
          else void requestPublicHtml(next.toString(), signal, redirectsLeft - 1).then(resolve);
        } catch { resolve({ reason: "metadata_unavailable" }); }
        return;
      }
      if (status < 200 || status >= 300 || !String(response.headers["content-type"] ?? "").includes("text/html")) {
        response.resume();
        resolve({ reason: [401, 403].includes(status) ? "restricted" : [404, 410].includes(status) ? "not_found" : status >= 429 ? "network_error" : "metadata_unavailable" });
        return;
      }
      if (Number(response.headers["content-length"] ?? 0) > MAX_HTML_BYTES) { response.resume(); resolve({ reason: "metadata_unavailable" }); return; }
      const chunks: Buffer[] = [];
      let size = 0;
      response.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size > MAX_HTML_BYTES) { resolve({ reason: "metadata_unavailable" }); request.destroy(); }
        else chunks.push(chunk);
      });
      response.on("end", () => resolve({ metadata: extractLinkMetadata(Buffer.concat(chunks).toString("utf8"), parsed.toString()) }));
      response.on("error", () => resolve({ reason: signal.aborted ? "timeout" : "network_error" }));
    });
    request.on("timeout", () => { resolve({ reason: "timeout" }); request.destroy(); });
    request.on("error", () => resolve({ reason: signal.aborted ? "timeout" : "network_error" }));
  });
}
async function fetchYoutubeOembed(sourceUrl: string, signal: AbortSignal): Promise<LinkMetadata | null> {
  if (!youtubeId(sourceUrl)) return null;
  try {
    const response = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(sourceUrl)}&format=json`, { signal: AbortSignal.any([signal, AbortSignal.timeout(2_000)]), headers: { accept: "application/json" } });
    if (!response.ok) return null;
    const payload = await response.json() as { title?: unknown; thumbnail_url?: unknown };
    return { title: typeof payload.title === "string" ? normalizeTitle(extractedText(payload.title)) : null, description: null, imageUrl: typeof payload.thumbnail_url === "string" && isSafePublicUrl(payload.thumbnail_url) ? payload.thumbnail_url : null };
  } catch { return null; }
}
export async function refreshCapturedItem(client: SupabaseClient, ownerId: string, itemId: string, sourceUrl: string | null): Promise<EnrichmentResult> {
  const { data: item, error: readError } = await client.from("items")
    .select("title,title_source,thumbnail_url,thumbnail_source,user_note,topics,ai_metadata,search_document,updated_at")
    .eq("id", itemId).eq("owner_id", ownerId).is("deleted_at", null).maybeSingle();
  if (readError || !item) return enrichmentFailure("save_failed");
  const signal = AbortSignal.timeout(10_000);
  const page: PageResult = sourceUrl ? await requestPublicHtml(sourceUrl, signal) : { reason: "no_source" };
  const oembed = sourceUrl ? await fetchYoutubeOembed(sourceUrl, signal) : null;
  const pageMetadata = page.metadata;
  const sourceTitle = pageMetadata?.title || oembed?.title || null;
  const fetchedDescription = pageMetadata?.description || null;
  const videoId = sourceUrl ? youtubeId(sourceUrl) : null;
  const imageUrl = pageMetadata?.imageUrl || oembed?.imageUrl || (videoId ? `https://img.youtube.com/vi/${videoId}/hqdefault.jpg` : null);
  const current = item.ai_metadata && typeof item.ai_metadata === "object" ? item.ai_metadata as Record<string, unknown> : {};
  const available = Boolean(sourceTitle && !isGenericTitle(sourceTitle) || fetchedDescription || imageUrl);
  const keepFullDescription = pageMetadata?.descriptionSource !== "structured" && typeof current.preview_description === "string" && current.preview_description.length > (fetchedDescription?.length ?? 0);
  const description = keepFullDescription ? current.preview_description as string : fetchedDescription;
  const existingTitle = typeof item.title === "string" ? normalizeTitle(item.title) : "";
  const title = item.title_source === "user" ? existingTitle : compactTitle(isGenericTitle(existingTitle) ? sourceTitle || description?.split(/[.!?]/)[0] || existingTitle : existingTitle);
  const nextMetadata: Record<string, unknown> = {
    ...current,
    ...(sourceTitle ? { source_title: sourceTitle } : {}),
    ...(title !== existingTitle && existingTitle && !current.original_title ? { original_title: existingTitle } : {}),
    ...(!keepFullDescription && description ? { preview_description: description, description_source: pageMetadata?.descriptionSource, description_truncated: Boolean(pageMetadata?.descriptionTruncated) } : {}),
    ...(imageUrl ? { preview_image_url: imageUrl } : {}),
  };
  const tags = deriveItemTags({ ...item, title, ai_metadata: nextMetadata });
  const changed = Boolean(available && (title !== existingTitle || imageUrl && imageUrl !== item.thumbnail_url || description && description !== current.preview_description) || JSON.stringify(tags) !== JSON.stringify(item.topics ?? []));
  const outcome: EnrichmentResult = available
    ? { result: changed ? "updated" : "unchanged", message: changed ? "Details refreshed." : "Details checked. No additional public information was found." }
    : enrichmentFailure(page.reason ?? "metadata_unavailable");
  nextMetadata.suggested_tags = tags;
  nextMetadata.last_enrichment = { ...outcome, checked_at: new Date().toISOString() };
  nextMetadata.metadata_fetched_at = new Date().toISOString();
  const update: Record<string, unknown> = {
    ai_metadata: nextMetadata, topics: tags,
    ...(item.title_source !== "user" && title ? { title } : {}),
    thumbnail_url: imageUrl || item.thumbnail_url || null,
    thumbnail_source: imageUrl ? pageMetadata?.imageUrl ? "public_page" : oembed?.imageUrl ? "youtube_oembed" : "youtube_thumbnail" : item.thumbnail_source || null,
    processing_status: available || item.thumbnail_url || current.preview_description ? "partial" : "failed",
    enrichment_version: "deterministic-link-v2",
    ...(available ? { capture_quality: "metadata" } : {}),
  };
  const write = client.from("items").update(update).eq("id", itemId).eq("owner_id", ownerId).is("deleted_at", null).eq("title_source", item.title_source ?? "source");
  if (item.updated_at) write.eq("updated_at", item.updated_at);
  const { data: saved, error } = await write.select("id").maybeSingle();
  if (error) return enrichmentFailure("save_failed");
  if (!saved) return { result: "unchanged", message: "This save changed while details were fetched. Your latest edits were preserved; refresh to see them." };
  return outcome;
}
export async function enrichCapturedItem(client: SupabaseClient, ownerId: string, itemId: string, sourceUrl: string | null): Promise<boolean> {
  const outcome = await refreshCapturedItem(client, ownerId, itemId, sourceUrl);
  return outcome.result === "updated" || outcome.result === "unchanged";
}
