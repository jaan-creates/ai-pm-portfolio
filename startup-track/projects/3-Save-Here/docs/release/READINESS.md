# Save Here release readiness

**Decision: NO-GO for production promotion.** Code and CI work are in a draft PR; production configuration and device/account evidence are still outstanding.

## Repository and automated checks

- Target: `startup-track/projects/3-Save-Here` in `jaan-creates/ai-pm-portfolio`.
- Draft PR: [#106 — Save Here release stabilization](https://github.com/jaan-creates/ai-pm-portfolio/pull/106).
- The existing root quality workflow has been extended to use Node 24.19, pnpm 11.19, Supabase CLI 3.5.0, a clean Postgres 17 stack, `supabase db reset`, `supabase test db`, and the target repository's unchanged full `pnpm check`.
- Earlier successful database/full-check run: [run 47077418120](https://github.com/jaan-creates/ai-pm-portfolio/actions/runs/47077418120) (before subsequent PWA, worker, and iOS commits). Later failures exposed and fixed the SQL test helper, share-page lint, and exhausted-retry test fixture. Current-head CI must pass before merge.
- The isolated workspace's earlier `pnpm check` passed 32 tests, recall 3/3, and production build on Node 24.22.3 / pnpm 11.25.0. The release workflow pins the requested versions.

## Database and security

- Migration history preserves the repository's original `202610110002` and `202610110003` and adds the production-restored `20261011071027`, existing `20261202122715`, feature/AI-budget migrations `202612030001` through `202612030002`, plus RLS and lease recovery migrations `202612030003` and `202612030004`.
- CI successfully reset this full history and ran pgTAP at Postgres 17. Production migration history has not been changed. Before rollout, compare `supabase migration list` with production and review `supabase db push --dry-run --remote`; stop on any unexpected replay.
- The production audit previously found leaked-password protection disabled and nine RLS policy performance warnings. The new policy migration is not yet deployed; those findings must be rechecked after rollout.
- Do not change Google provider/security settings until the existing Google identity is smoke-tested and account isolation passes.

## Workflows and devices

- Added Android PWA share target, signed-session capture endpoint, authenticated enrichment worker, bounded job retries, 15-minute abandoned-lease recovery, and five-minute Vercel cron config.
- The iOS host/Share Extension source is present. No signed archive/device install has been tested: Xcode/macOS, Apple Developer signing, registered iPhone, and a private Ad Hoc profile are required.
- No real Android or iPhone share, signed-out, expired-session, retry, duplicate, or network-failure evidence is recorded yet.
- Vercel production environment and cron bearer secret have not been configured or verified. The production backlog was previously 25 queued jobs (6 failed/link-only, 19 partial/metadata); current counts and oldest age must be queried after worker deployment.
- An optional worker-side AI title path and owner-scoped title editor are implemented behind FEATURE_OPENAI_ENRICHMENT=false by default. CI and live pilot evidence must pass before enabling it; the database ledger caps monthly reservations at ₹750.

## Required before release

1. Current PR head passes database reset, all pgTAP tests, and the complete existing `pnpm check` suite.
2. Review production dry-run and migration history; take a recovery point before applying reviewed changes.
3. Configure Google-only invite access, verify the existing identity, enable leaked-password protection, and test two invited users plus one uninvited user.
4. Configure Vercel secrets/cron and observe the entire backlog reach visible success, partial, or terminal failure.
5. Complete Android and Ad Hoc iPhone share-sheet smoke tests and cross-user privacy checks.
6. Enable AI only after its budget-protected route and editable title workflow have tests and a successful capped pilot.
7. Record build, migration, CI, security, worker counts/age, AI spend, and device evidence here before changing the decision to GO.

## Outstanding live-test inputs

Three QA addresses are needed to exercise live invite isolation: two invited Gmail addresses and a separate non-invited address. Do not provide passwords or sign-in codes.
