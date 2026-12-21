# Three-place prototype (bounded, not a PR)

Patch on main 3ac4e7b6 (`packages/signals/src`), behind `EXP3` / `EXP_S60R`
flags in `core/three.ts`. Acceptance spec: `acceptance.spec.tsx.txt` (copy to
`packages/web/test/`, build signals dev, run one test at a time with `-t`;
the full file can hang on a case).

State at stop (2026-12-21): 13 of 21 pass (main: 12). Passing: E1, E1i, E2m,
E2b, E2x, E2h, E2n, E2o, E4, E4c, E5, two holds a-first. Failing: E2 (spinner),
E2p, E2g, E2g0, E3, E6, two holds b-first, both thread cases.

Stopped because a node reached by both a lane change and a hold change needs
two executions, and each needs its own dependency generation, pending status
and children, not only its own value, membership and flight (which the patch
adds). See the report linked from the thread.
