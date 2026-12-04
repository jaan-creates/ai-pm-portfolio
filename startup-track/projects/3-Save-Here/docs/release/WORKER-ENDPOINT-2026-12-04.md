# Canonical production worker endpoint

The web fixes from PR #108 are live at https://save-here.vercel.app/ on merge commit 1c075240b7a1a67ad0f6facb4401fe4c5340943e. The owner approved the physical-iPhone preview check. Required quality and iOS gates passed on ab972ec before merge. Production now records the title migration 20261204025014; five oversized titles were archived and shortened, with zero oversized titles remaining.

The production canonical domain returns actual app JSON without Vercel credentials; the generated team domain redirects to Vercel SSO. The existing scheduler strictly allowed only that older generated domain. This follow-up migration replaces its allowlisted destination with https://save-here.vercel.app/api/jobs/process and updates only the named Vault URL when present. It does not read or return Vault values, change the worker secret, alter Vercel protection, or activate Cron.

The scheduler remains private, requires a bearer secret of at least 32 characters and rejects arbitrary destinations before sending a request. Local SQL regressions cover those restrictions. The app release stays invite-only and AI stays disabled.

Before applying this follow-up, require clean local reset/SQL tests, current-head CI and a production dry-run proposing only 20261204080416. Then verify authenticated worker JSON through pg_net, inspect the remaining queue, and enable the existing five-minute schedule only after success. A cron SQL success alone is not HTTP success evidence.

Fresh ignored production recovery exports were captured before the title migration. SHA256: public schema A7685478821089C75934FEFEF9D88A7DD568AA5F8D3F650F233CDB8A4E938BA6; public data FA1973D67CF6819460AD6AB8716C19C75FF02A2BE8400D4D16C07816A4D15FA9. These latest exports were not independently restored; the earlier restore rehearsal is recorded separately. Data restores require handling the existing circular items/assets foreign keys. Asset bytes and Auth data were not modified by these migrations.

Leaked-password protection remains a paid-plan warning; password/magic-link/OTP sign-in is disabled for this Google-only pilot. Native iPhone distribution and physical Android share testing are separate from these web fixes. No paid upgrade or production protection change is included.
