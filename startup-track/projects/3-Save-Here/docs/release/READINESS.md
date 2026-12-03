# Save Here release readiness

**Decision: NO-GO for app promotion.** Database rollout and recovery rehearsal are complete. Live preview account/device checks and worker activation remain open. The application PR is still draft and unmerged.

## Verified automation

- Target: `startup-track/projects/3-Save-Here`; [draft PR #106](https://github.com/jaan-creates/ai-pm-portfolio/pull/106).
- [Full quality run 47090102110](https://github.com/jaan-creates/ai-pm-portfolio/actions/runs/47090102110) passed at `68b8b1c`: Postgres 17 clean migration reset, 54 pgTAP assertions (including eight scheduler checks), 53 domain/web unit tests, lint/typecheck, all auth/recall/evidence/card/enrichment/search/export/restore evaluators, and production build.
- CI pins Node 24.19, pnpm 11.19, Supabase CLI 3.5.0 and preserves the target repository's full package scripts.
- The reviewed production dry-run proposed exactly seven missing migrations, without replaying production-applied versions. No repair or remote reset was used.

## Recovery and production database — 2026-12-03

- No physical backups or PITR were listed. Private ignored local schema/data/role dumps were created, SHA256 checksums recorded, and a disposable local restore completed successfully.
- Restored counts matched production: 2 users, 3 identities, 25 items, 25 jobs, 2 assets. Auth users and storage metadata are present in the dump. This is database recovery evidence; stored file bytes were not exported or changed.
- All ten repository versions are now recorded in production: 202609010001, 202610110002, 202610110003, 20261011071027, 20261202122715, 202612030001, 202612030002, 202612030003, 202612030004, 20261203104735.
- Post-rollout advisors report all nine RLS performance warnings resolved. Leaked-password protection remains disabled. Supabase documents that this control requires Pro or above; no paid upgrade was made.
- The two supplied QA addresses are in the private invite table; the separate negative-test address is absent. One QA account already existed; the other has not completed Google registration.
- Existing primary Google identity is linked and the user confirmed working Google sign-in before rollout. Providers and identities were preserved.
- A rolled-back production insert test confirmed the actual invite trigger rejects the negative-test Google address. A read-only RLS role simulation for the existing QA account saw zero other-user items/assets. These do not substitute for real browser login, write, search, or direct-file tests.

## Vercel and scheduler

- Vercel login was renewed and verified. The configured app root is `startup-track/projects/3-Save-Here/apps/web`.
- Production CRON_SECRET is configured as sensitive, and FEATURE_OPENAI_ENRICHMENT=false is explicit. The old production deployment has not picked up these new variables.
- The user approved Supabase Cron because Vercel Hobby rejects cron expressions more frequent than daily. Both Vercel config files have empty cron definitions.
- The new migration installs pg_cron/pg_net, a private function with no anon/authenticated execute permission, and a five-minute schedule that starts **disabled**. Vault worker URL/secret and deployed endpoint authentication must be verified before activation.
- The PR preview at `save-here-git-codex-save-here-release-stab-44c213-jaan-creates1.vercel.app` builds successfully but its worker returns service_not_configured (503) because preview lacks the server configuration. The exact preview callback URL was added to Supabase through a reviewed one-property configuration diff.
- Automatic approval review rejected a broad `vercel env pull` because it would export all production secrets. It did not run. A narrower in-memory copy of only the two required server values to this PR branch's preview is awaiting explicit user approval.
- Backlog remains 25 queued (oldest created 2026-09-02), with 19 partial/metadata items and six failed/link-only items. No enrichment jobs or live OpenAI requests were run; AI usage ledger is empty.

## Required before app promotion

1. Configure the branch-specific preview server variables, redeploy the tested head, and verify authorized/unauthorized worker calls.
2. Complete two invited Google logins and one uninvited rejection, then capture/list/search/edit/direct-item/direct-asset isolation checks using real sessions.
3. Resolve leaked-password protection and require the quality check through repository branch protection.
4. Verify real YouTube, X, public Instagram and restricted Instagram thumbnail/fallback behavior.
5. Complete Android sharing and private Ad Hoc iPhone host/Share Extension checks: signed-out, expired session, retry, duplicate, network failure. Mac/Xcode, Apple Developer signing, registered iPhone and Ad Hoc provisioning remain required.
6. Promote the reviewed app only after those gates, then configure matching Vault secret/endpoint, activate Supabase Cron, and observe HTTP results and backlog counts/oldest age until all jobs have visible outcomes.
7. Keep AI disabled until a capped live pilot verifies editable titles, provider/budget fallback, 30-word limit and the ₹750 monthly ceiling. Record provider and database usage before enabling more users.

No QA email addresses, credentials, backup data, or private configuration are committed.
