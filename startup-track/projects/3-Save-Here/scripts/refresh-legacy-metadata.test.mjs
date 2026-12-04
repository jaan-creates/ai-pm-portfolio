import { test } from "node:test";
import assert from "node:assert/strict";
import { refreshLegacyMetadata } from "./refresh-legacy-metadata.mjs";
const row = { id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", owner_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" };
const config = { supabaseUrl: "https://fixture.supabase.co", serviceKey: "synthetic-server-key", appUrl: "https://app.example.invalid", workerSecret: "synthetic-worker-secret" };
test("maintenance defaults to a read-only dry run", async () => {
  const calls = [];
  const result = await refreshLegacyMetadata(config, async (url, options) => { calls.push({ url, options }); assert.match(new URL(url).searchParams.get("or"), /deterministic-link-v3/); return Response.json([row]); });
  assert.equal(result.dry_run, true); assert.equal(calls.length, 1); assert.equal(calls[0].options.method, undefined);
});
test("maintenance refuses enabled AI or HTML access gates before writing", async () => {
  for (const enabled of [true, "html"]) {
    const methods = [];
    await assert.rejects(() => refreshLegacyMetadata({ ...config, apply: true }, async (url, options) => {
      methods.push(options.method);
      return String(url).includes("diagnostics") ? enabled === "html" ? new Response("Login page") : Response.json({ ai_titles_enabled: true }) : Response.json([row]);
    }));
    assert.equal(methods.includes("POST"), false);
  }
});
test("maintenance queues bounded owner-scoped jobs and verifies terminal outcomes", async () => {
  const posts = [];
  const result = await refreshLegacyMetadata({ ...config, apply: true, owner: row.owner_id }, async (url, options) => {
    const target = new URL(url);
    if (target.searchParams.has("diagnostics")) return Response.json({ ai_titles_enabled: false });
    if (target.pathname === "/api/jobs/process") return Response.json({ claimed: 1, retried: 0 });
    if (target.pathname.endsWith("/items")) { assert.equal(target.searchParams.get("owner_id"), `eq.${row.owner_id}`); return Response.json([row]); }
    if (options.method === "POST") { posts.push(JSON.parse(options.body)); return new Response(null, { status: 204 }); }
    return Response.json([]);
  });
  assert.equal(posts[0][0].owner_id, row.owner_id); assert.equal(result.remaining_active, 0); assert.equal(result.worker_calls, 1);
});
