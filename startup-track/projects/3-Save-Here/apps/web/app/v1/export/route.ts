import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase-admin";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const token = request.headers.get("authorization")?.match(/^Bearer\\s+(.+)$/i)?.[1];
  if (!token) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "Server configuration unavailable" }, { status: 503 });
  const { data: authData, error: authError } = await admin.client.auth.getUser(token);
  if (authError || !authData.user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  const { data: items, error: itemsError } = await admin.client.from("items")
    .select("id,title,user_note,original_url,canonical_url,source_domain,content_type,intent,capture_quality,status,processing_status,saved_at,topics,ai_metadata,created_at,updated_at")
    .eq("owner_id", authData.user.id).order("saved_at", { ascending: false });
  if (itemsError) return NextResponse.json({ error: "Export temporarily unavailable" }, { status: 503 });
  const itemIds = (items ?? []).map((item) => item.id);
  const { data: assets, error: assetsError } = itemIds.length
    ? await admin.client.from("assets").select("id,item_id,role,mime_type,byte_size,storage_bucket,storage_path,sha256,retention_class,purge_after,created_at").eq("owner_id", authData.user.id).in("item_id", itemIds)
    : { data: [], error: null };
  if (assetsError) return NextResponse.json({ error: "Export temporarily unavailable" }, { status: 503 });

  return NextResponse.json({
    format: "save-here-export",
    version: 1,
    generated_at: new Date().toISOString(),
    owner_id: authData.user.id,
    items: items ?? [],
    assets: assets ?? [],
  }, { headers: { "Cache-Control": "no-store" } });
}
