import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = fileURLToPath(new URL("..", import.meta.url));
const authGate = readFileSync(resolve(root, "apps/web/components/auth-gate.tsx"), "utf8");
const library = readFileSync(resolve(root, "apps/web/components/personal-library.tsx"), "utf8");
const browser = readFileSync(resolve(root, "apps/web/lib/supabase-browser.ts"), "utf8");
const runtimeConfig = readFileSync(resolve(root, "apps/web/app/api/auth/config/route.ts"), "utf8");
const includes = (source, value) => source.includes(value);

const checks = [
  ["Invited users authenticate with Google OAuth", includes(authGate, 'signInWithOAuth') && includes(authGate, 'provider: "google"') && includes(authGate, "invited Google account")],
  ["OAuth returns to the current origin", includes(authGate, "redirectTo: window.location.origin")],
  ["Invite-only screen has no email signup fallback", !includes(authGate, "signInWithOtp") && !includes(authGate, "Use email sign-in")],
  ["Google provider failures point to the pilot administrator", includes(authGate, "provider is not enabled") && includes(authGate, "contact the Save Here administrator")],
  ["Google button has an accessible branded mark", includes(authGate, "GoogleMark") && includes(authGate, "aria-hidden=\"true\"")],
  ["Session listener updates the account view", includes(authGate, "onAuthStateChange")],
  ["Sign out remains available", includes(library, "signOut")],
  ["Library resolves the authenticated user", includes(library, "auth.getUser()")],
  ["Runtime config exposes only publishable values", includes(runtimeConfig, "NEXT_PUBLIC_SUPABASE_URL") && includes(runtimeConfig, "NEXT_PUBLIC_SUPABASE_ANON_KEY") && !/SERVICE_ROLE|service_role|SUPABASE_SERVICE_ROLE_KEY/i.test(runtimeConfig)],
  ["Browser client never contains service-role credentials", !/SERVICE_ROLE|service_role|SUPABASE_SERVICE_ROLE_KEY/i.test(authGate + "\\n" + browser)],
];

const passed = checks.filter(([, ok]) => ok).length;
console.log("Auth flow evaluation: " + passed + "/" + checks.length + " passed (" + Math.round((passed / checks.length) * 100) + "%)");
for (const [label, ok] of checks) console.log((ok ? "PASS " : "FAIL ") + label);
if (passed !== checks.length) process.exitCode = 1;
