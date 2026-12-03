"use client";

import { useState, type FormEvent } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase-browser";
import { saveLink } from "@/lib/save-link";

export function SaveLinkForm({ onSaved }: { onSaved: () => Promise<void> }) {
  const [url, setUrl] = useState("");
  const [context, setContext] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const client = createSupabaseBrowserClient();
      const result = client ? await client.auth.getSession() : null;
      const status = await saveLink(url, context, result?.data.session?.access_token);
      setMessage(status);
      setUrl("");
      setContext("");
      await onSaved();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The link was not saved. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return <form className="paste-capture" onSubmit={(event) => void submit(event)}>
    <label>Paste a link<input name="url" type="url" placeholder="https://…" value={url} onChange={(event) => setUrl(event.target.value)} maxLength={8192} required disabled={busy} /></label>
    <label>Context (optional)<input name="context" value={context} onChange={(event) => setContext(event.target.value)} maxLength={2000} placeholder="Why you want to keep it" disabled={busy} /></label>
    <button className="capture-button" type="submit" disabled={busy}>{busy ? "Saving…" : "Save link"}</button>
    {message && <p role="status">{message}</p>}
  </form>;
}
