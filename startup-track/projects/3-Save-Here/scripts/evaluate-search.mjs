import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = fileURLToPath(new URL("..", import.meta.url));
const route = readFileSync(resolve(root, "apps/web/app/v1/search/route.ts"), "utf8");
const library = readFileSync(resolve(root, "apps/web/components/personal-library.tsx"), "utf8");
const checks = [
  ["search requires bearer authentication", route.includes("Authentication required") && route.includes("auth.getUser")],
  ["search is owner scoped", route.includes("eq(\"owner_id\", authData.user.id)")],
  ["search includes extracted context and tags", route.includes("preview_description") && route.includes("suggested_tags")],
  ["search ranks multiple recall fields", route.includes("matched_in") && route.includes("score")],
  ["client uses server search with local fallback", library.includes("/v1/search") && library.includes("localMatch")],
];
const passed = checks.filter(([, ok]) => ok).length;
console.log(`Search evaluation: ${passed}/${checks.length} passed`);
for (const [name, ok] of checks) console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
if (passed !== checks.length) process.exitCode = 1;
