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

The two invited QA Gmail addresses and one non-invited address were supplied privately on 2026-12-03. Private invite SQL is prepared; it has not been applied because production migration rollout and backup restore verification remain pending. Do not commit these addresses or send passwords/sign-in codes.

## Execution update — 2026-12-03

- Production CLI migration list and remote dry-run passed. The six pending versions are 202610110002, 202610110003, 202612030001–004; none of the three production-applied versions would replay. The approved scheduler adds a seventh pending version, 20261203104735, which must pass CI and a fresh dry-run before apply. The complete history will contain ten versions after this addition.
- No physical backups/PITR are available. Schema, data (including auth, items, jobs and storage metadata), and role dumps were exported into private ignored local files and SHA256 checksums recorded. Restore rehearsal is in progress; these exports are not yet a verified recovery point. Storage file bytes require separate recovery if changed; this rollout does not modify stored files.
- Vercel CLI login was renewed and verified as jaan-creates. Production CRON_SECRET was securely generated and configured; FEATURE_OPENAI_ENRICHMENT=false is explicit. No deployment has picked up these new variables yet.
- Vercel is on Hobby and rejects five-minute cron expressions. The user approved Supabase Cron instead. Vercel cron declarations are empty; migration 20261203104735 adds pg_cron/pg_net and a private scheduler function reading only named Vault secrets. Its five-minute schedule starts disabled until the deployed endpoint and matching secret are verified. CI tests cover the permission boundary and disabled startup.
- Existing primary identity has both email and Google identities; the existing second account has Google. No provider settings or auth identities were modified. A read-only RLS check using the existing second account's subject returned zero other-user items/assets. This is a database role simulation, not a real Google login or the required two-user workflow smoke test.
- Current worker backlog remains 25 queued, oldest created 2026-09-02; item results remain 19 partial/metadata and six failed/link-only. No jobs have been processed during this preparation.
- The app-root configuration change passed full quality run 47088592205 at e84a4217. The scheduler migration/tests are awaiting a new complete CI result.
