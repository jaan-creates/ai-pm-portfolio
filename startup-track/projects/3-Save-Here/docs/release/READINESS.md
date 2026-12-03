# Save Here release readiness

**Status: production code deployed; public activation BLOCKED.** The owner authorized production promotion on 2026-12-03. PR #106 is merged and production builds are green. Vercel's account gate still intercepts the production URLs, and changing that setting requires explicit approval after automatic approval review rejected the change. Supabase Cron remains paused. See [deployment evidence](DEPLOYMENT-2026-12-03.md).

## Code and automated evidence

- Target: `startup-track/projects/3-Save-Here`; [merged PR #106](https://github.com/jaan-creates/ai-pm-portfolio/pull/106).
- [Full quality run 47111893034](https://github.com/jaan-creates/ai-pm-portfolio/actions/runs/47111893034) passed at `ac3e416`: clean Postgres 17 reset, **64 pgTAP assertions**, **72 unit tests**, card evaluation **26/26**, all existing auth/recall/evidence/enrichment/search/export/restore evaluations, lint/typecheck and production build.
- [Native build 47111893118](https://github.com/jaan-creates/ai-pm-portfolio/actions/runs/47111893118) passed at the same commit on pinned macOS 15 Intel: host app and embedded extension compiled without signing. This does not produce a signed installable release.
- Both root workflows report their required result on every PR. Nine scope regression tests passed. A real unrelated-path [probe PR #107](https://github.com/jaan-creates/ai-pm-portfolio/pull/107) passed [quality](https://github.com/jaan-creates/ai-pm-portfolio/actions/runs/47112074147) and [ios-build](https://github.com/jaan-creates/ai-pm-portfolio/actions/runs/47112073947) while skipping the expensive app/database/native work; the probe was closed unmerged. Missing scope data fails closed.
- Main remains unprotected and has no rulesets. The importable [main gate ruleset](../../../../../.github/rulesets/save-here-main.json) and [activation instructions](RELEASE_GATES.md) are prepared; committing the JSON does not activate it. The connected GitHub App cannot administer rules.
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
- The user confirmed the follow-up preview: titles display on cards, inline Edit → Save persists after refresh, and “Stay in Munnar” appears under Places with the travel tag and category override.
- Thumbnail URLs and provenance are persisted alongside legacy metadata. The backfill also makes provider descriptions searchable. At the latest data check, **21 items had stored thumbnail URLs**; this does not prove that every remote CDN image renders.
- Actual source and restricted Instagram device smoke checks remain required. Restricted sources retain visible link-only fallback.

## Worker, scheduling and AI

- Live preview worker returned **401** without its secret and **200** with the matching secret.
- The original **25** jobs finished. After processing new QA captures, **30 jobs were succeeded, none queued/running/retry**; items were **24 metadata/partial and 6 link-only/partial**. A succeeded extraction job means the attempt reached a visible outcome, not that full content was extracted. Oldest active-job age was not applicable.
- The approved scheduler is **Supabase Cron**, because Vercel Hobby rejects a five-minute Vercel cron. Both Vercel cron declarations are empty.
- Matching Vercel/Vault worker secrets and the production HTTPS endpoint are configured. The five-minute schedule remains **disabled** because the production Vercel account gate intercepts the scheduler. Check both cron execution and HTTP outcomes before calling scheduling complete.
- Production and current preview AI flags are **off**. Authenticated readiness diagnostics report **openai_key_configured=false** in the preview. The attempted pilot did not call OpenAI or generate a title; the usage ledger is empty and recorded spend is **₹0**.
- The user explicitly selected **AI disabled for the initial pilot**. The ₹750 atomic reserve/settle/release guard, exhausted-budget fallback and 30-word cap have automated coverage. Live AI generation remains unverified and is a separate enablement gate requiring a valid server-side key and capped live test.
- The readiness query is authenticated and does not claim jobs or reveal key values.

## Preview and devices

- A 24-hour shareable link was provided privately for the exact preview alias. QA users need no Vercel account; Save Here still enforces Google invites. No share token or QA email is committed.
- The preview’s required server values are branch-scoped and sensitive. No service-role key is sent to a client.
- Supabase allows the exact preview callback and `save-recall://auth/callback`.
- The iOS extension now uses the implemented authenticated share route and explains expired sessions. CI compilation is unsigned and not an installable Ad Hoc release.
- The user has a test iPhone. A Mac/Xcode, active Apple Developer membership, device UDID registration, App Group/Keychain profiles and signed Ad Hoc archive/install remain unconfirmed. “Registered” means the device UDID is included in the developer account and provisioning profile. No native installation or device capture is claimed.
- Android PWA share-sheet, offline/retry, expired session and duplicate cases also need physical-device evidence. Whether to defer native iPhone sharing and release a web/paste-only pilot is awaiting the user's explicit scope decision.

## Remaining activation and validation gates

1. Confirm current-head quality/native checks and activate the prepared `quality` and `ios-build` repository rules as described in RELEASE_GATES.md. Rule activation requires an administrator.
2. Complete real-session cross-user item/asset access and attempted ownership-change tests; the inline-title/category/tag UI check has passed.
3. Complete Android PWA and signed private Ad Hoc iPhone workflow checks, or obtain an explicit narrower pilot scope. The present evidence does not meet the full device acceptance criteria.
4. Resolve or explicitly scope the paid-only leaked-password setting for the Google-only pilot.
5. Keep AI disabled as requested; require capped live verification before any later enablement.
6. Recovery exports were refreshed and the reviewed app is deployed. Obtain approval for the production access-setting change, verify the public bearer endpoint, then activate Supabase Cron and observe a scheduled HTTP success and backlog outcomes.
7. Record deployed app/build, migration version, security findings, worker counts, AI usage and device evidence before changing this decision to GO.

Latest live recheck on 2026-12-03: all 30 jobs succeeded, no active backlog, all 11 migrations present, scheduler disabled, ₹0 AI spend/reservations and zero usage rows. Security/performance/health checks completed; the sole warning was leaked-password protection disabled. This is a point-in-time snapshot.

PR #106 was merged and the production app deployed at `283f04c`. Public activation is blocked as described above. No signed native distribution, public App Store release or paid upgrade has occurred.
