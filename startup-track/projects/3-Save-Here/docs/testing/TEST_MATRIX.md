# Save Here test matrix

This matrix is the release checklist for the personal pilot. It is intentionally separated from implementation tasks so a feature cannot declare itself complete without evidence.

| Area | Automated suite | Manual verification | Release gate |
| --- | --- | --- | --- |
| Capture | Domain/Vitest tests, recall evaluator | 10 iPhone Share Sheet captures | No silent loss; duplicate is idempotent |
| Metadata | Link-enrichment tests, provider fixtures | Public article, YouTube, Instagram URL | Provenance shown; no invented caption/audio |
| Evidence | Evidence policy evaluator, upload route tests | Screenshot upload from iPhone | Private path; owner-only access; SHA-256 recorded |
| Recall | Offline recall evaluator, search contract tests | Five loose searches | Expected item in top five |
| Lifecycle | Route/unit tests | Done, Reference, Remove, Restore | State persists after sign-in cycle |
| Privacy | Public-safety scan, RLS checks | Sign out and second-session check | No cross-owner visibility |
| Resurfacing | Review ranking tests | Weekly review completion | Under ten minutes |
| Export | Export schema/restore tests | Export then import into clean project | Restore is lossless or reports omissions |

## How to run the offline suites

From the project folder:

    pnpm eval:recall
    pnpm eval:evidence
    pnpm test
    pnpm check

The evaluators never call Supabase, OpenAI, Instagram, X, or any paid provider. Test fixtures must stay synthetic and must never contain private URLs, emails, tokens, screenshots, or recordings.

## Triage rule

A failure is not complete when the code is patched. It is complete when the behavior is protected by one of:

- a unit test,
- a deterministic evaluator case,
- a manual smoke step,
- or an explicit accepted limitation in an ADR.

## Share, account isolation, and background processing

| Area | Automated suite | Manual verification | Release gate |
| --- | --- | --- | --- |
| Android PWA share | Share route/auth tests and manifest build | Install PWA; share URL, text+URL, duplicate, offline, expired session | Clear saved/failed status and no silent loss |
| iPhone Share Extension | Capture route tests | Ad Hoc install on registered iPhone; share URL from Safari, Instagram, YouTube, and X | Saved result; retry after network/session recovery |
| Invite privacy | pgTAP owner RLS and invite tests | Two invited Google accounts and one uninvited account; list, search, edit, direct item and asset URLs | No cross-account reads or writes |
| Worker | Worker route auth/retry tests; lease SQL tests | Verify five-minute cron, then inspect queued/running/succeeded/partial/failed totals and oldest age | No job remains running beyond the 15-minute lease |
| Title budget | SQL reserve/settle/release/cap tests | Enable AI only for a capped pilot; edit generated title; trigger provider/budget failure | Under 30 words, editable, fallback retained, spend ≤ ₹750/month |

Do not record live emails, access tokens, original private URLs, or user media in test fixtures.

## Refresh and description regressions

- On a failed save, Refresh details must perform an immediate authenticated fetch, update the card and open popup, and remain available after an unsuccessful result. Failure messaging confirms the attempt; it must not route users into evidence upload.
- Check the reported Instagram post and reel: recovered caption and thumbnail, no engagement/author/date prefix, and the original “Comment project…” caption retained.
- Check the Lucas PDF: document title/type and a labelled ten-page excerpt. “Your note: Tech learning” is personal context, not extraction evidence.
- In details, verify Copy link uses the original shared URL including its query/fragment, the domain/status row is absent, and clipboard denial has clear feedback.
- Run `pnpm test:live-sources` for provider verification and `pnpm test:refresh-integration` against the disposable local stack for compiled endpoint persistence, search and cross-user checks. The full browser suite has 60 cases across desktop Chromium, phone Chromium and iPhone-sized WebKit.
- Before production promotion, repeat Refresh, description expansion and Copy link on a physical iPhone in the protected preview. Never paste account credentials, session tokens or private evidence into test reports.
