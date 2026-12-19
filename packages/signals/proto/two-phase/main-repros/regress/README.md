# Single-hold render-effect regressions

Frozen 2026-12-19 when the staging experiment stopped (stage branch `d7910587`).
The cases use only the public API, so they run against any build:

    node regress/run.mjs <engine bundle.js>

`cases.txt` lists the scripts in `../` with their arguments; `golden/` holds
the expected screens. Asserted: screens, asks, run histories, final cleanups,
bounded links. Not asserted: when a cleanup runs mid-sequence, exact link and
compute counts (cleanup ordering was never re-pinned).

| Case | What it pins |
| --- | --- |
| own3m | unrelated write updates the display; the proposal's child and flight survive (D-3, S-4) |
| stale, stale2 | a write that stales the proposal re-asks before readiness, display not blocked |
| stale3 | same, with the old answer and the stale write in one tick, both orders |
| pend | a pending proposal keeps its reads across display runs, split and grouped |
| late | readers with no proposal served the screen mid-hold re-run at publication |
| bound | 200 proposals leave a bounded number of links |

`pending-proposal-membership.test.ts` is the vitest form of `pend` and `late`
(from the stage branch; imports `../src/index.js` of a signals checkout).
On main `80303fe5`, 11 of the 22 cases fail.
