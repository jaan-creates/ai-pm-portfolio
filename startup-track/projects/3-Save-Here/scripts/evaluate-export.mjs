import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = fileURLToPath(new URL("..", import.meta.url));
const route = readFileSync(resolve(root, "apps/web/app/v1/export/route.ts"), "utf8");
const library = readFileSync(resolve(root, "apps/web/components/personal-library.tsx"), "utf8");
const checks = [
  ["export requires authenticated owner", route.includes("auth.getUser") && route.includes("Authentication required")],
  ["export scopes items and assets to owner", route.includes("eq(\"owner_id\", authData.user.id)")],
  ["export contains versioned manifest", route.includes('format: "save-here-export"') && route.includes("version: 1")],
  ["profile can download export", library.includes("/v1/export") && library.includes("download")],
];
const passed = checks.filter(([, ok]) => ok).length;
console.log(`Export evaluation: ${passed}/${checks.length} passed`);
for (const [name, ok] of checks) console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
if (passed !== checks.length) process.exitCode = 1;
