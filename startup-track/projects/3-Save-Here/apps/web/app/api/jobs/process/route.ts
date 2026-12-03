import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase-admin";
import { enrichCapturedItem } from "@/lib/link-enrichment";

export const runtime = "nodejs";
export const maxDuration = 60;

function matchesSecret(provided: string | null, expected?: string) {
  if (!provided || !expected) return false;
  const actual = Buffer.from(provided);
  const wanted = Buffer.from(expected);
  return actual.length === wanted.length && timingSafeEqual(actual, wanted);
}

export async function POST(request: Request) {
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "service_not_configured" }, { status: 503 });
  const secret = /^Bearer\s+(.+)$/i.exec(request.headers.get("authorization") ?? "")?.[1] ?? null;
  if (!matchesSecret(secret, process.env.ENRICHMENT_WORKER_SECRET || process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const { data: jobs, error } = await admin.client.rpc("claim_enrichment_jobs", { p_limit: 2 });
  if (error) {
    console.error("enrichment_job_claim_failed", { code: error.code });
    return NextResponse.json({ error: "job_claim_failed" }, { status: 503 });
  }

  let succeeded = 0;
  let retried = 0;
  for (const job of jobs ?? []) {
    try {
      const { data: item, error: itemError } = await admin.client.from("items")
        .select("id,owner_id,original_url")
        .eq("id", job.item_id).eq("owner_id", job.owner_id).maybeSingle();
      if (itemError) throw new Error("item_lookup_failed");
      const enriched = item?.original_url
        ? await enrichCapturedItem(admin.client, job.owner_id, job.item_id, item.original_url)
        : false;
      if (!enriched) {
        await admin.client.from("items").update({
          processing_status: "partial", capture_quality: "link_only",
        }).eq("id", job.item_id).eq("owner_id", job.owner_id);
      }
      await admin.client.from("jobs").update({
        status: "succeeded", finished_at: new Date().toISOString(), locked_at: null,
        last_error_code: enriched ? null : "metadata_unavailable",
      }).eq("id", job.id);
      succeeded += 1;
    } catch (failure) {
      const attemptsRemain = job.attempt_count < job.max_attempts;
      await admin.client.from("jobs").update({
        status: attemptsRemain ? "retry" : "failed",
        not_before: new Date(Date.now() + 5 * 60_000).toISOString(),
        finished_at: attemptsRemain ? null : new Date().toISOString(),
        locked_at: null,
        last_error_code: failure instanceof Error ? failure.message.slice(0, 80) : "metadata_failed",
      }).eq("id", job.id);
      if (attemptsRemain) retried += 1;
      else {
        await admin.client.from("items").update({
          processing_status: "partial", capture_quality: "link_only",
        }).eq("id", job.item_id).eq("owner_id", job.owner_id);
      }
    }
  }
  return NextResponse.json({ claimed: jobs?.length ?? 0, succeeded, retried }, { headers: { "Cache-Control": "no-store" } });
}

export const GET = POST;
