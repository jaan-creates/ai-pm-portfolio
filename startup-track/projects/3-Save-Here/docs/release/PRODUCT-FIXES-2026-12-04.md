# Product-fix verification — 2026-12-04

This change fixes retry feedback, popup-only title editing, saved-title limits, full-description extraction/display, shared tag derivation and left-to-right masonry placement. AI remains disabled. Native iPhone distribution and production Vercel protection are separate outstanding actions.

## Intended behavior

- Retry fetches public details immediately, independently of Cron. It reports updated, unchanged, unavailable or temporary failure; restricted sources offer the original link and evidence upload. Cards and an already-open popup refresh together. Failed refreshes preserve saved metadata and user titles. Automatic page-load reprocessing is removed.
- Title edits live in the detail popup with Save/Cancel, a word/character counter and accessible focus behavior. Edits must contain at most 29 words and 240 characters. All generated/source title paths use the same compaction rules. Migration 20261204025014 archives oversized originals before shortening them; original/source titles remain searchable.
- HTML is parsed with htmlparser2 and entities, fixing apostrophe/quote truncation. Public structured captions are preferred when available, and descriptions retain paragraphs. The old 1,200-character cutoff is removed; a 50,000-character ceiling is labelled explicitly. Details expand after a 500-character preview using See more/See less. A provider's short public preview cannot guarantee the complete underlying post.
- One tag helper combines title, description, Context note and existing topics/suggestions; it deduplicates case-insensitively, retains meaningful tags, removes platform labels and shows at most six. No new tag editor is introduced.
- ResizeObserver-backed grid masonry keeps the first two items side by side, preserves natural images and remeasures after content/image/width changes.
- Browser regressions also exposed and fixed runtime Supabase-client reuse and a broad mobile CSS rule that hid secondary popup buttons.

## Automated evidence

- Local toolchain: Node 24.19.0, pnpm 11.19.0, Supabase CLI 3.5.0, PostgreSQL 17.
- Unit suites: 100 tests (7 domain, 93 web), plus 3 maintenance-command tests.
- Database: clean reset from all 12 migrations and 72 pgTAP assertions passed.
- Existing-row rehearsal: reset to migration 20261203111746, inserted oversized source and user titles, applied the new migration and verified shortening, original-text preservation, earlier-original preservation and unchanged user authorship.
- All existing auth, recall, evidence, card, enrichment, search, export and restore evaluations are retained. Root quality CI additionally requires the upgrade rehearsal and browser suite.
- All 48 browser cases passed locally, and the initial PR quality run also passed the complete matrix. The current PR head must remain green before promotion.
- Browser suite has 48 cases across desktop Chromium, phone Chromium and iPhone-sized WebKit. It uses synthetic account/API fixtures, not live Google sessions; final pass results and CI links are recorded in the PR. Screenshots/traces are uploaded as a seven-day CI artifact.

## Commands

From the project directory:

    pnpm check
    pnpm exec playwright install chromium webkit
    pnpm test:browser
    supabase start
    node scripts/check-title-upgrade.mjs
    supabase db reset
    supabase test db

The upgrade script targets only the local Docker database named supabase_db_save-recall; it never accepts a remote target. On Windows, the Supabase executable must be on PATH.

## Metadata refresh after rollout

`scripts/refresh-legacy-metadata.mjs` reads server environment variables and defaults to a read-only candidate count. It selects at most 20 old-version saves; `--owner=<uuid>` limits candidate selection for an initial QA pass. `--apply` is required to queue bounded extraction work. The script verifies authenticated worker JSON and AI disabled before writing, avoids already-active jobs, checks terminal/active counts, and stops on blocked access or deferred retries. It does not alter access settings or configure a bypass. The worker processes the normal extraction queue in batches of two.

Required server variables: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY; apply additionally needs SAVE_HERE_APP_URL and ENRICHMENT_WORKER_SECRET or CRON_SECRET. Set values securely in the operator environment; do not commit them or paste them into test evidence.

    node scripts/refresh-legacy-metadata.mjs
    node scripts/refresh-legacy-metadata.mjs --owner=<qa-owner-uuid> --apply

## Remaining release checks

- Current-head root quality and browser CI must be green.
- Verify the preview on a physical iPhone: title popup Save/Cancel/refresh persistence, long-description expansion, retry explanations and two saves side by side. WebKit emulation is supporting evidence, not a physical-device claim.
- Production dry-run proposed exactly 20261204025014_title_limits_and_original_context.sql, with no replay, roles or seeds. The maintenance dry-run selected 20 candidates and queued zero jobs. Refresh recovery evidence before applying the migration. Production migration and one-time metadata refresh remain unapplied.
- Production protection changes require the already-pending explicit approval. Do not change those settings or native distribution as part of these product fixes.
