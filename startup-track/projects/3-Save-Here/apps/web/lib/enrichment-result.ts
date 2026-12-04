export type EnrichmentReason = "timeout" | "restricted" | "not_found" | "metadata_unavailable" | "unsafe_url" | "no_source" | "network_error" | "save_failed";
export type EnrichmentResult = { result: "updated" | "unchanged" | "unavailable" | "temporary_failure"; reason?: EnrichmentReason; message: string };

export function enrichmentFailure(reason: EnrichmentReason): EnrichmentResult {
  const temporary = ["timeout", "network_error", "save_failed"].includes(reason);
  const messages: Record<EnrichmentReason, string> = {
    timeout: "The source took too long to respond. Your save is safe. Try again shortly.",
    restricted: "This source restricts public access. Open the original or add a screenshot to keep more detail.",
    not_found: "The source could not be found. Your saved information is still available.",
    metadata_unavailable: "The source did not provide more public details. Open the original or add evidence.",
    unsafe_url: "This source cannot be fetched safely. Open the original to review it.",
    no_source: "This save has no source link to refresh.",
    network_error: "The source could not be reached. Your save is safe. Try again shortly.",
    save_failed: "The refreshed details could not be saved. Please try again.",
  };
  return { result: temporary ? "temporary_failure" : "unavailable", reason, message: messages[reason] };
}
