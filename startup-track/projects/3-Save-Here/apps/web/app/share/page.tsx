"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { configureSupabaseBrowserClient, createSupabaseBrowserClient } from "@/lib/supabase-browser";

function ShareReceiver() {
  const params = useSearchParams();
  const [message, setMessage] = useState("Checking your Save Here sign-in…");
  const url = params.get("url") || "";
  const text = params.get("text") || "";

  useEffect(() => {
    let active = true;
    if (!url) return;
    async function save() {
      let client = createSupabaseBrowserClient();
      if (!client) {
        const response = await fetch("/api/auth/config", { cache: "no-store" });
        if (response.ok) {
          const config = await response.json() as { url: string; anonKey: string };
          client = configureSupabaseBrowserClient(config.url, config.anonKey);
        }
      }
      const { data } = client ? await client.auth.getSession() : { data: { session: null } };
      if (!active) return;
      if (!data.session) { setMessage("Sign in to Save Here, then share this link again."); return; }
      const response = await fetch("/api/share", {
        method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${data.session.access_token}` },
        body: JSON.stringify({ url, text }),
      });
      if (!active) return;
      if (response.ok) setMessage("Saved to your library. You can close this page.");
      else if (response.status === 401) setMessage("Your sign-in expired. Open Save Here, sign in, then share the link again.");
      else setMessage("Save Here could not save this link. Check your connection and share it again.");
    }
    void save().catch(() => { if (active) setMessage("Save Here could not save this link. Check your connection and share it again."); });
    return () => { active = false; };
  }, [url, text]);

  const status = url ? message : "No link came through. Return to the source app and share it again.";
  return <main className="auth-screen"><section className="auth-card"><div className="auth-brand"><span>Save Here</span></div><h1>Save shared link</h1><p className="auth-lede" role="status">{status}</p><Link className="capture-button" href="/">Open Save Here</Link></section></main>;
}
export default function SharePage() {
  return <Suspense fallback={<main className="auth-screen"><section className="auth-card"><p>Preparing shared link…</p></section></main>}><ShareReceiver /></Suspense>;
}