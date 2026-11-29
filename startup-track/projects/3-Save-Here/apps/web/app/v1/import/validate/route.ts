import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase-admin";

export const runtime = "nodejs";

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export async function POST(request: Request) {
  const token = request.headers.get("authorization")?.match(/^Bearer\\s+(.+)$/i)?.[1];
  if (!token) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "Server configuration unavailable" }, { status: 503 });
  const { data: authData, error: authError } = await admin.client.auth.getUser(token);
  if (authError || !authData.user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  const manifest = await request.json().catch(() => null) as Record<string, unknown> | null;
  const items = Array.isArray(manifest?.items) ? manifest.items.filter(isRecord) : [];
  const assets = Array.isArray(manifest?.assets) ? manifest.assets.filter(isRecord) : [];
  const itemIds = items.map((item) => typeof item.id === "string" ? item.id : "").filter(Boolean);
  const uniqueItemIds = new Set(itemIds);
  const duplicateItemIds = itemIds.filter((id, index) => itemIds.indexOf(id) !== index);
  const invalidItems = items.filter((item) => typeof item.id !== "string" || typeof item.saved_at !== "string");
  const orphanAssets = assets.filter((asset) => typeof asset.item_id !== "string" || !uniqueItemIds.has(asset.item_id));
  const shapeValid = manifest?.format === "save-here-export" && manifest?.version === 1 && items.length === itemIds.length && assets.length === assets.filter((asset) => typeof asset.id === "string").length;

  const { data: existing } = uniqueItemIds.size
    ? await admin.client.from("items").select("id").eq("owner_id", authData.user.id).in("id", [...uniqueItemIds])
    : { data: [] };
  const existingIds = (existing ?? []).map((row) => row.id);

  return NextResponse.json({
    valid: Boolean(shapeValid && duplicateItemIds.length === 0 && invalidItems.length === 0 && orphanAssets.length === 0),
    restorable: Boolean(shapeValid && duplicateItemIds.length === 0 && invalidItems.length === 0 && orphanAssets.length === 0),
    summary: {
      items: items.length,
      assets: assets.length,
      duplicate_item_ids: [...new Set(duplicateItemIds)],
      invalid_items: invalidItems.length,
      orphan_assets: orphanAssets.length,
      existing_item_ids: existingIds,
    },
  });
}
