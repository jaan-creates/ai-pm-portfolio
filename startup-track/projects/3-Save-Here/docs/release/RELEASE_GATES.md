# Activate the required release checks

The JSON at `.github/rulesets/save-here-main.json` is a prepared configuration, **not an active rule**. It targets main and requires `quality` and `ios-build` from the observed GitHub Actions integration (15368), with the branch up to date. It has no bypass actors.

## Administrator activation

1. Finish the remaining release gates in READINESS.md and verify the current PR head is green. Do not merge or deploy solely to activate CI.
2. Download the reviewed JSON from this branch. In repository Settings → Rulesets, import it and confirm main, Active, both exact check names, GitHub Actions as source, and the up-to-date requirement before saving. GitHub documents [JSON import and permissions](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/creating-rulesets-for-a-repository).
3. Read back the ruleset and PR checks; record the rule ID, current head SHA and both successful results in the release record before merging. The connected GitHub App has no administration-write capability, so this step must be performed by a repository administrator.
4. Bootstrap timing matters: these root workflows first arrive on main with this release. Activate immediately before the approved merge, after all other release conditions are met. Existing unrelated PRs based on older main may temporarily wait for these check names; after the release merge, update those branches to main and rerun. Do not leave the rule active indefinitely while the release remains held, and do not bypass failing results.

## Verified workflow behavior

Both workflows trigger for every PR. Their shared detector fails closed on invalid comparison data. `quality` runs the complete Save Here web/database suite for relevant changes. `ios-build` aggregates the unsigned compile result when iOS is affected and otherwise succeeds explicitly.

At `ac3e416`, [quality](https://github.com/jaan-creates/ai-pm-portfolio/actions/runs/47111893034) and [native](https://github.com/jaan-creates/ai-pm-portfolio/actions/runs/47111893118) ran the actual suites successfully; nine scope regression cases also passed. [Probe PR #107](https://github.com/jaan-creates/ai-pm-portfolio/pull/107) changed only an unrelated fixture: both required results passed and expensive work was skipped. The probe was closed unmerged.

## Production sequence

After all release gates and scope decisions are recorded: refresh recovery evidence if needed, merge/promote the reviewed app, verify production worker authentication and AI-off diagnostics, invoke the private scheduler once and inspect its HTTP outcome, then enable the five-minute Supabase Cron and observe a real scheduled HTTP success. Record queued/running/retry/terminal counts and oldest active age. A successful cron SQL execution alone is insufficient.

Keep AI off for the initial pilot as the user requested. Signed Ad Hoc and physical Android checks remain outstanding unless the user explicitly approves a narrower pilot. Do not treat unsigned CI as device evidence.
