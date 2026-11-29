# Save Here redesign decisions and enhancement priorities

Source reviewed: Claude Design artifact “Link saver app redesign” (2026-11-29).

## Decision summary

Adopt the artifact’s strongest principle:

> Show the content and the reason it is useful; hide platform noise.

Adapt it to this personal recall product rather than copying consumer-product, social, or subscription features from the draft.

Keep profile/settings last priority.

## P0 — improve comprehension and recall now

### 1. Content-first card anatomy

Every card should prioritize:

1. image/video/cover evidence when available;
2. source + format (for example, “Instagram · Reel”, “YouTube · Tutorial”, “The New Yorker · Article”);
3. clean AI title, with original title retained in detail;
4. one useful extracted fact when trustworthy (duration, read time, ingredients/time, price, or place hours);
5. no likes, comments, follower counts, creator metrics, or raw URL on the card;
6. at most six tags, split visually into Added and Derived.

Blocked sources use an intentional typographic tile based on the user note, title, or source. Never show a raw “preview unavailable” graveyard state.

### 2. Intent views instead of task-status tabs

Replace the prominent active / completed / reference navigation with smart intent views:

- To watch
- To read
- Recipes
- To buy
- Places
- Ideas

Lifecycle remains available as a secondary action: complete, reference, snooze, archive, restore, delete. Do not lose existing lifecycle data while changing navigation.

### 3. Search by memory with match explanations

Keep the natural-language search field as the primary entry point. Add:

- parsed query chips that can be removed or changed;
- filters for source/format, intent, and time;
- result explanations such as “Matched in your note”, “Matched in spoken audio”, “Matched in caption”, or “Matched in on-screen text”;
- a “Not it?” hint that states which evidence indexes were searched.

This directly supports the core job better than folder navigation.

### 4. Detail view as the action surface

Cards open the item/detail view. Move noisy actions off cards and keep the detail surface focused:

- Open source
- Copy clean canonical link
- Share title + link
- Keep original evidence
- Edit note/tags
- Mark done/reference/archive

On mobile, use a full-screen detail route or sheet. On desktop, use a right detail panel.

### 5. Canonical link presentation

Store original and canonical URLs separately. Display a compact source pill such as youtube.com › tutorial; show the full link only on demand. Strip known tracking parameters while preserving meaningful parameters such as timestamps.

## P1 — intelligence and resurfacing

### 6. Unified SavedItem model and source adapters

Adopt the artifact’s adapter idea, not every field literally. Keep one saved-item model with source, format, evidence, title, note, intent, tags, search text, provenance, and lifecycle. Add adapters incrementally for YouTube, Instagram evidence, X, articles, products, places, and audio.

### 7. First-class “Catch up” resurfacing

Introduce an in-app weekly Catch up queue before push notifications:

- unopened aging saves;
- time-fit suggestions based on duration and intent;
- related saves;
- expiring or changing items only when supported by reliable source data;
- at most a small queue, with snooze/let-go/archive;
- ignored items back off rather than nag.

Measure surfaced → opened → completed/reference outcomes. Push/email remain later.

### 8. Better blocked-source evidence

For restricted Instagram/X content, combine user-provided screenshots, recordings, OCR, sampled frames, captions, and notes. Preserve provenance and clearly distinguish user evidence from provider-derived data.

### 9. Article and media enrichment

For articles: publication/source, readable title, hero image, read time, and one-line summary. For YouTube: thumbnail, duration, title, description/chapters/transcript where available. Avoid inventing facts when extraction fails.

## P2 — useful after the recall loop proves itself

- Collections as an optional secondary organization layer.
- Carousel slide navigation and OCR across all slides.
- Product price history and place distance/hours, only with explicit privacy controls and reliable providers.
- Import/export from bookmarks and other save tools.
- Weekly email digest or reminders if in-app Catch up is repeatedly ignored.
- Browser extension and additional capture channels only if Shortcut capture proves insufficient.

## Parked / reject for now

- Likes, comments, follower counts, and creator metrics.
- Free-plan limits, upgrade prompts, and commercial subscription language.
- WhatsApp/Telegram saver bot, email-to-save, and browser extension before the existing Shortcut is proven inadequate.
- Location-aware nudges and price watches without explicit opt-in and data-source validation.
- Profile/settings redesign and account-level customization until the recall loop is working.

## Suggested delivery order

1. P0 card anatomy and canonical source presentation.
2. P0 intent views without data migration.
3. P0 search explanations and evidence-aware filters.
4. P0 detail actions and mobile/desktop responsive behavior.
5. P1 unified adapter metadata/provenance.
6. P1 Catch up queue and outcome metrics.
7. P1 blocked-source evidence/OCR improvements.
8. P2 imports and selective provider integrations.
9. Profile/settings last.
