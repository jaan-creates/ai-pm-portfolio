# Operations runbook

## Create the first owner

Invite the Google email in the private user_invites table, then let that person sign in through the app. Ownership comes from the verified Supabase session. Email/password, magic-link and OTP sign-in are disabled for this Google-only pilot. Existing Google identities are preserved.

## Create an iPhone capture token

1. Generate a 32-byte random token and a device UUID locally.
2. Compute `HMAC-SHA-256(token, CAPTURE_TOKEN_PEPPER)` as lowercase hexadecimal.
3. Insert only the digest:

```sql
insert into public.device_tokens(owner_id, device_id, device_name, token_hash)
values (
  '<owner uuid>',
  '<device uuid>',
  'Owner iPhone',
  '<64-character HMAC digest>'
);
```

Put the plaintext token and the same device UUID in the iPhone Shortcut. The token has capture scope only and can be revoked by setting `revoked_at = now()`.

## Expected degraded behavior

- Missing Supabase configuration: the interface loads, capture returns `service_not_configured`.
- Invalid or revoked token: capture returns 401 without revealing which credential check failed.
- AI/X/media disabled or exhausted: durable capture continues and jobs remain visible.
- Restricted Instagram source: item remains link-only and asks for user-provided evidence.

## Recording retention

Recordings default to `temporary` with `purge_after = created_at + interval '30 days'`. A worker deletes the object first, then marks the asset deleted. “Keep original” changes retention to `permanent` and clears `purge_after`.

## Pilot limits

- Total: ₹2,500/month hard ceiling.
- OpenAI: ₹750/month.
- Media worker: ₹250/month.
- X: disabled and ₹0.

Never upgrade Supabase or enable paid providers without checking the total projected cost.


## Evidence upload contract

Evidence is private by default and never stored in the public repository.

1. Obtain signed upload details with an authenticated request:

```http
POST /v1/captures/init-upload
Authorization: Bearer <Supabase access token>
Content-Type: application/json

{"item_id":"<item id>","role":"screenshot","mime_type":"image/jpeg","byte_size":123456}
```

2. Upload the bytes directly to the returned Supabase signed-upload path using the returned token. The signed upload URL expires after two hours.
3. Confirm the upload and record provenance:

```http
POST /v1/items/<item id>/assets
Authorization: Bearer <Supabase access token>
Content-Type: application/json

{"asset_id":"<asset id>","role":"screenshot","mime_type":"image/jpeg","byte_size":123456,"storage_path":"<returned path>","sha256":"<64-char lowercase sha256>"}
```

Allowed roles are `screenshot`, `original`, `pdf`, and `video`. Images and screenshots are permanent by default. Videos are temporary and receive a 30-day purge date unless retention is explicitly changed later. The server rejects paths outside the authenticated owner/item prefix.


## iPhone Shortcut wording

Keep the optional note prompt user-facing as **Context (optional)**. The request body must continue sending its value under the API key `user_note`; that key is an implementation detail and should not appear in the Shortcut prompt. No capture token or endpoint change is needed.

## Link enrichment worker and AI titles

Supabase Cron invokes the Vercel `/api/jobs/process` endpoint every five minutes. Vercel Hobby cannot schedule that interval. Both Vercel config files therefore have empty cron definitions.

Keep Vercel's server-only CRON_SECRET equal to the named Vault secret `save_here_worker_secret`; the Vault URL `save_here_worker_url` is the production HTTPS worker endpoint. Do not set a different ENRICHMENT_WORKER_SECRET because it takes precedence. Never put these values in client code or Git.

Migration 20261203104735 creates a disabled schedule. After the reviewed app is deployed, invoke `save_here_private.invoke_enrichment_worker()` as an administrator and inspect the corresponding `net._http_response` status, timeout and error fields. Do not publish request headers. Enable the named schedule only after an authenticated 200 response:

```sql
select cron.alter_job(jobid, active := true)
from cron.job where jobname = 'save-here-enrichment';
```

Inspect `cron.job_run_details` and HTTP outcomes; a successful SQL scheduling call alone does not prove a successful HTTP worker run. Each run claims two jobs. Abandoned running jobs are recovered after a 15-minute lease. Retry exhaustion leaves a visible partial/link-only item and failed job.

AI titles are off unless `FEATURE_OPENAI_ENRICHMENT=true` and the server-only `OPENAI_API_KEY` are configured. The worker reserves ₹1 from the database ledger before each provider call, with a hard maximum monthly budget of ₹750. Provider failures release the reservation. Leave AI off until current CI, title editing, and a capped live pilot are verified.

## Account-specific capture

The paste-link form saves through `/api/share` using the current Google session. It needs no Shortcut or capture token. Legacy Shortcut credentials remain bound to the owner who created them; they do not switch owners when someone signs into another account. Create a separate credential only if that person deliberately uses the legacy Shortcut. The PWA share receiver and iOS extension use the same session-authenticated endpoint as paste capture.
