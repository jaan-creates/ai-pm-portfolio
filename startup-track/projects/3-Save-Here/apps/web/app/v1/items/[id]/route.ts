import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase-admin";
import { normalizeTitle, titleValidation } from "@/lib/item-text";

const ALLOWED_INTENTS = new Set(["read", "watch", "buy", "make", "cook", "learn", "reference", "visit", "try", "unknown"]);
const ALLOWED_STATUSES = new Set(["pending", "completed", "reference"]);

export const runtime = "nodejs";

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "Server configuration unavailable" }, { status: 503 });
  const { data: authData, error: authError } = await admin.client.auth.getUser(token);
  if (authError || !authData.user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  const { id } = await params;
  const body = await request.json().catch(() => null) as { status?: string; title?: unknown; intent?: unknown } | null;
  const status = body?.status;
  const intent = body?.intent;
  const hasIntent = intent !== undefined;
  if (hasIntent && (typeof intent !== "string" || !ALLOWED_INTENTS.has(intent))) return NextResponse.json({ error: "Unsupported category" }, { status: 400 });
  const rawTitle = body && typeof body.title === "string" ? body.title : undefined;
  const hasTitle = rawTitle !== undefined;
  const title = normalizeTitle(rawTitle ?? "");
  if (status === undefined && !hasTitle && !hasIntent) return NextResponse.json({ error: "No supported changes supplied" }, { status: 400 });
  if (status !== undefined && status !== "deleted" && !ALLOWED_STATUSES.has(status)) return NextResponse.json({ error: "Unsupported status" }, { status: 400 });
  if (hasTitle && titleValidation(title)) return NextResponse.json({ error: titleValidation(title) }, { status: 400 });

  const update: Record<string, unknown> = {};
  if (hasIntent) update.intent = intent;
  if (hasTitle) {
    update.title = title;
    update.title_source = "user";
  }
  if (status !== undefined) {
    if (status === "deleted") {
      update.status = "deleted";
      update.deleted_at = new Date().toISOString();
    } else {
      update.status = status;
      update.deleted_at = null;
      update.completed_at = status === "completed" ? new Date().toISOString() : null;
    }
  }

  const { data: item, error } = await admin.client.from("items").update(update)
    .eq("id", id).eq("owner_id", authData.user.id).is("deleted_at", null)
    .select("id,status,title,title_source,intent").maybeSingle();
  if (error) return NextResponse.json({ error: "Could not update the saved item" }, { status: 500 });
  if (!item) return NextResponse.json({ error: "Saved item not found" }, { status: 404 });
  if (status !== undefined) {
    const eventType = status === "completed" ? "completed" : status === "reference" ? "referenced" : status === "deleted" ? "soft_deleted" : "restored";
    await admin.client.from("item_events").insert({ owner_id: authData.user.id, item_id: id, event_type: eventType });
  }
  if (hasIntent) await admin.client.from("item_events").insert({ owner_id: authData.user.id, item_id: id, event_type: "corrected", metadata: { fields: ["intent"] } });
  return NextResponse.json({ item });
}
