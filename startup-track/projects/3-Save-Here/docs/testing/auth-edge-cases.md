# Authentication edge-case verification

Last verified: 2026-11-29 (Asia/Calcutta)

## Automated regression coverage

The CI auth evaluator checks:

- Google OAuth uses the Google provider.
- Redirects return to the current app origin.
- Magic-link fallback remains present.
- Provider-disabled errors explain the fallback.
- Session listeners update the account view.
- Sign-out remains available.
- Library code resolves the authenticated user before loading account data.
- Runtime auth config exposes only publishable Supabase values.
- No service-role credential is present in browser code.
- The Google button has an accessible branded mark.

Latest CI result: **11/11 passed**.

## Live UI checks completed

- Production sign-in page renders Google and email options.
- Clicking Google reaches Google’s real account chooser with the Supabase callback and Save Here redirect.
- Returning/backing out of the chooser returns to the Save Here sign-in page.
- Email fallback remains visible after cancellation.
- Production health reports the expected deployed commit and Supabase configuration.

## Manual-only checks

These require a second identity or user-owned account action and should be run once before calling auth production-ready:

1. Sign in with a second Google account and verify it cannot see the first account’s saves.
2. Sign in, save an item, sign out, and sign back in; verify the item remains.
3. Verify an expired session prompts for sign-in and does not show stale library data.
4. Verify the iPhone Shortcut capture token still works after Google sign-in; browser OAuth and Shortcut capture are intentionally separate credentials.
5. Verify the Supabase/Google test-user policy and redirect allow-list in the owner’s consoles.

Do not use a real second person’s account for this test. A separate test Google account is sufficient.
