import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase-admin";
import { enrichCapturedItem } from "@/lib/link-enrichment";
import { compactTitle } from "@/lib/item-text";

export const runtime = "nodejs";
export const maxDuration = 60;

function titleWithinLimit(value: string) {
  return compactTitle(value);
}

async function generateAiTitle(context: string, apiKey: string) {
  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    signal: AbortSignal.timeout(12_000),
    headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
    body: JSON.stringify({
      model: "gpt-4o-mini",
      temperature: 0.2,
      max_tokens: 80,
      messages: [
        { role: "system", content: "Write one clear, specific library title in fewer than 30 words. Return only the title. Do not invent facts." },
        { role: "user", content: context.slice(0, 6000) },
      ],
    }),
  });
  if (!response.ok) throw new Error("title_provider_failed");
  const result = await response.json() as {
    id?: string;
    choices?: Array<{ message?: { content?: string } }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  const title = titleWithinLimit(result.choices?.[0]?.message?.content ?? "");
  if (!title) throw new Error("title_empty");
  return {
    title,
    requestId: result.id ?? "",
    promptTokens: result.usage?.prompt_tokens ?? 0,
    completionTokens: result.usage?.completion_tokens ?? 0,
  };
}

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

  if (new URL(request.url).searchParams.get("diagnostics") === "1") {
    return NextResponse.json({ ai_titles_enabled: process.env.FEATURE_OPENAI_ENRICHMENT === "true", openai_key_configured: Boolean(process.env.OPENAI_API_KEY), monthly_cap_inr: 750 }, { headers: { "Cache-Control": "no-store" } });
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
        .select("id,owner_id,original_url,title,title_source,user_note,ai_metadata,capture_quality")
        .eq("id", job.item_id).eq("owner_id", job.owner_id).maybeSingle();
      if (itemError) throw new Error("item_lookup_failed");
      const enriched = item?.original_url
        ? await enrichCapturedItem(admin.client, job.owner_id, job.item_id, item.original_url)
        : false;
      if (!enriched) {
        await admin.client.from("items").update({
          processing_status: "partial", capture_quality: item?.capture_quality === "metadata" ? "metadata" : "link_only",
        }).eq("id", job.item_id).eq("owner_id", job.owner_id);
      }

      // Re-read the enrichment result before generating a title.
      const { data: enrichedItem } = await admin.client.from("items")
        .select("title,title_source,user_note,ai_metadata")
        .eq("id", job.item_id).eq("owner_id", job.owner_id).maybeSingle();

      // AI titles are opt-in and use an atomic server-side INR reservation.
      const apiKey = process.env.OPENAI_API_KEY;
      if (enriched && process.env.FEATURE_OPENAI_ENRICHMENT === "true" && apiKey && enrichedItem?.title_source !== "user") {
        const month = new Date();
        month.setUTCDate(1);
        month.setUTCHours(0, 0, 0, 0);
        const { data: reserved, error: reserveError } = await admin.client.rpc("reserve_ai_title_budget", {
          p_job_id: job.id,
          p_owner_id: job.owner_id,
          p_item_id: job.item_id,
          p_month_start: month.toISOString().slice(0, 10),
          p_budget_inr: 750,
          p_reservation_inr: 1,
        });
        if (reserved === true && !reserveError) {
          try {
            const metadata = enrichedItem?.ai_metadata && typeof enrichedItem.ai_metadata === "object" ? enrichedItem.ai_metadata as Record<string, unknown> : {};
            const generated = await generateAiTitle(
              [enrichedItem?.title, metadata.preview_description, enrichedItem?.user_note].filter((value) => typeof value === "string" && value.trim()).join("\n\n"),
              apiKey,
            );
            const { data: settled, error: settleError } = await admin.client.rpc("settle_ai_title_budget", {
              p_job_id: job.id,
              p_prompt_tokens: generated.promptTokens,
              p_completion_tokens: generated.completionTokens,
              p_provider_request_id: generated.requestId,
            });
            if (settleError || settled !== true) throw new Error("title_budget_settle_failed");
            const { error: titleError } = await admin.client.from("items").update({
              title: generated.title, title_source: "ai",
            }).eq("id", job.item_id).eq("owner_id", job.owner_id)
              .eq("title_source", enrichedItem?.title_source ?? "source");
            if (titleError) console.error("ai_title_update_failed", { code: titleError.code });
          } catch (failure) {
            console.error("ai_title_generation_failed", { job_id: job.id, error: failure instanceof Error ? failure.message : "unknown_error" });
            await admin.client.rpc("release_ai_title_budget", { p_job_id: job.id });
            // Source metadata remains a usable title if AI fails.
          }
        } else if (reserveError) {
          console.error("ai_title_budget_reserve_failed", { code: reserveError.code });
        }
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
