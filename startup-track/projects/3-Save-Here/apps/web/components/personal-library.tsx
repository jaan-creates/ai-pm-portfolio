"use client";

/* Preview URLs come from saved sources and cannot be safely allowlisted as Next image domains. */
/* eslint-disable @next/next/no-img-element */

import { useCallback, useEffect, useMemo, useState } from "react";
import { Download, ExternalLink, Globe2, Instagram, LogOut, Search, Settings2, Sparkles, Twitter, X, Youtube } from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase-browser";

import { SaveLinkForm } from "@/components/save-link-form";

import { DetailTitleEditor } from "@/components/detail-title-editor";
import { DetailDialog } from "@/components/detail-dialog";
import { ExpandableDescription } from "@/components/expandable-description";
import { MasonryGrid } from "@/components/masonry-grid";
import { compactTitle } from "@/lib/item-text";
import { deriveItemTags } from "@/lib/item-tags";
import type { EnrichmentResult } from "@/lib/enrichment-result";
import { categoryOptions, libraryGroup, matchesLibraryGroup, semanticTags, type LibraryGroup } from "@/lib/library-grouping";

type AiMetadata = {
  preview_image_url?: string;
  preview_description?: string;
  suggested_tags?: string[];
  thumbnail_url?: string;
  image_url?: string;
  [key: string]: unknown;
};

type EvidenceAsset = {
  id: string;
  role: string;
  mime_type: string;
  byte_size: number;
  signed_url: string | null;
  created_at: string;
};

type Item = {
  id: string;
  title: string | null;
  title_source: string;
  thumbnail_url: string | null;
  user_note: string | null;
  original_url: string | null;
  canonical_url: string | null;
  source_domain: string | null;
  content_type: string;
  intent: string;
  capture_quality: string;
  status: string;
  processing_status: string;
  saved_at: string;
  topics: string[] | null;
  ai_metadata: AiMetadata | null;
};

function displayLabel(value: string | null | undefined) {
  return value ? value.replaceAll("_", " ") : "Saved link";
}

function decodeHtmlEntities(value: string) {
  let decoded = value;
  for (let pass = 0; pass < 3; pass += 1) {
    const previous = decoded;
    decoded = decoded
      .replace(/&amp;/gi, "&")
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&#x27;|&apos;/gi, "'")
      .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => {
        const codePoint = Number.parseInt(hex, 16);
        return Number.isInteger(codePoint) && codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : _;
      })
      .replace(/&#(\d+);/g, (_, decimal: string) => {
        const codePoint = Number.parseInt(decimal, 10);
        return Number.isInteger(codePoint) && codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : _;
      })
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .replace(/&nbsp;/gi, " ");
    if (decoded === previous) break;
  }
  return decoded;
}

function cleanText(value: string | null | undefined) {
  return decodeHtmlEntities(String(value ?? ""))
    .replaceAll("\\n", " ")
    .replaceAll("\n", " ")
    .replace(/\s+/g, " ")
    .trim();
}

