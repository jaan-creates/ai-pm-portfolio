# Product-fix verification — 2026-12-04

This change fixes retry feedback, popup-only title editing, saved-title limits, full-description extraction/display, shared tag derivation and left-to-right masonry placement. AI remains disabled. Native iPhone distribution and production Vercel protection are separate outstanding actions.

## Intended behavior

- Retry fetches public details immediately, independently of Cron. It reports updated, unchanged, unavailable or temporary failure; unsuccessful sources retain Refresh details and Open original without an evidence-upload prompt. Cards and an already-open popup refresh together. Failed refreshes preserve saved metadata and user titles. Automatic page-load reprocessing is removed.
- Title edits live in the detail popup with Save/Cancel, a word/character counter and accessible focus behavior. Edits must contain at most 29 words and 240 characters. All generated/source title paths use the same compaction rules. Migration 20261204025014 archives oversized originals before shortening them; original/source titles remain searchable.
- HTML is parsed with htmlparser2 and entities, fixing apostrophe/quote truncation. Public structured captions are preferred when available, and descriptions retain paragraphs. The old 1,200-character cutoff is removed; a 50,000-character ceiling is labelled explicitly. Details expand after a 500-character preview using See more/See less. A provider's short public preview cannot guarantee the complete underlying post.
- One tag helper combines title, description, Context note and existing topics/suggestions; it deduplicates case-insensitively, retains meaningful tags, removes platform labels and shows at most six. No new tag editor is introduced.
- ResizeObserver-backed grid masonry keeps the first two items side by side, preserves natural images and remeasures after content/image/width changes.
- Browser regressions also exposed and fixed runtime Supabase-client reuse and a broad mobile CSS rule that hid secondary popup buttons.

## Automated evidence

- Local toolchain: Node 24.19.0, pnpm 11.19.0, Supabase CLI 3.5.0, PostgreSQL 17.
- Unit suites: 125 tests (7 domain, 118 web), plus 3 maintenance-command tests.
- Database: clean reset from all 12 migrations and 72 pgTAP assertions passed.
- Existing-row rehearsal: reset to migration 20261203111746, inserted oversized source and user titles, applied the new migration and verified shortening, original-text preservation, earlier-original preservation and unchanged user authorship.
- All existing auth, recall, evidence, card, enrichment, search, export and restore evaluations are retained. Root quality CI additionally requires the upgrade rehearsal and browser suite.
- All 60 browser cases passed locally; current-head CI results are recorded in the PR. The current PR head must remain green before promotion.
- Browser suite has 60 cases across desktop Chromium, phone Chromium and iPhone-sized WebKit. It uses synthetic account/API fixtures, not live Google sessions; final pass results and CI links are recorded in the PR. Screenshots/traces are uploaded as a seven-day CI artifact.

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

## Refresh and social-caption follow-up

Tested implementation commit: `60a875693f481bf39a43b048560afeca1ffb7b3c`. Evidence recorded on 4 December 2026. This follow-up introduces no additional schema migration; the earlier title migration remains pending production rollout.

The failed Instagram response was approximately 1.09 MB and was rejected by the old 1 MB HTML ceiling despite containing usable Open Graph fields. HTML now allows 4 MiB, with both wire and decompressed limits. PDFs allow 10 MiB. Public DNS pinning and redirect checks apply to HTML, PDFs and provider JSON. The Lucas save was a 4.38 MB PDF, previously rejected as non-HTML; “Tech learning” was its Context note, not partially fetched content.

PDF.js recovers document metadata or a labelled excerpt limited to ten pages and 50,000 characters. Parsing runs in a separate thread with a five-second limit. Next deployment traces explicitly include the PDF parser/worker and native polyfills for capture, share, refresh and worker routes. `pnpm check` now includes a deployment-packaging assertion.

Social normalization removes recognized engagement/attribution wrappers, preserves caption paragraphs and calls to action, and applies to existing stored descriptions in cards/details as well as subsequent extraction and tag derivation. Structured captions take precedence over longer noisy previews. The raw source preview is retained separately and is excluded from the search-document inputs. The Context chip is explicitly labelled “Your note”.

Refresh outcomes identify received and changed fields; local tag changes do not count as fetched details. An unsuccessful request reports that refresh completed without retrieving details, retains existing data, and keeps Refresh details available. Copy link uses original_url before canonical_url, reports clipboard errors honestly, and replaces the redundant domain/status row in details. AI stays off.

### Real-source and compiled endpoint evidence

- Both reported Instagram links returned descriptions and thumbnails. The larger post recovered 237 caption characters; the AI Engineer post recovered 89 characters with its “Comment project…” CTA retained.
- Lucas PDF recovered its title, PDF classification and a 7,790-character excerpt from ten of 491 pages. This is an excerpt, not a claim to have extracted the entire book.
- The compiled Next production endpoint returned 200/updated for all three sources using two disposable local Auth sessions. Stored descriptions entered database search; manual titles were unchanged. Other-account refresh returned 404, other-account direct reads returned zero rows, and an expired token returned 401.
- [Sanitized endpoint results](evidence/refresh-integration.json) contain field/count/status evidence without account details or credentials.
- The iPhone-sized WebKit caption screenshot is retained as `test-results/clean-caption-iphone-webkit.png` in the browser-test artifact. It uses synthetic UI data and demonstrates description cleanup. It is browser emulation, not physical iPhone evidence. Repository policy prohibits committed PNG files, so screenshots remain in CI artifacts.

Reproduce with a running disposable local Supabase stack and a current production build:

    pnpm check
    pnpm test:browser
    pnpm test:live-sources
    pnpm test:refresh-integration

The last two checks require network access to the named public sources. The integration script refuses non-local Supabase, creates disposable local users/items, uses genuine local Auth sessions, and cleans up its fixtures. It never sends mail or accesses production credentials. Supabase CLI must be on PATH, or set SUPABASE_BINARY to its executable. Real-source checks are opt-in and not part of deterministic CI; HTTP success alone is not an extraction pass.

The v3 legacy refresh command remains bounded to 20 candidates, defaults to dry-run, and does not run against production as part of these verification commands. Existing saves are cleaned at display time immediately; stored descriptions/search documents are refreshed through normal owner-scoped refresh or the reviewed bounded worker maintenance after rollout.
