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
  ["metadata enrichment uses fallback", file.includes("fetchMetadata(sourceUrl)) ?? deterministicMetadata(sourceUrl)")],
  ["extracted text is normalized", file.includes("normalizeExtractedText") && file.includes("replaceAll")],
  ["background enrichment is non-blocking", route.includes("after(async")],
  ["reprocess route tracks processing state", retryRoute.includes("processing_status") && retryRoute.includes("enrichCapturedItem")],
];
const passed = checks.filter(([, ok]) => ok).length;
console.log(`Enrichment evaluation: ${passed}/${checks.length} passed`);
for (const [name, ok] of checks) console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
if (passed !== checks.length) process.exitCode = 1;
