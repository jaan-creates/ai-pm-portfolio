export function formatCardCategory(source: string, format: string) {
  return [source.trim(), format.trim()].filter(Boolean).join(" ");
}
