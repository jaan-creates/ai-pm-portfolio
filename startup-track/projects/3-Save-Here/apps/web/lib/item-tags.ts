import { itemDescription } from "./source-description";
type TagInput = {
  original_url?: string | null;
  canonical_url?: string | null;
  source_domain?: string | null;
  title?: string | null;
  user_note?: string | null;
  topics?: string[] | null;
  ai_metadata?: { preview_description?: unknown; suggested_tags?: unknown; [key: string]: unknown } | null;
};

const rules: Array<[string, RegExp]> = [
  ["recipe", /\b(recipe|cook(?:ing)?|ingredients?|meal|oats|sandwich|dessert|breakfast|dinner|burger)\b/iu],
  ["fitness", /\b(fitness|workout|gym|exercise|training|squat|yoga)\b/iu],
  ["shopping", /\b(buy|shop(?:ping)?|price|deal|product|ecommerce|store)\b/iu],
  ["travel", /\b(travel|trip|hotel|flight|visit|tour(?:ism)?|stays|staycation|places?|locations?|restaurant|cafe|beach|destination|itinerary)\b|\bstay\s+(?:in|at)\b/iu],
  ["learning", /\b(learn(?:ing)?|guide|tutorial|course|how[- ]to|explained|skills?|coding|engineer(?:s|ing)?)\b/iu],
  ["news", /\b(news|report|analysis|politics|history)\b/iu],
];
const generic = new Set(["instagram", "youtube", "twitter", "x", "web", "article", "video", "reel", "post", "saved link", "saved item", "instagram post", "instagram reel", "x post"]);

export function deriveItemTags(item: TagInput) {
  const suggestions = Array.isArray(item.ai_metadata?.suggested_tags) ? item.ai_metadata.suggested_tags.filter((v): v is string => typeof v === "string") : [];
  const existing = [...(item.topics ?? []), ...suggestions];
  const description = itemDescription(item);
  const text = [item.title, description, item.user_note, ...existing].filter(Boolean).join(" ");
  const inferred = rules.filter(([, pattern]) => pattern.test(text)).map(([tag]) => tag);
  const result: string[] = [];
  const seen = new Set<string>();
  for (const value of [...existing, ...inferred]) {
    const tag = value.replace(/^#+/, "").replace(/\s+/gu, " ").trim();
    const key = tag.toLocaleLowerCase();
    if (!tag || generic.has(key) || seen.has(key)) continue;
    seen.add(key);
    result.push(tag);
    if (result.length === 6) break;
  }
  return result;
}
