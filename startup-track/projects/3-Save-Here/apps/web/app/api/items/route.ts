import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { inferContentType, normalizeUrl } from "@save-recall/domain";
import { getAuthenticatedUser } from "@/lib/authenticated-user";

export const runtime = "nodejs";

function split(value: string | null) {
  return value?.split(",").map((part) => part.trim()).filter(Boolean) ?? null;
}

export async function GET(request: Request) {
  const auth = await getAuthenticatedUser(request);
  if (!auth) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const params = new URL(request.url).searchParams;
  const { data, error } = await auth.admin.client.rpc("search_items", {
    p_owner_id: auth.user.id,
    p_query: params.get("q") ?? "",
    p_source: split(params.get("source")),
    p_status: split(params.get("status")),
    p_content_type: split(params.get("type")),
    p_intent: split(params.get("intent")),
    p_capture_quality: split(params.get("quality")),
    p_language: split(params.get("language")),
    p_date_from: params.get("date_from") || null,
    p_date_to: params.get("date_to") || null,
    p_limit: 100,
  });
  if (error) {
    console.error("search_items_failed", { code: error.code });
    return NextResponse.json({ error: "search_failed" }, { status: 503 });
  }
  return NextResponse.json({ items: data ?? [] }, { headers: { "Cache-Control": "private, no-store" } });
}

const captureSchema = z.object({
  url: z.string().url().max(4096),
  note: z.string().trim().max(500).optional(),
  tag: z.string().trim().max(40).optional(),
});

export async function POST(request: Request) {
  const auth = await getAuthenticatedUser(request);
  if (!auth) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const parsed = captureSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_capture" }, { status: 400 });
  const url = new URL(parsed.data.url);
  if (!new Set(["http:", "https:"]).has(url.protocol)) {
    return NextResponse.json({ error: "unsupported_url" }, { status: 400 });
  }
  const canonicalUrl = normalizeUrl(url.toString());
  const { data, error } = await auth.admin.client.rpc("capture_url_or_text", {
    p_owner_id: auth.user.id,
    p_capture_id: randomUUID(),
    p_device_id: randomUUID(),
    p_shortcut_version: "web-1",
    p_input_type: "url",
    p_shared_url: url.toString(),
    p_canonical_url: canonicalUrl,
    p_shared_text: null,
    p_user_note: parsed.data.note || null,
    p_content_type: inferContentType(canonicalUrl),
    p_user_tag: parsed.data.tag || null,
  });
  if (error) {
    console.error("web_capture_failed", { code: error.code });
    return NextResponse.json({ error: "capture_failed" }, { status: 503 });
  }
  return NextResponse.json(data, { status: data.result === "created" ? 201 : 200, headers: { "Cache-Control": "no-store" } });
}

