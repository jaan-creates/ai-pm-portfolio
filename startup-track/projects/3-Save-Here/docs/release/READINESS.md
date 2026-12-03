# Save Here release readiness

**Decision: NO-GO for production promotion.** The implementation branch and automated checks are ready for review; live production configuration and device/account evidence remain outstanding.

## Repository and automated checks

- Target: `startup-track/projects/3-Save-Here` in `jaan-creates/ai-pm-portfolio`.
- Draft PR: [#106 — Save Here release stabilization](https://github.com/jaan-creates/ai-pm-portfolio/pull/106).
- Root workflow uses Node 24.19, pnpm 11.19, Supabase CLI 3.5.0, Postgres 17, `supabase db reset`, `supabase test db`, and the target repo's unchanged full `pnpm check`.
- Current reviewed commit `16c69b0` passed [GitHub Actions run 47084998070](https://github.com/jaan-creates/ai-pm-portfolio/actions/runs/47084998070): clean migration reset; 46 pgTAP assertions across three SQL files; application lint, typecheck, and 53 unit tests across the domain/web packages, including five PWA share-route tests; full auth, recall, evidence, card, enrichment, search, export, and restore evaluators; and production Next.js build. Evaluator scores: auth 10/10, recall 3/3, evidence 6/6, cards 23/23, enrichment 13/13, search 5/5, export 4/4, restore 5/5.
- Earlier local-only `pnpm check` passed 32 tests and recall 3/3 on Node 24.22.3 / pnpm 11.25.0. The target repository's full pinned CI run above is the release evidence.

## Database and security

- The complete source history retains the nested repo's `202610110002` and `202610110003`, adds production-restored `20261011071027` and `20261202122715`, then feature/AI-budget `202612030001` through `202612030002`, RLS `202612030003`, and lease recovery `202612030004`.
- CI created and reset this full history successfully on Postgres 17. A read-only production check on 2026-12-03 still showed only `202609010001`, `20261011071027`, and `20261202122715`; production has not been changed. Before rollout, review the remote dry-run against that history and confirm a recovery point. Stop on any unexpected replay.
- Current read-only production advisors still report leaked-password protection disabled and nine owner-policy RLS initplan warnings. The new policy migration is not deployed. Recheck after rollout and enable leaked-password protection only after verifying existing Google access.
- The app and database enforce invite-only Google auth, but no live account registration/login or two-user isolation run has been completed.
- GitHub reports `main` is not protected. The workflow passes on PRs, but requiring the `quality` result before merge needs repository branch-protection/ruleset administration.

## Workflows and devices

- Android PWA share target and authenticated capture endpoint are implemented. The five-minute Vercel cron configuration, authenticated worker, bounded retries, 15-minute lease recovery, and abandoned AI-reservation release are in the branch.
- Worker tests cover bearer auth, enrichment success/failure, retries and terminal failure. AI tests cover budget reserve/settle/release/exhaustion and the 30-word cap. AI remains disabled by default; no live OpenAI request or spend has occurred.
- iOS host and Share Extension source is included for private Ad Hoc distribution. No signed archive or device install has been tested; this Windows environment has no Xcode. Mac/Xcode, Apple Developer signing, device registration, and an Ad Hoc profile are still needed.
- No physical Android or iPhone share, signed-out, expired-session, retry, duplicate, network-failure, or cross-user privacy evidence has been recorded.
- Vercel production variables and cron bearer authentication have not been configured or verified. A previous production audit reported 25 queued extraction jobs (6 failed/link-only, 19 partial/metadata). Current counts and oldest age must be checked after deployment.
- YouTube/X/public Instagram metadata are covered by the existing offline enrichment evaluation; restricted source behavior and actual thumbnails still require real-source smoke checks.

## Required before release

1. Keep this PR unmerged until the current quality workflow is green; configure branch protection to require `quality`.
2. Compare remote migration dry-run/history with the reviewed list, then take a recovery point before any production apply.
3. Verify the existing Google identity; configure invited Google access and leaked-password protection; test two invited accounts and one uninvited account across list/search/edit/item/asset access.
4. Configure Vercel secrets/cron and monitor queued, running, succeeded, partial, and failed job counts plus oldest age until the prior backlog is visible and resolved.
5. Complete physical Android and private Ad Hoc iPhone share-sheet checks and cross-user privacy checks.
6. Enable the AI title feature only for a capped pilot after secret configuration; verify the editable title, source fallback, provider failure, and ₹750 monthly ceiling.
7. Record production migrations, security settings, worker results, AI ledger/provider usage, and device evidence before changing the decision to GO.

## Outstanding live-test inputs

Three QA addresses are needed to run live invite isolation: two invited Gmail addresses and one non-invited address. Do not send passwords or sign-in codes.
