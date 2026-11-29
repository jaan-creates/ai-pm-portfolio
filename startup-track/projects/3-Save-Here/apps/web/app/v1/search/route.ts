import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase-admin";

export const runtime = "nodejs";

type SearchRow = {
  id: string; title: string | null; user_note: string | null; original_url: string | null;
  canonical_url: string | null; source_domain: string | null; content_type: string | null;
  intent: string | null; topics: string[] | null; ai_metadata: Record<string, unknown> | null; saved_at: string;
};

function normalize(value: unknown) {
  return String(value ?? "").replaceAll("\\n", " ").replace(/\\s+/g, " ").trim().toLowerCase();
}

function searchableText(row: SearchRow) {
  const metadata = row.ai_metadata ?? {};
  return {
    title: normalize(row.title),
    note: normalize(row.user_note),
    description: normalize(metadata.preview_description),
    tags: [...(row.topics ?? []), ...(Array.isArray(metadata.suggested_tags) ? metadata.suggested_tags : [])].map(normalize).join(" "),
    source: normalize([row.source_domain, row.original_url, row.canonical_url, row.content_type, row.intent].join(" ")),
  };
}

export async function POST(request: Request) {
  const token = request.headers.get("authorization")?.match(/^Bearer\\s+(.+)$/i)?.[1];
  if (!token) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "Server configuration unavailable" }, { status: 503 });
  const { data: authData, error: authError } = await admin.client.auth.getUser(token);
  if (authError || !authData.user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  const body = await request.json().catch(() => null) as { query?: unknown } | null;
  const query = normalize(body?.query).slice(0, 160);
  if (!query) return NextResponse.json({ results: [] });

  const { data, error } = await admin.client.from("items")
    .select("id,title,user_note,original_url,canonical_url,source_domain,content_type,intent,topics,ai_metadata,saved_at")
    .eq("owner_id", authData.user.id).is("deleted_at", null).order("saved_at", { ascending: false }).limit(1000);
  if (error) return NextResponse.json({ error: "Search temporarily unavailable" }, { status: 503 });

  const terms = query.split(/\\s+/).filter(Boolean).slice(0, 8);
  const results = ((data ?? []) as SearchRow[]).map((row) => {
    const fields = searchableText(row);
    let score = 0; const matchedIn = new Set<string>();
    for (const term of terms) for (const [field, weight] of [["title", 8], ["note", 7], ["description", 5], ["tags", 4], ["source", 2]] as const) {
      if (fields[field].includes(term)) { score += weight; matchedIn.add(field); }
    }
    if (fields.title.includes(query)) score += 12;
    if (fields.note.includes(query)) score += 10;
    if (score === 0) return null;
    return { id: row.id, score, matched_in: [...matchedIn] };
  }).filter(Boolean).sort((a, b) => (b?.score ?? 0) - (a?.score ?? 0)).slice(0, 100);
  return NextResponse.json({ results });
}
