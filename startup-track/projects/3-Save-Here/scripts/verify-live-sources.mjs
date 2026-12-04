import { spawnSync } from "node:child_process";
if (!process.env.npm_execpath?.includes("pnpm")) throw new Error("Run this check using pnpm test:live-sources.");
const result = spawnSync(process.execPath, [process.env.npm_execpath, "--filter", "@save-recall/web", "exec", "vitest", "run", "lib/live-source-extraction.test.ts"], { stdio: "inherit", env: { ...process.env, LIVE_SOURCE_TESTS: "1" }, shell: false });
process.exitCode = result.status ?? 1;
