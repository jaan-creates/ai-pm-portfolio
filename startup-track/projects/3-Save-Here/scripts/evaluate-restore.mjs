import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = fileURLToPath(new URL("..", import.meta.url));
const route = readFileSync(resolve(root, "apps/web/app/v1/import/validate/route.ts"), "utf8");
const exportRoute = readFileSync(resolve(root, "apps/web/app/v1/export/route.ts"), "utf8");
const checks = [
  ["restore validation requires authentication", route.includes("auth.getUser") && route.includes("Authentication required")],
  ["restore validation is owner scoped", route.includes("eq(\"owner_id\", authData.user.id)")],
  ["restore validation checks manifest version", route.includes('format === "save-here-export"') && route.includes("version === 1")],
  ["restore validation detects orphan evidence", route.includes("orphanAssets") && route.includes("restorable")],
  ["export and validation use the same manifest format", exportRoute.includes('format: "save-here-export"') && route.includes('"save-here-export"')],
];
const passed = checks.filter(([, ok]) => ok).length;
console.log(`Restore evaluation: ${passed}/${checks.length} passed`);
for (const [name, ok] of checks) console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
if (passed !== checks.length) process.exitCode = 1;
