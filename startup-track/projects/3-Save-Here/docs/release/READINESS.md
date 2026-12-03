# Save Here release readiness

**Decision: NO-GO for production app promotion.** The database is rolled out; the application remains a draft PR and tested preview. Device/signing, final UI confirmation, required checks, scheduled activation and the optional live AI pilot remain gated.

## Code and automated evidence

- Target: `startup-track/projects/3-Save-Here`; [draft PR #106](https://github.com/jaan-creates/ai-pm-portfolio/pull/106).
- [Full quality run 47101640397](https://github.com/jaan-creates/ai-pm-portfolio/actions/runs/47101640397) passed at `dc214ec`: clean Postgres 17 reset, **64 pgTAP assertions**, **72 unit tests**, card evaluation **26/26**, all existing auth/recall/evidence/enrichment/search/export/restore evaluations, lint/typecheck and production build.
- [Native build 47098466892](https://github.com/jaan-creates/ai-pm-portfolio/actions/runs/47098466892) compiled the corrected host app and embedded extension without signing. Swift source has not changed since that successful build. A pinned macOS 15 Intel workflow is now used after later macOS-latest jobs remained queued.
- CI retains Node 24.19, pnpm 11.19 and Supabase CLI 3.5.0. Use the [current PR checks](https://github.com/jaan-creates/ai-pm-portfolio/pull/106/checks) for any promotion; an earlier green commit alone does not authorize a later code change.

## Database and recovery — 2026-12-03

- The reviewed remote dry-runs proposed only the missing versions. No repair, production reset, or replay of applied migrations was used.
- Production now records all **11** repository migrations: 202609010001, 202610110002, 202610110003, 20261011071027, 20261202122715, 202612030001, 202612030002, 202612030003, 202612030004, 20261203104735, 20261203111746.
- Private ignored schema/data/role backups were exported and restored into a disposable local Supabase stack. Snapshot counts matched production: 2 users, 3 identities, 25 items, 25 jobs, 2 assets. The temporary stack was removed after verification; backups and checksums are retained privately. This is database recovery evidence; stored asset bytes were not exported or changed.
- No physical backup/PITR was listed. Refresh the recovery snapshot before final promotion if pilot data has changed.
- All nine owner-policy RLS performance findings are resolved. Anonymous/authenticated users cannot read Vault decrypted secrets or invoke the private scheduler.
- Local runtime env files now point to 127.0.0.1. The existing production configuration was preserved in an ignored private backup, outside the active local env file.

## Live accounts and capture

- The two supplied QA addresses are allowlisted privately. Both completed Google sign-in. The separate uninvited address was rejected, and the user verified the invite-only callback explanation.
- The user verified separate paste capture in both invited accounts. The original Shortcut credential remains bound to its original owner; new accounts do not need that Shortcut.
- The share receiver now supplies a real capture device UUID, matching the database contract. SQL tests cover durable capture, duplicates and separate items for the same URL across owners.
- Existing Google identities were preserved. Public auth settings confirm **Google enabled, email provider disabled**, with global signup available only through the invite trigger.
- The leaked-password protection flag remains off and still appears as an advisor warning. It requires Supabase Pro or above; no upgrade was made. Password/magic-link/OTP sign-in is disabled for the Google-only pilot. Record this residual setting explicitly when making the final release decision.
- Complete real-session direct item/asset access and ownership-change attempts before promotion. SQL RLS tests and role simulations are supporting evidence, not substitutes for those browser checks.

## Titles, grouping, tags and metadata

- Titles now render on cards and support direct inline editing; detail editing remains available. Delayed enrichment/AI results are guarded against replacing user-edited titles.
- Each item has an owner-scoped “Keep for” category override. Automatic purpose uses title/context/topics before source format: the reported “Stay in Munnar” reel is Places rather than To watch.
- Context-backed travel/recipe/shopping/learning tags are available even before re-enrichment. Tags are not invented when the source offers no useful context. Tag/category labels participate in owner-local search alongside server matches.
- User-confirmed title persistence in the detail view exposed the missing card title; the display/edit/category follow-up is deployed and awaiting the final UI check.
- Thumbnail URLs and provenance are persisted alongside legacy metadata. The backfill also makes provider descriptions searchable. At the latest data check, **21 items had stored thumbnail URLs**; this does not prove that every remote CDN image renders.
- Actual source and restricted Instagram device smoke checks remain required. Restricted sources retain visible link-only fallback.

## Worker, scheduling and AI

- Live preview worker returned **401** without its secret and **200** with the matching secret.
- The original **25** jobs finished. After processing new QA captures, **30 jobs were succeeded, none queued/running/retry**; items were **24 metadata/partial and 6 link-only/partial**. A succeeded extraction job means the attempt reached a visible outcome, not that full content was extracted. Oldest active-job age was not applicable.
- The approved scheduler is **Supabase Cron**, because Vercel Hobby rejects a five-minute Vercel cron. Both Vercel cron declarations are empty.
- Matching Vercel/Vault worker secrets and the production HTTPS endpoint are configured. The five-minute schedule remains **disabled** until the reviewed app is deployed and its authenticated production endpoint is verified. Check both cron execution and HTTP outcomes before calling scheduling complete.
- Production and current preview AI flags are **off**. Authenticated readiness diagnostics report **openai_key_configured=false** in the preview. The attempted pilot did not call OpenAI or generate a title; the usage ledger is empty and recorded spend is **₹0**.
- The ₹750 atomic reserve/settle/release guard, exhausted-budget fallback and 30-word cap have automated coverage. A valid server-side key and capped live test are still required to verify generated/editable titles. The user may explicitly defer AI for the initial pilot.
- The readiness query is authenticated and does not claim jobs or reveal key values.

## Preview and devices

- A 24-hour shareable link was provided privately for the exact preview alias. QA users need no Vercel account; Save Here still enforces Google invites. No share token or QA email is committed.
- The preview’s required server values are branch-scoped and sensitive. No service-role key is sent to a client.
- Supabase allows the exact preview callback and `save-recall://auth/callback`.
- The iOS extension now uses the implemented authenticated share route and explains expired sessions. CI compilation is unsigned and not an installable Ad Hoc release.
- A registered iPhone, Apple Developer signing, App Group/Keychain profiles and an Ad Hoc archive/install remain unverified. Android PWA share-sheet, offline/retry, expired session and duplicate cases also need physical-device evidence.

## Final promotion gates

1. Confirm current-head quality/native checks and require `quality` and `ios-build` in repository protection rules.
2. Record the final inline-title/category/tag UI check and complete real cross-user item/asset access tests.
3. Complete Android PWA and signed private Ad Hoc iPhone workflow checks.
4. Resolve or explicitly scope the paid-only leaked-password setting for the Google-only pilot.
5. Complete the live AI pilot with a valid key, or explicitly keep AI disabled for the initial pilot.
6. Refresh the recovery point as needed, promote the reviewed app, verify the production bearer endpoint, activate Supabase Cron and observe at least one scheduled HTTP success and subsequent backlog outcomes.
7. Record deployed app/build, migration version, security findings, worker counts, AI usage and device evidence before changing this decision to GO.

No production app promotion, merge, signing certificate, public App Store release or paid plan upgrade has occurred.
