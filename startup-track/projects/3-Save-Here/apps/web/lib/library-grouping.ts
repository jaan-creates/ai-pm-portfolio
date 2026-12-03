export type LibraryGroup = "all" | "watch" | "read" | "recipes" | "buy" | "places" | "ideas";
export type GroupableItem = { intent?: string | null; title?: string | null; user_note?: string | null; content_type?: string | null; source_domain?: string | null; original_url?: string | null; topics?: string[] | null; ai_metadata?: { preview_description?: unknown } | null };
const intentGroups: Record<string, LibraryGroup> = { watch: "watch", read: "read", cook: "recipes", buy: "buy", visit: "places", learn: "ideas", make: "ideas", try: "ideas", reference: "ideas" };
export const categoryOptions = [
  ["unknown", "Automatic"], ["watch", "To watch"], ["read", "To read"], ["cook", "Recipes"],
  ["buy", "To buy"], ["visit", "Places"], ["learn", "Ideas / learning"], ["make", "To make"], ["try", "To try"], ["reference", "Reference"],
] as const;
export function inferredGroup(text: string): LibraryGroup | null {
  if (/\b(recipe|cook(?:ing)?|ingredients?|oats|sandwich|breakfast|dinner)\b/i.test(text)) return "recipes";
  if (/\b(travel|places?|locations?|hotel|stays|staycation|trip|tour(?:ism)?|restaurant|cafe|beach|itinerary|destination|visit)\b|\bstay\s+(?:in|at)\b/i.test(text)) return "places";
  if (/\b(buy|shop(?:ping)?|product|price|deal|store)\b/i.test(text)) return "buy";
  if (/\b(learn|guide|tutorial|course|skills?|coding|engineer|ideas?|inspiration|project)\b/i.test(text)) return "ideas";
  return null;
}
export function libraryGroup(item: GroupableItem): LibraryGroup {
  const explicit = item.intent && intentGroups[item.intent];
  if (explicit) return explicit;
  // User context and edited title take priority over source format.
  const personal = inferredGroup([item.user_note, item.title, ...(item.topics ?? [])].filter(Boolean).join(" "));
  if (personal) return personal;
  const context = typeof item.ai_metadata?.preview_description === "string" ? inferredGroup(item.ai_metadata.preview_description) : null;
  if (context) return context;
  if (/youtube|youtu\.be/i.test(item.source_domain || item.original_url || "") || /video|reel/.test(item.content_type || "")) return "watch";
  if (/article|pdf|note/.test(item.content_type || "")) return "read";
  return "all";
}
export function matchesLibraryGroup(item: GroupableItem, group: LibraryGroup) {
  return group === "all" || libraryGroup(item) === group;
}
export function semanticTags(item: GroupableItem) {
  const group = libraryGroup(item);
  return group === "places" ? ["travel"] : group === "recipes" ? ["recipe"] : group === "buy" ? ["shopping"] : group === "ideas" ? ["learning"] : [];
}
