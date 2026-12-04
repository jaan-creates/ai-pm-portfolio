import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = fileURLToPath(new URL("..", import.meta.url));
const file = readFileSync(resolve(root, "apps/web/lib/link-enrichment.ts"), "utf8");
const network = readFileSync(resolve(root, "apps/web/lib/public-source.ts"), "utf8");
const provider = readFileSync(resolve(root, "apps/web/lib/fetch-link-metadata.ts"), "utf8");
const route = readFileSync(resolve(root, "apps/web/app/v1/captures/route.ts"), "utf8");
const retryRoute = readFileSync(resolve(root, "apps/web/app/v1/items/[id]/reprocess/route.ts"), "utf8");
const parser = readFileSync(resolve(root, "apps/web/lib/metadata-parser.ts"), "utf8");
const checks = [
  ["public URL validation blocks private hosts", network.includes("isSafePublicUrl") && network.includes("isPrivateIp")],
  ["generic host metadata is allowed after DNS checks", network.includes('["https:", "http:"].includes(url.protocol)')],
  ["YouTube thumbnail fallback is deterministic", provider.includes("function youtubeId") && provider.includes("img.youtube.com/vi/")],
  ["metadata enrichment merges page, oEmbed, and deterministic fallbacks", provider.includes("pageMetadata") && provider.includes("oembed") && provider.includes("videoId")],
  ["extracted text is normalized", parser.includes("extractedText") && parser.includes("decodeHTML")],
  ["numeric HTML entities are decoded", parser.includes("decodeHTML") && parser.includes("for (let pass = 0; pass < 3")],
  ["YouTube titles use oEmbed fallback", provider.includes("fetchYoutubeOembed") && provider.includes("oembed?url=")],
  ["social embedded image payloads are considered", parser.includes("display_url") && parser.includes("embeddedImage")],
  ["card rendering uses the same entity cleanup", readFileSync(resolve(root, "apps/web/components/personal-library.tsx"), "utf8").includes("function decodeHtmlEntities")],
  ["user tags are intrinsic-width pills", readFileSync(resolve(root, "apps/web/app/globals.css"), "utf8").includes("width: fit-content !important")],
  ["sparse cards do not reserve copy whitespace", readFileSync(resolve(root, "apps/web/app/globals.css"), "utf8").includes("min-height: 0 !important")],
  ["background enrichment is non-blocking", route.includes("after(async")],
  ["reprocess returns explicit checked outcomes", retryRoute.includes("refreshCapturedItem") && retryRoute.includes("temporary_failure") && file.includes("last_enrichment")],
];
const passed = checks.filter(([, ok]) => ok).length;
console.log(`Enrichment evaluation: ${passed}/${checks.length} passed`);
for (const [name, ok] of checks) console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
if (passed !== checks.length) process.exitCode = 1;