function stripSocialPrefix(value: string) {
  return cleanText(value)
    .replace(/^charcha(?:\s+media)?\s+on\s+instagram\s*:?\s*/i, "")
    .replace(/^[\w.@-]+\s+on\s+[A-Z][a-z]+\s+\d{1,2},\s+\d{4}\s*:\s*/i, "")
    .replace(/^here[$#]x?27;s\s*/i, "")
    .trim();
}

function sourceKind(domain: string | null | undefined, source: string | null | undefined) {
  const value = (domain || source || "").toLowerCase();
  if (value.includes("youtube") || value.includes("youtu.be")) return "youtube";
  if (value.includes("instagram")) return "instagram";
  if (value.includes("twitter") || value.includes("x.com")) return "x";
  return "web";
}

function formatLabel(item: Item) {
  const kind = sourceKind(item.source_domain, item.original_url ?? item.canonical_url);
  if (kind === "youtube") return "Video";
  if (kind === "instagram") return item.content_type.toLowerCase().includes("reel") ? "Reel" : "Post";
  if (kind === "x") return "Post";
  return displayLabel(item.content_type);
}

function cardTitle(item: Item, source: string, kind: string, description: string) {
  if (item.title_source === "user" && cleanText(item.title)) return compactTitle(cleanText(item.title), false);
  const metadata = item.ai_metadata ?? {};
  const candidates = [item.title, metadata.title, metadata.og_title, metadata.page_title, description.split(/[.!?]/)[0]];
  const generic = new Set(["youtube", "instagram", "x", "twitter", "mystery", "saved item", "saved link", "article", "video", "reel"]);
  const meaningful = candidates.map((value) => stripSocialPrefix(typeof value === "string" ? value : "")).find((value) => value && !generic.has(value.toLowerCase()));
  if (meaningful) return compactTitle(meaningful);
  if (kind === "youtube") return "Saved YouTube video";
  if (kind === "instagram") return "Saved Instagram post";
  if (kind === "x") return "Saved X post";
  if (item.content_type.toLowerCase().includes("article")) return "Saved article";
  return "Saved item";
}

function usefulSummary(value: string) {
  const summary = stripSocialPrefix(value);
  if (!summary) return "";
  const noisy = [
    /\b(?:likes?|comments?|followers?|views?|shares?)\b/i,
    /\b(?:posted|published)\s+on\b/i,
    /comment project below|will send you the full list/i,
    /\b\d[\d,.]*\s*(?:likes?|comments?|views?)\b/i,
  ];
  if (noisy.some((pattern) => pattern.test(summary))) return "";
  return summary;
}

function matchExplanation(item: Item, query: string) {
  const value = cleanText(query).toLowerCase();
  if (!value) return "";
  const note = cleanText(item.user_note).toLowerCase();
  const title = cleanText(item.title).toLowerCase();
  const description = cleanText(typeof item.ai_metadata?.preview_description === "string" ? item.ai_metadata.preview_description : "").toLowerCase();
  if (note.includes(value)) return "Matched in your note";
  if (title.includes(value)) return "Matched in the title";
  if (description.includes(value)) return "Matched in extracted context";
  if (item.source_domain?.toLowerCase().includes(value)) return "Matched in the source";
  return "Searched title, note, source, and extracted context";
}
function matchesIntent(item: Item, filter: LibraryGroup) {
  return matchesLibraryGroup(item, filter);
}

function sourceLabel(domain: string | null | undefined, source: string | null | undefined) {
  const value = domain || (source ? (() => { try { return new URL(source).hostname; } catch { return ""; } })() : "");
  return value.replace(/^www\./i, "").split(".")[0]?.replace(/[-_]+/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase()) || "Saved link";
}

function initials(email: string) {
  return email.split("@")[0].slice(0, 2).toUpperCase() || "ME";
}

function derivedTags(item: Item) { return deriveItemTags(item); }

function usefulFact(item: Item) {
  const metadata = item.ai_metadata ?? {};
  const candidates = [
    typeof metadata.duration_text === "string" ? metadata.duration_text : null,
    typeof metadata.duration === "string" ? metadata.duration : null,
    typeof metadata.read_time === "string" ? metadata.read_time : null,
    typeof metadata.read_time_minutes === "number" ? `${metadata.read_time_minutes} min read` : null,
    typeof metadata.price === "string" ? metadata.price : null,
    typeof metadata.hours === "string" ? metadata.hours : null,
  ];
  return candidates.find((value) => value?.trim())?.trim() ?? "";
}

function previewCandidatesFrom(item: Item) {
  const metadata = item.ai_metadata;
  const candidates: string[] = [];
  for (const candidate of [item.thumbnail_url, metadata?.preview_image_url, metadata?.thumbnail_url, metadata?.image_url, metadata?.og_image_url, metadata?.open_graph_image_url, metadata?.preview_url, metadata?.thumbnail, metadata?.image]) {
    if (typeof candidate === "string" && /^https?:\/\//i.test(candidate) && !candidates.includes(candidate)) candidates.push(candidate);
  }
  const source = item.original_url ?? item.canonical_url;
  if (source) {
    try {
      const url = new URL(source);
      const isYouTube = url.hostname === "youtube.com" || url.hostname.endsWith(".youtube.com") || url.hostname === "youtu.be";
      const videoId = url.hostname === "youtu.be" ? url.pathname.slice(1) : url.searchParams.get("v") ?? url.pathname.match(/\/(?:shorts|embed)\/([^/?]+)/)?.[1];
      if (isYouTube && videoId) {
        for (const candidate of [
          `https://img.youtube.com/vi/${videoId}/maxresdefault.jpg`,
          `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`,
          `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        ]) if (!candidates.includes(candidate)) candidates.push(candidate);
      }
    } catch {
      // A malformed source remains a link-only save.
    }
  }
  return candidates;
}

function PreviewVisual({ candidates, itemTitle }: { candidates: string[]; itemTitle: string }) {
  const [index, setIndex] = useState(0);
  const candidate = candidates[index];
  if (!candidate) {
    return <div className="media-card-visual visual-fallback"><Sparkles size={26} /><span>Preview unavailable</span><small>{itemTitle || "Original source preserved"}</small></div>;
  }
  return <div className="media-card-visual has-preview"><img src={candidate} alt={itemTitle || "Saved item preview"} onError={() => setIndex((current) => current + 1)} /></div>;
}
export function PersonalLibrary() {
  const supabase = createSupabaseBrowserClient();
  const [items, setItems] = useState<Item[]>([]);
  const [profileEmail, setProfileEmail] = useState("");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(true);
  const [profileOpen, setProfileOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [viewFilter, setViewFilter] = useState<"all" | "watch" | "read" | "recipes" | "buy" | "places" | "ideas">("all");
  const [selectedItem, setSelectedItem] = useState<Item | null>(null);
  const [uploading, setUploading] = useState(false);
  const [rerunningItemId, setRerunningItemId] = useState<string | null>(null);
  const [savingTitle, setSavingTitle] = useState(false);
  const [savingCategoryId, setSavingCategoryId] = useState<string | null>(null);
  const [categoryMessage, setCategoryMessage] = useState<string | null>(null);
  const [titleEditMessage, setTitleEditMessage] = useState<string | null>(null);
  const [expandedItems, setExpandedItems] = useState<Set<string>>(new Set());
  const [uploadMessage, setUploadMessage] = useState<string | null>(null);
  const [sourceMessage, setSourceMessage] = useState<string | null>(null);
  const [retryResults, setRetryResults] = useState<Record<string, EnrichmentResult>>({});
  const [evidenceAssetsState, setEvidenceAssetsState] = useState<{ itemId: string; assets: EvidenceAsset[] } | null>(null);
  const evidenceAssets = selectedItem && evidenceAssetsState?.itemId === selectedItem.id ? evidenceAssetsState.assets : [];
  const [evidenceBusy, setEvidenceBusy] = useState(false);
  const [serverMatches, setServerMatches] = useState<{ query: string; ids: Set<string> } | null>(null);
  const normalizedQuery = query.trim().toLowerCase();
  const serverMatchIds = normalizedQuery.length >= 2 && serverMatches?.query === normalizedQuery ? serverMatches.ids : null;
  const [clockNow, setClockNow] = useState<number | null>(null);

  useEffect(() => {
    const initialTick = window.setTimeout(() => setClockNow(Date.now()), 0);
    const interval = window.setInterval(() => setClockNow(Date.now()), 60_000);
    return () => {
      window.clearTimeout(initialTick);
      window.clearInterval(interval);
    };
  }, []);

  const loadItems = useCallback(async (showLoading = true) => {
    if (!supabase) return;
    if (showLoading) setBusy(true);
    setError(null);
    const [{ data, error: loadError }, { data: userData }] = await Promise.all([
      supabase.from("items").select("id,title,title_source,thumbnail_url,user_note,original_url,canonical_url,source_domain,content_type,intent,capture_quality,processing_status,status,saved_at,topics,ai_metadata").is("deleted_at", null).order("saved_at", { ascending: false }).order("id", { ascending: false }),
      supabase.auth.getUser(),
    ]);
    setProfileEmail(userData.user?.email ?? "");
    if (loadError) setError("Your library could not be loaded yet.");
    else {
      const loaded = (data ?? []) as Item[];
      setItems(loaded);
      setSelectedItem((current) => current ? loaded.find((entry) => entry.id === current.id) ?? null : null);
    }
    setBusy(false);
  }, [supabase]);

  // The initial fetch synchronizes this client with Supabase after hydration.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void loadItems(); }, [loadItems]);

  useEffect(() => {
    if (!selectedItem || !supabase) return;
    let cancelled = false;
    const busyTimer = window.setTimeout(() => {
      if (!cancelled) setEvidenceBusy(true);
    }, 0);
    void (async () => {
      try {
        const { data: sessionData } = await supabase.auth.getSession();
        const accessToken = sessionData.session?.access_token;
        if (!accessToken) return;
        const response = await fetch(`/v1/items/${selectedItem.id}/assets`, { headers: { Authorization: `Bearer ${accessToken}` } });
        if (!response.ok) return;
        const payload = await response.json() as { assets?: EvidenceAsset[] };
        if (!cancelled) setEvidenceAssetsState({ itemId: selectedItem.id, assets: payload.assets ?? [] });
      } finally {
        window.clearTimeout(busyTimer);
        if (!cancelled) setEvidenceBusy(false);
      }
    })();
    return () => {
      cancelled = true;
      window.clearTimeout(busyTimer);
    };
  }, [selectedItem, supabase]);

  const weeklyReview = useMemo(() => {
    if (clockNow === null) return [];
    const cutoff = clockNow - 7 * 24 * 60 * 60 * 1000;
    return items
      .filter((item) => item.status === "pending" && new Date(item.saved_at).getTime() < cutoff)
      .sort((a, b) => new Date(a.saved_at).getTime() - new Date(b.saved_at).getTime())
      .slice(0, 4);
  }, [items, clockNow]);

  const outcomeCounts = useMemo(() => ({
    acted: items.filter((item) => item.status === "completed" || item.status === "reference").length,
    awaiting: items.filter((item) => item.status === "pending").length,
  }), [items]);

  useEffect(() => {
    const value = query.trim();
    if (value.length < 2) return;
    let cancelled = false;
    void (async () => {
      try {
        const { data: sessionData } = await supabase?.auth.getSession() ?? { data: { session: null } };
        const accessToken = sessionData.session?.access_token;
        if (!accessToken) return;
        const response = await fetch("/v1/search", { method: "POST", headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" }, body: JSON.stringify({ query: value }) });
        if (!response.ok) return;
        const payload = await response.json() as { results?: Array<{ id: string }> };
        if (!cancelled) setServerMatches({ query: value.toLowerCase(), ids: new Set((payload.results ?? []).map((result) => result.id)) });
      } catch {
        // Local filtering remains the safe fallback when server recall is unavailable.
      }
    })();
    return () => { cancelled = true; };
  }, [query, supabase]);

  const filtered = useMemo(() => {
    const value = query.trim().toLowerCase();
    return items.filter((item) => {
      const matchesStatus = matchesIntent(item, viewFilter);
      const localMatch = [
        item.title,
        item.ai_metadata?.original_title,
        item.ai_metadata?.source_title,
        item.ai_metadata?.title_before_compaction,
        ...deriveItemTags(item),
        item.user_note,
        item.source_domain,
        item.original_url,
        item.content_type,
        item.intent,
        ...semanticTags(item),
        libraryGroup(item),
        ...(item.topics ?? []),
        typeof item.ai_metadata?.preview_description === "string" ? item.ai_metadata.preview_description : "",
        ...(Array.isArray(item.ai_metadata?.suggested_tags) ? item.ai_metadata.suggested_tags : []),
      ].some((field) => String(field ?? "").toLowerCase().includes(value));
      const matchesQuery = !value || (localMatch || Boolean(serverMatchIds?.has(item.id)));
      return matchesStatus && matchesQuery;
    });
  }, [items, query, serverMatchIds, viewFilter]);

  async function downloadExport() {
    if (!supabase) return;
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token;
      if (!accessToken) throw new Error("Your session expired. Please sign in again.");
      const response = await fetch("/v1/export", { headers: { Authorization: `Bearer ${accessToken}` } });
      if (!response.ok) throw new Error("Export is temporarily unavailable");
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `save-here-export-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (exportError) {
      setError(exportError instanceof Error ? exportError.message : "Export is temporarily unavailable");
    }
  }

  async function signOut() {
    if (supabase) await supabase.auth.signOut();
  }

  async function reprocessItem(itemId: string) {
    if (!supabase || rerunningItemId) return;
    setRerunningItemId(itemId);
    setError(null);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token;
      if (!accessToken) throw new Error("Your session expired. Please sign in again.");
      const response = await fetch(`/v1/items/${itemId}/reprocess`, { method: "POST", headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(15_000) });
      const payload = await response.json() as EnrichmentResult & { error?: string };
      if (!payload.result) throw new Error(payload.error || "Could not retry enrichment.");
      setRetryResults((current) => ({ ...current, [itemId]: payload }));
      await loadItems(false);
    } catch (failure) {
      const message = failure instanceof Error && failure.name !== "TimeoutError" ? failure.message : "The source took too long. Your save is safe; try again.";
      setRetryResults((current) => ({ ...current, [itemId]: { result: "temporary_failure", message } }));
    } finally { setRerunningItemId(null); }
  }

    async function saveTitle(item: Item, title: string): Promise<boolean> {
    if (!supabase) return false;
    setSavingTitle(true);
    setTitleEditMessage(null);
    try {
      const { data } = await supabase.auth.getSession();
      const accessToken = data.session?.access_token;
      if (!accessToken) throw new Error("Your session expired. Please sign in again.");
      const response = await fetch(`/v1/items/${item.id}`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({ title }),
      });
      const payload = await response.json().catch(() => null) as { item?: Item; error?: string } | null;
      if (!response.ok || !payload?.item) throw new Error(payload?.error ?? "Could not update the title");
      setItems((current) => current.map((entry) => entry.id === item.id ? { ...entry, ...payload.item } : entry));
      setSelectedItem((current) => current?.id === item.id ? { ...current, ...payload.item } : current);
      setTitleEditMessage("Title saved.");
      return true;
    } catch (titleError) {
      setTitleEditMessage(titleError instanceof Error ? titleError.message : "Could not update the title");
      return false;
    } finally {
      setSavingTitle(false);
    }
  }

  async function saveCategory(item: Item, intent: string) {
    if (!supabase) return;
    setSavingCategoryId(item.id);
    setCategoryMessage(null);
    try {
      const { data } = await supabase.auth.getSession();
      if (!data.session) throw new Error("Your session expired. Sign in again.");
      const response = await fetch(`/v1/items/${item.id}`, {
        method: "PATCH", headers: { Authorization: `Bearer ${data.session.access_token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ intent }),
      });
      const payload = await response.json() as { item?: Item; error?: string };
      if (!response.ok || !payload.item) throw new Error(payload.error || "Could not save category.");
      setItems((current) => current.map((entry) => entry.id === item.id ? { ...entry, ...payload.item } : entry));
      setSelectedItem((current) => current?.id === item.id ? { ...current, ...payload.item } : current);
      setCategoryMessage("Category saved.");
    } catch (failure) {
      setCategoryMessage(failure instanceof Error ? failure.message : "Could not save category.");
    } finally { setSavingCategoryId(null); }
  }

  async function copySource(url: string) {
    await navigator.clipboard.writeText(url);
    setSourceMessage("Copied");
    window.setTimeout(() => setSourceMessage(null), 1600);
  }

  async function shareSource(url: string, title: string) {
    if (navigator.share) {
      await navigator.share({ title, url });
      return;
    }
    await copySource(url);
  }

  async function uploadEvidence(item: Item, file: File) {
    if (!supabase) return;
    setUploading(true);
    setUploadMessage(null);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token;
      if (!accessToken) throw new Error("Your session expired. Please sign in again.");
      const role = file.type.startsWith("video/") ? "video" : file.type === "application/pdf" ? "pdf" : "screenshot";
      const initResponse = await fetch("/v1/captures/init-upload", {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({ item_id: item.id, role, mime_type: file.type, byte_size: file.size }),
      });
      const init = await initResponse.json();
      if (!initResponse.ok) throw new Error(init.error ?? "Could not prepare upload");
      const upload = await supabase.storage.from(init.bucket).uploadToSignedUrl(init.path, init.token, file);
      if (upload.error) throw new Error("The evidence file could not be uploaded");
      const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
      const sha256 = Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
      const completeResponse = await fetch(`/v1/items/${item.id}/assets`, {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({ asset_id: init.asset_id, role, mime_type: file.type, byte_size: file.size, storage_path: init.path, sha256 }),
      });
      if (!completeResponse.ok) {
        const complete = await completeResponse.json().catch(() => null);
        throw new Error(complete?.error ?? "Could not record evidence");
      }
      setUploadMessage("Evidence saved privately.");
      await loadItems();
    } catch (uploadError) {
      setUploadMessage(uploadError instanceof Error ? uploadError.message : "Evidence upload failed");
    } finally {
      setUploading(false);
    }
  }


  return (
    <main className="personal-library">
      <header className="personal-header">
        <div>
          <div className="auth-brand"><span className="auth-brand-mark"><Sparkles size={17} /></span><span>Save Here</span></div>
          <p className="library-count">{items.length} saved {items.length === 1 ? "item" : "items"}</p>
        </div>
        <div className="personal-header-actions">
          <button className="profile-avatar" onClick={() => setProfileOpen((open) => !open)} aria-label="Open your profile" aria-expanded={profileOpen}>{initials(profileEmail)}</button>
          <button className="signout-button" onClick={signOut}><LogOut size={16} /> Sign out</button>
        </div>
      </header>

      {profileOpen && (
        <>
          <button className="profile-backdrop" aria-label="Close profile" onClick={() => setProfileOpen(false)} />
          <aside className="profile-panel" aria-label="Your profile">
            <div className="profile-panel-heading"><div><p className="kicker">Account</p><h2>Your profile</h2></div><button className="icon-button" onClick={() => setProfileOpen(false)} aria-label="Close profile"><X size={17} /></button></div>
            <div className="profile-identity"><span className="profile-avatar profile-avatar-large">{initials(profileEmail)}</span><div><strong>{profileEmail || "Account"}</strong></div></div>
            <div className="profile-row"><Settings2 size={16} /><span>Settings</span><em>Coming soon</em></div>
            <button className="profile-row profile-row-button" type="button" onClick={() => void downloadExport()}><Download size={16} /><span>Export library</span><em>JSON backup</em></button>
            <button className="profile-signout" onClick={signOut}><LogOut size={16} /> Sign out securely</button>
          </aside>
        </>
      )}

      <SaveLinkForm onSaved={async () => { setQuery(""); setViewFilter("all"); await loadItems(); }} />

      <div className="personal-toolbar">
        <label className="search-box"><Search size={18} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search by what you remember…" aria-label="Search your saved items" /></label>
      </div>
      <div className="view-filters" aria-label="Library views">
        {(["all", "watch", "read", "recipes", "buy", "places", "ideas"] as const).map((filter) => <button key={filter} className={viewFilter === filter ? "view-filter active" : "view-filter"} onClick={() => setViewFilter(filter)}>{filter === "all" ? "Everything" : filter === "watch" ? "To watch" : filter === "read" ? "To read" : filter === "recipes" ? "Recipes" : filter === "buy" ? "To buy" : filter === "places" ? "Places" : "Ideas"}</button>)}
      </div>

      {error && <p className="auth-message" role="alert">{error}</p>}
      {categoryMessage && <p className="auth-message" role="status">{categoryMessage}</p>}
      {busy && <div className="library-loading">Loading your saves…</div>}
      {!busy && !error && filtered.length === 0 && <div className="library-empty"><Sparkles size={24} /><h2>{items.length ? "Nothing matches that memory yet." : "Your first save is waiting."}</h2><p>Paste a link above to save it to this Google account.</p></div>}

      {!busy && items.length > 0 && (
        <section className="weekly-review" aria-label="Weekly review">
          <div className="weekly-review-heading">
            <div><p className="kicker">Weekly review</p><h2>Bring a few saves back to life</h2></div>
            <span className="weekly-review-count">{weeklyReview.length} waiting</span>
          </div>
          <div className="review-metrics"><span>{items.length} saved</span><span>{outcomeCounts.acted} acted on</span><span>{outcomeCounts.awaiting} awaiting</span></div>
          {weeklyReview.length > 0 ? (
            <div className="review-strip">
              {weeklyReview.map((item) => {
                const kind = sourceKind(item.source_domain, item.original_url ?? item.canonical_url);
                const description = usefulSummary(cleanText(typeof item.ai_metadata?.preview_description === "string" ? item.ai_metadata.preview_description : ""));
                const title = cardTitle(item, sourceLabel(item.source_domain, item.original_url ?? item.canonical_url), kind, description);
                return <button className="review-item" type="button" key={item.id} onClick={() => setSelectedItem(item)}><span>{title}</span><small>{sourceLabel(item.source_domain, item.original_url ?? item.canonical_url)} · saved {new Date(item.saved_at).toLocaleDateString()}</small></button>;
              })}
            </div>
          ) : <p className="weekly-review-empty">Nothing has been waiting for more than a week. New saves will appear here when they need a second look.</p>}
        </section>
      )}

      <MasonryGrid>
        {filtered.map((item) => {
          const url = item.original_url ?? item.canonical_url;
          const previewCandidates = previewCandidatesFrom(item);
          const source = sourceLabel(item.source_domain, item.original_url ?? item.canonical_url);
          const kind = sourceKind(item.source_domain, item.original_url ?? item.canonical_url);
          const format = formatLabel(item);
          const previewDescription = cleanText(typeof item.ai_metadata?.preview_description === "string" ? item.ai_metadata.preview_description : "");
          const description = usefulSummary(previewDescription);
          const title = cardTitle(item, source, kind, description);
          const addedTag = cleanText(item.user_note);
          const topics = derivedTags(item);
          const isExpanded = expandedItems.has(item.id);
          const visibleDescription = isExpanded || description.length <= 180 ? description : `${description.slice(0, 180).trimEnd()}…`;
          const fact = usefulFact(item);
          const processingState = cleanText(item.processing_status).toLowerCase();
          const enrichmentPending = processingState === "pending" || processingState === "processing";
          const enrichmentFailed = processingState === "failed" || processingState === "error";
          const last = retryResults[item.id] || item.ai_metadata?.last_enrichment as EnrichmentResult | undefined;
          const retrying = rerunningItemId === item.id;
          const restricted = last?.result === "unavailable";
          return (
            <article className="media-card" key={item.id} role={url ? "link" : undefined} tabIndex={url ? 0 : undefined} onClick={() => setSelectedItem(item)} onKeyDown={(event) => { if (event.target !== event.currentTarget) return; if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setSelectedItem(item); } }}>
              <PreviewVisual key={`card-${item.id}-${previewCandidates.join("|")}`} candidates={previewCandidates} itemTitle={title} />
              <div className="media-card-copy">
                <h3 className="card-title">{title}</h3>
                <div className="card-source">{kind === "youtube" ? <Youtube size={14} aria-label="YouTube" /> : kind === "instagram" ? <Instagram size={14} aria-label="Instagram" /> : kind === "x" ? <Twitter size={14} aria-label="X" /> : <Globe2 size={14} aria-label="Web" />}<span>{source} · {format}{item.intent !== "unknown" ? " · " + displayLabel(item.intent) : ""}</span></div>
                <label className="card-category" onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
                  <span>Keep for</span><select aria-label={`Category for ${title}`} value={item.intent || "unknown"} disabled={savingCategoryId === item.id} onChange={(event) => void saveCategory(item, event.target.value)}>
                    {categoryOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </label>
                {(enrichmentPending || enrichmentFailed || last || retrying) && <div className="enrichment-status" role="status" onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
                  <span>{retrying ? "Retrying…" : last?.message || (enrichmentPending ? "Finding details…" : "Details unavailable")}</span>
                  {!restricted && (enrichmentFailed || last?.result === "temporary_failure") && <button type="button" onClick={() => void reprocessItem(item.id)} disabled={Boolean(rerunningItemId)}>{retrying ? "Retrying…" : "Retry"}</button>}
                  {restricted && <><a href={url || undefined} target="_blank" rel="noreferrer">Open original</a><button type="button" onClick={() => setSelectedItem(item)}>Add evidence</button></>}
                </div>}
                {fact && <p className="metadata-fact">{fact}</p>}
                {description && <p className="metadata-summary">{visibleDescription} {description.length > 180 && <button className="show-more-button" type="button" onClick={(event) => { event.stopPropagation(); setExpandedItems((current) => { const next = new Set(current); if (next.has(item.id)) next.delete(item.id); else next.add(item.id); return next; }); }}>{isExpanded ? "Show less" : "Show more"}</button>}</p>}
                {query.trim() && <p className="match-explanation">{matchExplanation(item, query)}</p>}
                {addedTag && <span className="suggested-tag added-tag" title="Your note">{addedTag}</span>}
                {topics.length > 0 && <div className="suggested-tags" aria-label="Suggested tags">{topics.map((topic) => <span className="suggested-tag derived-tag" key={topic}>{cleanText(topic)}</span>)}</div>}
              </div>
            </article>
          );
        })}
      </MasonryGrid>

      {selectedItem && (
        <DetailDialog onClose={() => { setSelectedItem(null); setTitleEditMessage(null); }}>
            <button className="icon-button detail-close" onClick={() => setSelectedItem(null)} aria-label="Close details"><X size={17} /></button>
            <p className="kicker">Saved detail</p>
            {(() => {
              const detailTitle = stripSocialPrefix(selectedItem.title || "") || (typeof selectedItem.ai_metadata?.preview_description === "string" ? stripSocialPrefix(selectedItem.ai_metadata.preview_description.split(/[.!?]/)[0]) : "") || selectedItem.source_domain || "Saved item";
              const detailUrl = selectedItem.original_url ?? selectedItem.canonical_url;
              const detailCandidates = previewCandidatesFrom(selectedItem);
              return <>
                <PreviewVisual key={`detail-${selectedItem.id}-${detailCandidates.join("|")}`} candidates={detailCandidates} itemTitle={detailTitle} />
                <h2>{detailTitle}</h2>
                <div className="detail-section"><DetailTitleEditor key={selectedItem.id} title={selectedItem.title ?? detailTitle} disabled={savingTitle} onSave={(value) => saveTitle(selectedItem, value)} />{titleEditMessage && <p role="status">{titleEditMessage}</p>}</div>
                {typeof selectedItem.ai_metadata?.original_title === "string" && <div className="detail-section"><span className="detail-label">Original saved title</span><p>{selectedItem.ai_metadata.original_title}</p></div>}
                {typeof selectedItem.ai_metadata?.title_before_compaction === "string" && selectedItem.ai_metadata.title_before_compaction !== selectedItem.ai_metadata.original_title && <div className="detail-section"><span className="detail-label">Title before shortening</span><p>{selectedItem.ai_metadata.title_before_compaction}</p></div>}
                {typeof selectedItem.ai_metadata?.source_title === "string" && selectedItem.ai_metadata.source_title !== selectedItem.title && <div className="detail-section"><span className="detail-label">Source title</span><p>{selectedItem.ai_metadata.source_title}</p></div>}
                <p className="detail-source">{selectedItem.source_domain || displayLabel(selectedItem.content_type)} · {selectedItem.status === "pending" ? "Saved" : displayLabel(selectedItem.status)}</p>
                {detailUrl && <div className="detail-source-actions">
                  <button type="button" onClick={() => void copySource(detailUrl)}>Copy link</button>
                  <button type="button" onClick={() => void shareSource(detailUrl, detailTitle)}>Share</button>
                  {sourceMessage && <span role="status">{sourceMessage}</span>}
                </div>}
              </>;
            })()}
            {evidenceBusy && <p className="detail-section evidence-message">Loading private evidence…</p>}
            {evidenceAssets.length > 0 && <div className="detail-section evidence-gallery"><span className="detail-label">Saved evidence</span><div className="evidence-grid">{evidenceAssets.map((asset) => asset.signed_url ? (asset.mime_type.startsWith("image/") ? <img key={asset.id} src={asset.signed_url} alt="Saved evidence" /> : asset.mime_type.startsWith("video/") ? <video key={asset.id} src={asset.signed_url} controls preload="metadata" /> : <a key={asset.id} href={asset.signed_url} target="_blank" rel="noreferrer">Open {asset.role}</a>) : null)}</div></div>}
            {selectedItem.user_note && <div className="detail-section"><span className="card-context-label">Your note</span><p>{selectedItem.user_note}</p></div>}
            <div className="detail-section evidence-upload">
              <span className="detail-label">Add evidence</span>
              <p>Attach a screenshot, image, PDF, or recording when the original source is private or incomplete.</p>
              <label className="evidence-picker">
                <span>{uploading ? "Uploading…" : "Choose a file"}</span>
                <input type="file" accept="image/*,application/pdf,video/mp4,video/quicktime,video/webm" disabled={uploading} onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadEvidence(selectedItem, file); event.currentTarget.value = ""; }} />
              </label>
              {uploadMessage && <p className="evidence-message" role="status">{uploadMessage}</p>}
            </div>
            {typeof selectedItem.ai_metadata?.preview_description === "string" && <ExpandableDescription key={selectedItem.id} text={decodeHtmlEntities(selectedItem.ai_metadata.preview_description).replaceAll("\\n", "\n")} source={selectedItem.ai_metadata.description_source} truncated={selectedItem.ai_metadata.description_truncated} />}
            <div className="detail-section"><button className="secondary-button" type="button" disabled={Boolean(rerunningItemId)} onClick={() => void reprocessItem(selectedItem.id)}>{rerunningItemId === selectedItem.id ? "Retrying…" : "Refresh details"}</button>{(retryResults[selectedItem.id] || selectedItem.ai_metadata?.last_enrichment) && <p role="status">{(retryResults[selectedItem.id] || selectedItem.ai_metadata?.last_enrichment as EnrichmentResult).message}</p>}<div className="suggested-tags" aria-label="Suggested tags">{deriveItemTags(selectedItem).map((tag) => <span className="suggested-tag" key={tag}>{tag}</span>)}</div></div>
            {selectedItem.intent !== "unknown" && <div className="detail-section detail-facts"><span>Intent: {displayLabel(selectedItem.intent)}</span></div>}
            {(() => { const detailUrl = selectedItem.original_url ?? selectedItem.canonical_url; return detailUrl ? <a className="detail-open" href={detailUrl} target="_blank" rel="noreferrer">Open original source <ExternalLink size={14} /></a> : null; })()}
        </DetailDialog>
      )}
    </main>
  );
}
