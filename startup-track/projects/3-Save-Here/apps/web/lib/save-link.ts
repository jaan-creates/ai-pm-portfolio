export async function saveLink(url: string, context: string, token: string | undefined, request: typeof fetch = fetch) {
  if (!token) throw new Error("Your sign-in expired. Sign out and sign in with Google again.");
  let response: Response;
  try {
    response = await request("/api/share", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ url: url.trim(), text: context.trim() }),
    });
  } catch {
    throw new Error("Could not connect. Your link is still here; check your connection and try again.");
  }
  const payload = await response.json().catch(() => null) as { saved?: boolean; result?: string } | null;
  if (response.status === 401) throw new Error("Your sign-in expired. Sign out and sign in with Google again.");
  if (response.status === 400) throw new Error("Paste a valid HTTPS link.");
  if (!response.ok || !payload?.saved) throw new Error("The link was not saved. Please try again.");
  return payload.result === "merged" ? "This link is already in your library." : "Saved to your library.";
}
