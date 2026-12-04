export const MAX_TITLE_WORDS = 29;
export const MAX_TITLE_CHARACTERS = 240;
export const MAX_DESCRIPTION_CHARACTERS = 50_000;

export function normalizeTitle(value: string) {
  return value.replace(/\s+/gu, " ").trim();
}

export function titleWordCount(value: string) {
  const text = normalizeTitle(value);
  return text ? text.split(" ").length : 0;
}

export function titleValidation(value: string) {
  const text = normalizeTitle(value);
  if (!text) return "Enter a title.";
  if (titleWordCount(text) > MAX_TITLE_WORDS) return "Keep the title under 30 words (29 maximum).";
  if (text.length > MAX_TITLE_CHARACTERS) return "Keep the title within 240 characters.";
  return null;
}

export function compactTitle(value: string, stripSourcePrefix = true) {
  const normalized = normalizeTitle(value);
  const text = stripSourcePrefix ? normalized
    .replace(/^.{1,100}?\s+on\s+(?:Instagram|YouTube|Twitter|X)\s*:\s*/iu, "")
    .replace(/^["“]|["”]$/gu, "")
    .trim() : normalized;
  const words = text.split(" ").filter(Boolean).slice(0, MAX_TITLE_WORDS);
  while (words.join(" ").length > MAX_TITLE_CHARACTERS && words.length > 1) words.pop();
  return words.join(" ").slice(0, MAX_TITLE_CHARACTERS);
}

export function descriptionPreview(value: string, limit = 500) {
  if (value.length <= limit) return value;
  const prefix = value.slice(0, limit);
  const boundary = prefix.lastIndexOf(" ");
  return `${prefix.slice(0, boundary > limit * 0.7 ? boundary : limit).trimEnd()}…`;
}
