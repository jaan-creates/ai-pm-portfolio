export function oauthCallbackMessage(search: string, hash: string) {
  for (const value of [search.replace(/^\?/, ""), hash.replace(/^#/, "")]) {
    const params = new URLSearchParams(value);
    if (!params.has("error") && !params.has("error_code")) continue;
    if (params.get("error") === "access_denied" && !params.get("error_description")?.toLowerCase().includes("invit")) {
      return "Google sign-in was not completed. Try again and choose your invited Google account.";
    }
    return "This account could not sign in. Save Here is invite-only. Choose an invited Google account; if you were invited, ask the owner to check your access.";
  }
  return null;
}
