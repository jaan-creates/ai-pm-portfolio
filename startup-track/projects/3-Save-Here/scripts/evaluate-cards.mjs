import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = fileURLToPath(new URL("..", import.meta.url));
const file = readFileSync(resolve(root, "apps/web/components/personal-library.tsx"), "utf8");
const css = readFileSync(resolve(root, "apps/web/app/globals.css"), "utf8");
const editor = readFileSync(resolve(root, "apps/web/components/detail-title-editor.tsx"), "utf8");
const tags = readFileSync(resolve(root, "apps/web/lib/item-tags.ts"), "utf8");
const layout = readFileSync(resolve(root, "apps/web/app/layout.tsx"), "utf8");
const manifest = readFileSync(resolve(root, "apps/web/app/manifest.ts"), "utf8");
const cardStart = file.indexOf('<article className="media-card"');
const cardEnd = file.indexOf("</article>", cardStart);
const cardMarkup = cardStart >= 0 && cardEnd >= 0 ? file.slice(cardStart, cardEnd) : "";
const detailMarkup = file.slice(file.indexOf("{selectedItem && ("));
const checks = [
  ["saved titles render on cards and edit in details", file.includes('className="card-title"') && file.includes("<DetailTitleEditor") && editor.includes("Save title") && !file.includes("<EditableCardTitle")],
  ["users can correct each saved category in details", file.includes('className="detail-category"') && file.includes("saveCategory(selectedItem, event.target.value)")],
  ["cards show only the preview, category, and title", cardMarkup.includes("<PreviewVisual") && cardMarkup.includes('className="card-category-label"') && cardMarkup.includes('className="card-title"') && !/(enrichment-status|card-source|card-category\"|metadata-summary|metadata-fact|suggested-tags|Keep for|Refresh details)/.test(cardMarkup)],
  ["iOS and installed share target use the Save & Recall name", layout.includes('title: "Save & Recall"') && manifest.includes('short_name: "Save & Recall"')],
  ["refresh feedback and controls stay in item details", detailMarkup.includes("refreshMessage(detailLast)") && detailMarkup.includes('className="secondary-button"')],
  ["grouping uses purpose before format", file.includes("matchesLibraryGroup") && file.includes("semanticTags(item)")],
  ["source pill strips www prefix", file.includes("function sourceLabel") && file.includes("www")],
  ["content-first visual container", file.includes("media-card-visual")],
  ["format is source-aware", file.includes("formatCardCategory(source, format)") && file.includes("formatLabel(item)")],
  ["trustworthy useful fact is optional", file.includes("detailFact &&") && file.includes("function usefulFact")],
  ["titles avoid platform-only fallbacks", file.includes("function cardTitle") && file.includes("Saved YouTube video") && file.includes("Saved article")],
  ["source and format form a single card category", file.includes("formatCardCategory(source, format)") && file.includes('className="card-category-label"')],
  ["derived tags are bounded", tags.includes("result.length === 6") && detailMarkup.includes('aria-label="Suggested tags"') && !file.includes("<span className=\"tag-group-label\">Derived</span>")],
  ["user note remains in item details", detailMarkup.includes("selectedItem.user_note") && detailMarkup.includes('className="card-context-label"')],
  ["open graph preview candidates are supported", file.includes("og_image_url") && file.includes("open_graph_image_url")],
  ["YouTube thumbnail fallback is supported", file.includes("img.youtube.com/vi/") && file.includes("maxresdefault.jpg")],
  ["missing previews use a concise fallback", file.includes('className="media-card-visual visual-fallback"') && file.includes("Preview unavailable") && !file.includes("Original source preserved")],
  ["cards remain keyboard/clickable", file.includes('role={url ? "link" : undefined}') && file.includes("onKeyDown")],
  ["raw URL is not rendered as card copy", !cardMarkup.includes("original_url") && !cardMarkup.includes("canonical_url")],
  ["source categories use readable platform labels", file.includes('return "YouTube"') && file.includes('return "Instagram"') && file.includes('return "GitHub"')],
  ["escaped newline artifacts are cleaned", file.includes(String.raw`replaceAll("\\n", " ")`) && file.includes(String.raw`replaceAll("\n", " ")`)],
  ["search match explanations stay in item details", file.includes("function matchExplanation") && detailMarkup.includes("matchExplanation(selectedItem, query)")],
  ["social captions are cleaned instead of suppressed", file.includes("itemDescription") && !file.includes("const noisy =") && readFileSync(resolve(root, "apps/web/lib/source-description.ts"), "utf8").includes("const prefix =")],
  ["intent filters are source-aware", file.includes("const kind = sourceKind") && file.includes('kind === "youtube"')],
  ["derived tags have a fallback", tags.includes("suggested_tags") && detailMarkup.includes("deriveItemTags(selectedItem)")],
  ["saved items use measured two-column masonry", file.includes("<MasonryGrid>") && css.includes("grid-template-columns:repeat(2,minmax(0,1fr))")],
  ["two-column masonry remains on small phones", css.includes("@media(max-width:560px) { .personal-grid.masonry-grid { grid-template-columns:repeat(2,minmax(0,1fr))")],
  ["card text and media keep natural heights", /height\s*:\s*auto/.test(css) && css.includes(".personal-grid .card-title") && css.includes(".personal-grid .media-card-visual img")],
  ["metadata text is normalized", file.includes("stripSocialPrefix") && file.includes("replaceAll")],
];
const rows = checks.map(([id, passed]) => ({ id, passed }));
const passed = rows.filter((row) => row.passed).length;
const result = { total: rows.length, passed, failed: rows.length - passed, rows };
if (process.argv.includes("--json")) console.log(JSON.stringify(result, null, 2));
else {
  console.log(`Card anatomy evaluation: ${passed}/${rows.length} passed (${Math.round((passed / rows.length) * 100)}%)`);
  for (const row of rows) console.log(`${row.passed ? "PASS" : "FAIL"} ${row.id}`);
}
if (result.failed > 0) process.exitCode = 1;
