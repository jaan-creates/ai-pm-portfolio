import type { SupabaseClient } from "@supabase/supabase-js";
import { compactTitle, isGenericPlatformDescription, isGenericSourceTitle, normalizeTitle } from "./item-text";
import { deriveItemTags } from "./item-tags";
import { enrichmentFailure, type EnrichmentField, type EnrichmentResult } from "./enrichment-result";

import { fetchLinkMetadata } from "./fetch-link-metadata";
export { extractLinkMetadata } from "./fetch-link-metadata";
import { normalizeSourceDescription } from "./source-description";
export { isSafePublicUrl } from "./public-source";
export type { LinkMetadata } from "./source-metadata";
export function deriveSuggestedTags(_sourceUrl: string, title: string | null, description: string | null) {
  return deriveItemTags({ title, original_url: _sourceUrl, ai_metadata: { preview_description: description } });
}
function isGenericTitle(value: string | null) {
  return !value || isGenericSourceTitle(value);
}
export async function refreshCapturedItem(client: SupabaseClient, ownerId: string, itemId: string, sourceUrl: string | null, timeoutMs = 20_000): Promise<EnrichmentResult> {
  const { data: item, error: readError } = await client.from("items")
    .select("title,title_source,content_type,thumbnail_url,thumbnail_source,user_note,topics,ai_metadata,updated_at")
    .eq("id", itemId).eq("owner_id", ownerId).is("deleted_at", null).maybeSingle();
  if (readError || !item) return enrichmentFailure("save_failed");
  const page = sourceUrl ? await fetchLinkMetadata(sourceUrl, AbortSignal.timeout(timeoutMs)) : { reason: "no_source" as const };
  const pageMetadata = page.metadata;
  const sourceTitle = pageMetadata?.title || null;
  const fetchedDescription = pageMetadata?.description || null;
  const imageUrl = pageMetadata?.imageUrl || null;
  const current = item.ai_metadata && typeof item.ai_metadata === "object" ? item.ai_metadata as Record<string, unknown> : {};
  const received: EnrichmentField[] = [];
  if (sourceTitle && !isGenericTitle(sourceTitle)) received.push("title");
  if (fetchedDescription) received.push("description");
  if (imageUrl) received.push("thumbnail");
  if (pageMetadata?.contentType) received.push("content_type");
  const available = received.length > 0;
  const storedDescription = typeof current.preview_description === "string" ? current.preview_description : "";
  const previous = normalizeSourceDescription(storedDescription, sourceUrl);
  const rank = (source: unknown) => source === "structured" || source === "pdf_metadata" ? 3 : source === "pdf_excerpt" ? 2 : 1;
  const keepFullDescription = !fetchedDescription || Boolean(previous && (rank(current.description_source) > rank(pageMetadata?.descriptionSource) ||
    rank(current.description_source) === rank(pageMetadata?.descriptionSource) && previous.length > fetchedDescription.length && current.description_truncated !== true));
  const description = keepFullDescription ? previous : fetchedDescription;
  const existingTitle = typeof item.title === "string" ? normalizeTitle(item.title) : "";
  const descriptionTitle = description?.split(/[.!?]/)[0];
  const usableDescriptionTitle = isGenericPlatformDescription(descriptionTitle) ? null : descriptionTitle;
  const titleCandidate = sourceTitle && !isGenericTitle(sourceTitle) ? sourceTitle : !isGenericTitle(existingTitle) ? existingTitle : usableDescriptionTitle || existingTitle;
  const title = item.title_source === "user" ? existingTitle : compactTitle(titleCandidate);
  const nextMetadata: Record<string, unknown> = {
    ...current,
    ...(sourceTitle ? { source_title: sourceTitle } : {}),
    ...(title !== existingTitle && existingTitle && !current.original_title ? { original_title: existingTitle } : {}),
    ...(description ? { preview_description: description } : {}),
    ...(!keepFullDescription && description ? { preview_description: description, description_source: pageMetadata?.descriptionSource, description_truncated: Boolean(pageMetadata?.descriptionTruncated) } : {}),
    ...(pageMetadata?.rawDescription || previous !== storedDescription ? { raw_source_description: pageMetadata?.rawDescription || storedDescription } : {}),
    ...(pageMetadata?.pdfPages ? { pdf_pages: pageMetadata.pdfPages, excerpt_pages: pageMetadata.excerptPages } : {}),
    ...(imageUrl ? { preview_image_url: imageUrl } : {}),
  };
  const changed: EnrichmentField[] = [];
  if (item.title_source !== "user" && title !== existingTitle && received.includes("title")) changed.push("title");
  if (received.includes("description") && description !== previous) changed.push("description");
  if (imageUrl && imageUrl !== item.thumbnail_url) changed.push("thumbnail");
  if (pageMetadata?.contentType && pageMetadata.contentType !== item.content_type) changed.push("content_type");
  const tags = deriveItemTags({ ...item, original_url: sourceUrl, title, ai_metadata: nextMetadata });
  const labels = changed.map((field) => field === "content_type" ? "content type" : field);
  const list = labels.length < 2 ? labels[0] : labels.slice(0, -1).join(", ") + " and " + labels.at(-1);
  const outcome: EnrichmentResult = available
    ? { result: changed.length ? "updated" : "unchanged", message: changed.length ? list![0].toUpperCase() + list!.slice(1) + " refreshed." + (!received.includes("description") ? " No additional description was available." : "") : "Refresh completed. No additional public details were found; existing details are unchanged.", received_fields: received, changed_fields: changed }
    : enrichmentFailure(page.reason ?? "metadata_unavailable");
  nextMetadata.suggested_tags = tags;
  nextMetadata.last_enrichment = { ...outcome, checked_at: new Date().toISOString() };
  if (available) nextMetadata.metadata_fetched_at = new Date().toISOString();
  const update: Record<string, unknown> = {
    ai_metadata: nextMetadata, topics: tags,
    ...(available && item.title_source !== "user" && title ? { title } : {}),
    ...(pageMetadata?.contentType ? { content_type: pageMetadata.contentType } : {}),
    thumbnail_url: imageUrl || item.thumbnail_url || null,
    thumbnail_source: imageUrl ? page.thumbnailSource || "public_page" : item.thumbnail_source || null,
    processing_status: available || item.thumbnail_url || current.preview_description ? "partial" : "failed",
    enrichment_version: "deterministic-link-v3",
    ...(available ? { capture_quality: "metadata" } : {}),
  };
  const write = client.from("items").update(update).eq("id", itemId).eq("owner_id", ownerId).is("deleted_at", null).eq("title_source", item.title_source ?? "source");
  if (item.updated_at) write.eq("updated_at", item.updated_at);
  const { data: saved, error } = await write.select("id").maybeSingle();
  if (error) return enrichmentFailure("save_failed");
  if (!saved) return { result: "unchanged", message: "This save changed while details were fetched. Your latest edits were preserved; refresh to see them.", received_fields: received, changed_fields: [] };
  return outcome;
}
export async function enrichCapturedItem(client: SupabaseClient, ownerId: string, itemId: string, sourceUrl: string | null): Promise<boolean> {
  // Keep a two-item worker batch plus optional future AI calls inside its 60s lease.
  const outcome = await refreshCapturedItem(client, ownerId, itemId, sourceUrl, 15_000);
  return outcome.result === "updated" || outcome.result === "unchanged";
}
