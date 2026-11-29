import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(new URL(".", import.meta.url).pathname, "..");
const file = readFileSync(resolve(root, "apps/web/components/personal-library.tsx"), "utf8");
const checks = [
  ["source pill strips www prefix", file.includes("function sourceLabel") && file.includes("www")],
  ["content-first visual container", file.includes("media-card-visual")],
  ["format is source-aware", file.includes("card-source") && file.includes("formatLabel(item)")],
  ["trustworthy useful fact is optional", file.includes("metadata-fact") && file.includes("function usefulFact")],
  ["titles avoid platform-only fallbacks", file.includes("function cardTitle") && file.includes("Saved YouTube video") && file.includes("Saved article")],
  ["source and format are not repeated as separate rows", file.includes("{source} · {format}") && !file.includes("className=\\\"card-format\\\"")],
  ["derived tags are bounded", file.includes("function derivedTags") && file.includes(".slice(0, 6)") && file.includes("suggested-tags") && !file.includes("<span className=\"tag-group-label\">Derived</span>")],
  ["user-added context is distinguished", file.includes("Added: {addedTag}") && file.includes("added-tag")],
  ["open graph preview candidates are supported", file.includes("og_image_url") && file.includes("open_graph_image_url")],
  ["YouTube thumbnail fallback is supported", file.includes("img.youtube.com/vi/") && file.includes("maxresdefault.jpg")],
  ["blocked sources get a semantic fallback", file.includes("Source preserved · preview unavailable")],
  ["cards remain keyboard/clickable", file.includes('role={url ? "link" : undefined}') && file.includes("onKeyDown")],
  ["raw URL is not rendered as card copy", !file.includes("<div className=\"card-source\">{item.original_url}")],
  ["source icons identify platforms", file.includes("<Youtube") && file.includes("<Instagram") && file.includes("<Twitter")],
  ["escaped newline artifacts are cleaned", file.includes("replaceAll(\\"\\\\\\\\n\\", \\" \")") && file.includes("replaceAll(\\"\\n\\", \\" \")")],
  ["search match explanations exist", file.includes("function matchExplanation") && file.includes("match-explanation")],
  ["social metadata is suppressed", file.includes("function usefulSummary") && file.includes("likes?") && file.includes("posted|published")],
  ["intent filters are source-aware", file.includes("const kind = sourceKind") && file.includes("kind === \\"youtube\\"")],
  ["derived tags have a fallback", file.includes("function derivedTags") && file.includes("suggested_tags")],\n  ["masonry layout is content-aware", file.includes("column-count:3") && file.includes("break-inside:avoid")],\n  ["metadata text is normalized", file.includes("stripSocialPrefix") && file.includes("replaceAll")],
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
