export type EnrichmentReason = "timeout" | "restricted" | "not_found" | "metadata_unavailable" | "unsafe_url" | "no_source" | "network_error" | "save_failed" | "size_limit" | "unsupported_type" | "invalid_document";
export type EnrichmentField = "title" | "description" | "thumbnail" | "content_type";
export type EnrichmentResult = { result: "updated" | "unchanged" | "unavailable" | "temporary_failure"; reason?: EnrichmentReason; message: string; received_fields?: EnrichmentField[]; changed_fields?: EnrichmentField[] };

export function enrichmentFailure(reason: EnrichmentReason): EnrichmentResult {
  const temporary = ["timeout", "network_error", "save_failed"].includes(reason);
  const messages: Record<EnrichmentReason, string> = {
    timeout: "The source took too long to respond. Try refreshing again shortly.",
    restricted: "The source restricts public access.",
    not_found: "The source could not be found.",
    metadata_unavailable: "The source did not expose usable public details.",
    unsafe_url: "This source cannot be fetched safely. Open the original to review it.",
    no_source: "This save has no source link to refresh.",
    network_error: "The source could not be reached. Your save is safe. Try again shortly.",
    save_failed: "The refreshed details could not be saved. Please try again.",
    size_limit: "The source exceeds the safe download limit (4 MiB for pages, 10 MiB for PDFs).",
    unsupported_type: "This source format is not supported for detail extraction.",
    invalid_document: "The PDF is encrypted, damaged, or has no readable text or metadata.",
  };
  const message = reason === "save_failed" ? messages[reason] : `Refresh completed, but details couldn’t be retrieved. Your saved link is unchanged. ${messages[reason]}`;
  return { result: temporary ? "temporary_failure" : "unavailable", reason, message, received_fields: [], changed_fields: [] };
}
