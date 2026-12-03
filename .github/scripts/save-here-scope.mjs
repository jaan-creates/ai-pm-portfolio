import { appendFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = "startup-track/projects/3-Save-Here/";
export function scopeForPaths(paths) {
  const shared = paths.some((path) => path.startsWith(".github/scripts/save-here-scope"));
  const ios = shared || paths.some((path) => path.startsWith(root + "apps/ios/") || path === ".github/workflows/save-here-ios.yml");
  const quality = ios || paths.some((path) => path.startsWith(root) || path === ".github/workflows/save-here-quality.yml");
  return { quality, ios };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  try {
    const base = process.env.BASE_SHA || "";
    const head = process.env.HEAD_SHA || "";
    let scope;
    if (process.env.EVENT_NAME === "workflow_dispatch" || /^0{40}$/.test(base)) {
      scope = { quality: true, ios: true };
    } else {
      if (!/^[0-9a-f]{40}$/i.test(base) || !/^[0-9a-f]{40}$/i.test(head)) throw new Error("Missing comparison revisions");
      const paths = execFileSync("git", ["diff", "--name-only", "-z", base, head, "--"], { encoding: "utf8" }).split("\0").filter(Boolean);
      scope = scopeForPaths(paths);
    }
    const output = `quality=${scope.quality}\nios=${scope.ios}\n`;
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, output);
    process.stdout.write(output);
  } catch {
    console.error("Release scope detection failed. Required gates must fail closed.");
    process.exitCode = 1;
  }
}
