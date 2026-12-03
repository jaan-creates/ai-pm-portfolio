# Production deployment — 2026-12-03

**Status: deployed, public activation blocked; not a completed release.**

The project owner explicitly authorized production promotion. [PR #106](https://github.com/jaan-creates/ai-pm-portfolio/pull/106) merged at `283f04c825688f1bea2c5492704afd62d19481fc`. Vercel deployment `dpl_GXnadWG4JpfQDN6rX38zgsPQWfeA` is READY with the production aliases `save-here.vercel.app` and `save-here-jaan-creates1.vercel.app`.

## Verified

- [Production-merge quality](https://github.com/jaan-creates/ai-pm-portfolio/actions/runs/47121578505) and [unsigned iOS build](https://github.com/jaan-creates/ai-pm-portfolio/actions/runs/47121578475) passed. Pre-merge logs verify 72 unit tests, 64 SQL assertions, nine scope tests and all existing evaluations.
- Through the existing authenticated Vercel CLI session, capture POST, search POST, item PATCH and worker requests without the required app credential returned 401. The deployed manifest contains the Android GET share target.
- Authenticated production worker diagnostics returned `ai_titles_enabled=false`, `openai_key_configured=false`, `monthly_cap_inr=750`. AI remains disabled by the owner's choice.
- Supabase public auth settings: Google enabled, email provider disabled. Private invites and owner policies remain enforced.
- Production records 11 migrations, 30 succeeded jobs, no queued/running/retry jobs and ₹0 AI spend.
- Security/performance/health checks completed. The sole warning is the paid-only leaked-password setting; password sign-in is disabled for the Google-only pilot.
- Fresh private schema/data recovery exports were created before merge and are Git-ignored. SHA256: schema `78EB3E5FB1654CB5C06329FA8852E27312DE54DBB61F7590726DF76CADB4C6C1`; data `D99D4C85A956A0941F0F14B4255FD7A259D5F9A44A3510CF0365C02997727165`. Earlier schema/data/role restore rehearsal passed; the fresh exports were not independently restored. Asset bytes were not exported or modified.
- Previous app rollback target: `dpl_FWNDeLK46Tf24uFFm4BLnvJ9Pmoj`, source `7b78927712c2870beb61f3a9ae733f8646c6d671`.

## Activation blocker

The project currently uses Vercel protection `all_except_custom_domains`. The generated production domains return a 302 to Vercel SSO. Supabase's diagnostic HTTP request followed that redirect and received **Vercel's login HTML**, not worker JSON. A final HTTP 200 alone is therefore not success evidence.

The proposed narrow configuration is `prod_deployment_urls_and_all_previews`: current production app domains would use Save Here's invite-only Google login while preview/deployment URLs remain Vercel-protected. **Automatic approval review rejected the PATCH**, stating that production promotion did not explicitly authorize this persistent security-setting change. It was not applied and no workaround was configured. Explicit owner approval is pending.

Supabase Cron `save-here-enrichment` remains **active=false**, schedule `*/5 * * * *`. No scheduled HTTP success is claimed.

## Next actions

1. Obtain explicit approval for the production Vercel protection change and apply only that reviewed property.
2. Confirm actual app content and API 401 responses without any Vercel CLI bypass. Verify authenticated worker JSON and AI-off diagnostics from Supabase.
3. Invoke the private scheduler manually, inspect its HTTP response, then activate the existing five-minute schedule. Observe a real cron run and its HTTP JSON result; record backlog counts and oldest active age.
4. A repository administrator must activate the prepared `.github/rulesets/save-here-main.json`; the connector cannot administer repository rules. The initial release was authorized and merged after manually verifying both required checks with an expected-head SHA.
5. Complete real-session direct item/file privacy tests and physical Android / signed Ad Hoc iPhone checks. Only a test iPhone is confirmed; Mac/Xcode, Apple membership, UDID registration and signing remain unverified. Native sharing has not been declared delivered.
6. Keep AI off. Live AI generation requires its own capped verification before enablement.

No paid plan upgrade or public App Store release was performed.
