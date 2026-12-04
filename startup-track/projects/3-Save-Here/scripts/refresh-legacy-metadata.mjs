import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

export async function refreshLegacyMetadata(config, request = fetch) {
  const { supabaseUrl, serviceKey, appUrl, workerSecret, apply = false, owner } = config;
  const limit = Math.min(20, Math.max(1, Number(config.limit) || 20));
  if (!supabaseUrl || !serviceKey) throw new Error("Server-side Supabase configuration is required.");
  const rest = new URL("/rest/v1/", supabaseUrl);
  const headers = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, "Content-Type": "application/json" };
  async function db(path, options = {}) {
    const response = await request(new URL(path, rest), { ...options, headers: { ...headers, ...options.headers }, signal: AbortSignal.timeout(30_000) });
    if (!response.ok) throw new Error(`Metadata maintenance database request failed (${response.status}).`);
    return response.status === 204 ? null : response.json();
  }
  const query = new URLSearchParams({ select: "id,owner_id", deleted_at: "is.null", original_url: "not.is.null", or: "(enrichment_version.is.null,enrichment_version.neq.deterministic-link-v3)", order: "saved_at.asc,id.asc", limit: String(limit) });
  if (owner) {
    if (!/^[0-9a-f-]{36}$/i.test(owner)) throw new Error("Owner must be a UUID.");
    query.set("owner_id", `eq.${owner}`);
  }
  const candidates = await db(`items?${query}`);
  if (!Array.isArray(candidates)) throw new Error("Unexpected candidate response.");
  if (!apply || !candidates.length) return { dry_run: !apply, candidates: candidates.length, queued: 0, worker_calls: 0 };
  if (!appUrl || !workerSecret) throw new Error("Authenticated worker configuration is required for apply.");
  const endpoint = new URL("/api/jobs/process", appUrl);
  if (endpoint.protocol !== "https:" && endpoint.hostname !== "127.0.0.1" && endpoint.hostname !== "localhost") throw new Error("Use HTTPS for a hosted worker.");
  async function worker(diagnostics = false) {
    const url = new URL(endpoint);
    if (diagnostics) url.searchParams.set("diagnostics", "1");
    const response = await request(url, { method: diagnostics ? "GET" : "POST", headers: { Authorization: `Bearer ${workerSecret}`, "Content-Type": "application/json" }, ...(diagnostics ? {} : { body: "{}" }), signal: AbortSignal.timeout(65_000) });
    if (!response.ok || !response.headers.get("content-type")?.includes("application/json")) throw new Error("Worker is inaccessible or not returning JSON. No access-setting workaround is attempted.");
    return response.json();
  }
  const readiness = await worker(true);
  if (readiness.ai_titles_enabled !== false) throw new Error("Keep AI disabled before refreshing legacy metadata.");
  const ids = candidates.map((row) => row.id);
  if (ids.some((id) => !/^[0-9a-f-]{36}$/i.test(id))) throw new Error("Unexpected item ID.");
  const active = await db(`jobs?${new URLSearchParams({ select: "item_id", item_id: `in.(${ids.join(",")})`, status: "in.(queued,running,retry)", job_type: "eq.extract" })}`);
  const alreadyActive = new Set(active.map((row) => row.item_id));
  const jobs = candidates.filter((row) => !alreadyActive.has(row.id)).map((row) => ({ owner_id: row.owner_id, item_id: row.id, job_type: "extract", status: "queued", payload: { maintenance: "deterministic-link-v3" } }));
  if (jobs.length) await db("jobs", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify(jobs) });
  let calls = 0;
  let remaining = [];
  do {
    const result = await worker(); calls++;
    remaining = await db(`jobs?${new URLSearchParams({ select: "status", item_id: `in.(${ids.join(",")})`, status: "in.(queued,running,retry)", job_type: "eq.extract" })}`);
    if (!remaining.length || result.claimed === 0 || result.retried > 0) break;
  } while (calls < limit + 10);
  return { dry_run: false, candidates: candidates.length, queued: jobs.length, worker_calls: calls, remaining_active: remaining.length };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const owner = process.argv.find((value) => value.startsWith("--owner="))?.slice(8);
  refreshLegacyMetadata({ supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL, serviceKey: process.env.SUPABASE_SERVICE_ROLE_KEY, appUrl: process.env.SAVE_HERE_APP_URL, workerSecret: process.env.ENRICHMENT_WORKER_SECRET || process.env.CRON_SECRET, apply: process.argv.includes("--apply"), owner }).then((result) => console.log(JSON.stringify(result))).catch((error) => { console.error(error.message); process.exitCode = 1; });
}
