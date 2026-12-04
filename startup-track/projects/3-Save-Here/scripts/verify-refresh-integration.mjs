import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(new URL("../apps/web/package.json", import.meta.url));
const { createClient } = require("@supabase/supabase-js");

// Deliberately restricted to the disposable local stack. Credentials stay in memory.
const cli = process.env.SUPABASE_BINARY || (process.platform === "win32" ? "supabase.exe" : "supabase");
const status = spawnSync(cli, ["status", "--output", "json"], { encoding: "utf8", shell: false });
assert.equal(status.status, 0, "Start the local Supabase test stack first.");
const config = JSON.parse(status.stdout);
const api = config.API_URL;
assert.equal(new URL(api).hostname, "127.0.0.1", "Integration tests may only use local Supabase.");
assert.ok(config.JWT_SECRET && config.SERVICE_ROLE_KEY && config.ANON_KEY);
const owners = [randomUUID(), randomUUID()];
const emails = owners.map((id) => `refresh-${id}@example.invalid`);
const admin = createClient(api, config.SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
async function localSession(email) {
  const { data: link, error: linkError } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  assert.ok(!linkError && link.properties?.hashed_token, `Local session link generation failed: ${linkError?.message || "No token returned"}`);
  const client = createClient(api, config.ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await client.auth.verifyOtp({ token_hash: link.properties.hashed_token, type: "email" });
  assert.ok(!error && data.session, "Local test session verification failed.");
  return data.session.access_token;
}
function sql(query) {
  const result = spawnSync("docker", ["exec", "-i", "supabase_db_save-recall", "psql", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1"], { input: query, encoding: "utf8", shell: false });
  assert.equal(result.status, 0, "Local integration fixture SQL failed.");
}
function token(owner, expired = false) {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const body = `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ sub: owner, aud: "authenticated", role: "authenticated", iss: `${api}/auth/v1`, iat: now - 60, exp: expired ? now - 1 : now + 900, app_metadata: { provider: "google" } })}`;
  return `${body}.${createHmac("sha256", config.JWT_SECRET).update(body).digest("base64url")}`;
}
const app = "http://127.0.0.1:3101";
const server = spawn(process.execPath, ["apps/web/node_modules/next/dist/bin/next", "start", "apps/web", "--hostname", "127.0.0.1", "--port", "3101"], {
  env: { ...process.env, NEXT_PUBLIC_SUPABASE_URL: api, NEXT_PUBLIC_SUPABASE_ANON_KEY: config.ANON_KEY, SUPABASE_SERVICE_ROLE_KEY: config.SERVICE_ROLE_KEY, CAPTURE_TOKEN_PEPPER: randomUUID(), FEATURE_OPENAI_ENRICHMENT: "false" },
  stdio: ["ignore", "pipe", "pipe"], shell: false,
});
let serverLog = "";
server.stdout.on("data", (chunk) => { serverLog = (serverLog + chunk).slice(-6000); });
server.stderr.on("data", (chunk) => { serverLog = (serverLog + chunk).slice(-6000); });
async function rest(path, options = {}) {
  const response = await fetch(`${api}/rest/v1/${path}`, { ...options, headers: { apikey: config.SERVICE_ROLE_KEY, Authorization: `Bearer ${config.SERVICE_ROLE_KEY}`, "Content-Type": "application/json", ...options.headers } });
  assert.ok(response.ok, `Local fixture REST operation failed (${response.status}).`);
  return response.status === 204 ? null : response.json();
}
const report = [];
try {
  let ready = false;
  for (let attempt = 0; attempt < 60; attempt++) {
    if (server.exitCode !== null) throw new Error(`Compiled server exited before readiness. ${serverLog}`);
    try { ready = (await fetch(`${app}/api/health`)).ok; } catch { /* Still starting. */ }
    if (ready) break;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  assert.ok(ready, "Compiled local server did not become ready.");
  sql(owners.map((owner, i) => `insert into public.user_invites(email) values ('${emails[i]}'); insert into auth.users(instance_id,id,email,aud,role,email_confirmed_at,confirmation_token,recovery_token,email_change,email_change_token_new,email_change_token_current,reauthentication_token,raw_app_meta_data,created_at,updated_at) values ('00000000-0000-0000-0000-000000000000','${owner}','${emails[i]}','authenticated','authenticated',now(),'','','','','','','{"provider":"google","providers":["google"]}',now(),now());`).join("\n"));
  const sessions = await Promise.all(emails.map(localSession));
  const sources = [
    { name: "instagram-large-page", url: "https://www.instagram.com/p/DdtUD0EDKD4/" },
    { name: "instagram-caption", url: "https://www.instagram.com/reel/DfEsrlDNQGt/" },
    { name: "lucas-pdf", url: "https://0-lucas.github.io/digital-garden/99.-Books/Martin-Kleppmann---Designing-Data-Intensive-Applications_-O%E2%80%99Reilly-Media-(2017).pdf" },
  ];
  for (const source of sources) {
    const id = randomUUID();
    await rest("items", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify({ id, owner_id: owners[0], input_type: "url", content_type: "article", original_url: source.url, title: "My edited title", title_source: "user", user_note: "Tech learning" }) });
    const start = Date.now();
    const response = await fetch(`${app}/v1/items/${id}/reprocess`, { method: "POST", headers: { Authorization: `Bearer ${sessions[0]}` }, signal: AbortSignal.timeout(30_000) });
    const outcome = await response.json();
    assert.equal(response.status, 200, `${source.name}: refresh endpoint failed (${outcome.reason || outcome.error || outcome.message}).`);
    assert.equal(outcome.result, "updated", `${source.name}: ${outcome.message}`);
    assert.ok(outcome.received_fields.includes("description"), `${source.name}: ${outcome.message}`);
    const [stored] = await rest(`items?id=eq.${id}&select=title,content_type,ai_metadata,thumbnail_url,search_document`);
    assert.equal(stored.title, "My edited title");
    assert.ok(stored.ai_metadata.preview_description.length > 20);
    assert.ok(stored.search_document.includes(stored.ai_metadata.preview_description.slice(0, 40)), "Extracted text must enter database search.");
    if (source.name === "lucas-pdf") assert.equal(stored.content_type, "pdf");
    else { assert.ok(stored.thumbnail_url); assert.doesNotMatch(stored.ai_metadata.preview_description, /^\d[\d,.KMB]*\s+likes/i); }
    if (source.name === "instagram-caption") assert.match(stored.ai_metadata.preview_description, /Comment project bellow and I will send you the full list/);
    const foreign = await fetch(`${app}/v1/items/${id}/reprocess`, { method: "POST", headers: { Authorization: `Bearer ${sessions[1]}` } });
    assert.equal(foreign.status, 404, "A different owner must not refresh this save.");
    const expired = await fetch(`${app}/v1/items/${id}/reprocess`, { method: "POST", headers: { Authorization: `Bearer ${token(owners[0], true)}` } });
    assert.equal(expired.status, 401);
    const otherUserRows = await rest(`items?id=eq.${id}&select=id`, { headers: { apikey: config.ANON_KEY, Authorization: `Bearer ${sessions[1]}` } });
    assert.equal(otherUserRows.length, 0, "RLS must hide the refreshed item from other owners.");
    report.push({ name: source.name, endpoint_status: response.status, duration_ms: Date.now() - start, outcome: outcome.result, received_fields: outcome.received_fields, changed_fields: outcome.changed_fields, description_characters: stored.ai_metadata.preview_description.length, description_source: stored.ai_metadata.description_source, manual_title_preserved: true, search_document_updated: true, cross_user_refresh: foreign.status, expired_session: expired.status, cross_user_read_rows: otherUserRows.length });
  }
  mkdirSync("test-results", { recursive: true });
  writeFileSync("test-results/refresh-integration.json", JSON.stringify({ checked_at: new Date().toISOString(), build: "compiled-next-production", sources: report }, null, 2));
  console.log(`Compiled refresh integration passed for ${report.length} real sources; manual titles, search, RLS, foreign refresh rejection and expired sessions verified.`);
} finally {
  server.kill();
  sql(`delete from auth.users where id in ('${owners.join("','")}'); delete from public.user_invites where email in ('${emails.join("','")}');`);
}
