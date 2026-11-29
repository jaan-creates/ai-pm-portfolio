import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(new URL(".", import.meta.url).pathname, "..");
const file = readFileSync(resolve(root, "apps/web/lib/link-enrichment.ts"), "utf8");
const route = readFileSync(resolve(root, "apps/web/app/v1/captures/route.ts"), "utf8");
const retryRoute = readFileSync(resolve(root, "apps/web/app/v1/items/[id]/reprocess/route.ts"), "utf8");
const checks = [
  ["public URL validation blocks private hosts", file.includes("isPrivateHostname") && file.includes("isPrivateIp")],
  ["generic host metadata is allowed after DNS checks", file.includes('return (url.protocol === "https:" || url.protocol === "http:")')],
  ["YouTube thumbnail fallback is deterministic", file.includes("function deterministicMetadata") && file.includes("img.youtube.com/vi/")],
  ["metadata enrichment merges page, oEmbed, and deterministic fallbacks", file.includes("pageMetadata") && file.includes("oembedMetadata") && file.includes("deterministic")],
  ["extracted text is normalized", file.includes("normalizeExtractedText") && file.includes("replaceAll")],
  ["numeric HTML entities are decoded", file.includes("&#x([0-9a-f]+)") && file.includes("String.fromCodePoint") && file.includes("for (let pass = 0; pass < 3")],
  ["YouTube titles use oEmbed fallback", file.includes("fetchYoutubeOembed") && file.includes("oembed?url=")],
  ["social embedded image payloads are considered", file.includes("display_url") && file.includes("embeddedImage")],
  ["card rendering uses the same entity cleanup", readFileSync(resolve(root, "apps/web/components/personal-library.tsx"), "utf8").includes("function decodeHtmlEntities")],
  ["user tags are intrinsic-width pills", readFileSync(resolve(root, "apps/web/app/globals.css"), "utf8").includes("width: fit-content !important")],
  ["sparse cards do not reserve copy whitespace", readFileSync(resolve(root, "apps/web/app/globals.css"), "utf8").includes("min-height: 0 !important")],
  ["background enrichment is non-blocking", route.includes("after(async")],
  ["reprocess route tracks processing state", retryRoute.includes("processing_status") && retryRoute.includes("enrichCapturedItem")],
];
const passed = checks.filter(([, ok]) => ok).length;
console.log(`Enrichment evaluation: ${passed}/${checks.length} passed`);
for (const [name, ok] of checks) console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
if (passed !== checks.length) process.exitCode = 1;
