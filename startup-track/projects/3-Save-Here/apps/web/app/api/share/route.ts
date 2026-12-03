import { after, NextResponse } from "next/server";
import { inferContentType, normalizeUrl } from "@save-recall/domain";
import { createAdminClient } from "@/lib/supabase-admin";
import { enrichCapturedItem } from "@/lib/link-enrichment";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return NextResponse.json({ error: "sign_in_required" }, { status: 401 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "service_not_configured" }, { status: 503 });
  const { data: auth, error: authError } = await admin.client.auth.getUser(token);
  if (authError || !auth.user) return NextResponse.json({ error: "session_expired" }, { status: 401 });

  const payload = await request.json().catch(() => null) as { url?: unknown; text?: unknown } | null;
  const sharedUrl = typeof payload?.url === "string" ? payload.url.trim() : "";
  if (!sharedUrl || sharedUrl.length > 8192) return NextResponse.json({ error: "invalid_url" }, { status: 400 });
  let canonicalUrl: string;
  try {
    canonicalUrl = normalizeUrl(sharedUrl);
    if (!/^https:\/\//i.test(canonicalUrl)) throw new Error("https_required");
  } catch {
    return NextResponse.json({ error: "invalid_url" }, { status: 400 });
  }

  const userNote = typeof payload?.text === "string" && payload.text !== sharedUrl ? payload.text.slice(0, 2000) : null;
  const { data, error } = await admin.client.rpc("capture_url_or_text", {
    p_owner_id: auth.user.id, p_capture_id: crypto.randomUUID(), p_device_id: crypto.randomUUID(),
    p_shortcut_version: "pwa-share-v1", p_input_type: "url", p_shared_url: sharedUrl,
    p_canonical_url: canonicalUrl, p_shared_text: null, p_user_note: userNote,
    p_content_type: inferContentType(canonicalUrl),
  });
  if (error || !data?.item_id) {
    console.error("pwa_share_capture_failed", { code: error?.code });
    return NextResponse.json({ error: "capture_failed" }, { status: 503 });
  }
  after(async () => {
    try { await enrichCapturedItem(admin.client, auth.user.id, data.item_id, canonicalUrl); }
    catch (failure) {
      console.error("pwa_share_enrichment_failed", { item_id: data.item_id, error: failure instanceof Error ? failure.message : "unknown_error" });
    }
  });
  return NextResponse.json({ saved: true, result: data.result, item_id: data.item_id }, { status: 201 });
}
