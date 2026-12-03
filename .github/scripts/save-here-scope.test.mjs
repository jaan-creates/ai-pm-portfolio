import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { scopeForPaths } from "./save-here-scope.mjs";

test("unrelated portfolio changes do not require Save Here builds", () => {
  assert.deepEqual(scopeForPaths(["README.md", "startup-track/projects/2-Other/app.ts"]), { quality: false, ios: false });
});
test("web changes require full quality without a native rebuild", () => {
  assert.deepEqual(scopeForPaths(["startup-track/projects/3-Save-Here/apps/web/app/page.tsx"]), { quality: true, ios: false });
});
test("database changes require quality", () => {
  assert.deepEqual(scopeForPaths(["startup-track/projects/3-Save-Here/supabase/migrations/new.sql"]), { quality: true, ios: false });
});
test("native changes require both gates", () => {
  assert.deepEqual(scopeForPaths(["startup-track/projects/3-Save-Here/apps/ios/Host/SaveRecallApp.swift"]), { quality: true, ios: true });
});
test("quality workflow changes validate their own workflow", () => {
  assert.deepEqual(scopeForPaths([".github/workflows/save-here-quality.yml"]), { quality: true, ios: false });
});
test("native workflow changes validate both workflows", () => {
  assert.deepEqual(scopeForPaths([".github/workflows/save-here-ios.yml"]), { quality: true, ios: true });
});
test("scope helper changes cannot skip their own gates", () => {
  assert.deepEqual(scopeForPaths([".github/scripts/save-here-scope.test.mjs"]), { quality: true, ios: true });
});
test("similar project prefixes stay unrelated and spaces remain safe", () => {
  assert.deepEqual(scopeForPaths(["startup-track/projects/3-Save-Here-old/a.ts"]), { quality: false, ios: false });
  assert.deepEqual(scopeForPaths(["startup-track/projects/3-Save-Here/apps/web/a file.ts"]), { quality: true, ios: false });
});

test("invalid comparison revisions fail closed instead of reporting unaffected", () => {
  const result = spawnSync(process.execPath, [fileURLToPath(new URL("./save-here-scope.mjs", import.meta.url))], {
    encoding: "utf8",
    env: { ...process.env, BASE_SHA: "invalid", HEAD_SHA: "invalid", EVENT_NAME: "pull_request", GITHUB_OUTPUT: "" },
  });
  assert.equal(result.status, 1);
  assert.equal(result.stdout, "");
});
