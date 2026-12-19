# Validation v3: frozen 2026-12-19 (regression material)

Frozen on Ryan's ruling, 12-19 17:01Z. No further implementation.

**Finding.** Validation can reconstruct demand. But a discarded execution's obligations can escape through four channels:

- subscriptions;
- scheduling;
- ownership;
- transaction membership.

These are architectural requirements for the records prototype.

## Files

- `validate-pre-effect-3.patch`: v3 (v1 + mutual exclusion + post-validation reachability walk, validation never lane work). Applies on main d01c7bb9.
- `validate-pre-effect-3-counting.patch`: v3 with walk counters (env `WALKCNT`).
- `v3-lane-wake-trace.patch` and `v3-lane-wake-trace.test.ts.txt`: trace of the #4491 store-form laneSeams wake. Env: `RB=1` rolls back the validation's leaf links; `NP=1` turns off the stagedReaders push while `validatePass` is set.
- `v3-nested-child.test.ts.txt`: nested child built by a voided validation.
  - v3: `child 2 (r:5)` runs, then `child 4 (r:6)`, then `child 2 cleanup`.
  - main: only the landing's child runs.
- `unrelated-leaf.test.ts.txt`: an unrelated leaf of the same projection, flagged by the walk.
- `walk-scale.mjs`: cost of the walk.
- `validate-acceptance.mjs`: pins, 46 cases.

## The #4491 store-form wake

1. The validation pass reads leaf `v`, which the derive overrode in a lane. `laneRead` seats the pass in the verdict lane, and `stagedRead` pushes it onto `stagedReaders`. The pass's link puts the target in `_fam.live`.
2. The landing voids the staged result. The link stays.
3. The derive reads m1's flight. `observeFlight` sees `_fam.live.size !== 0`, so it calls `joinFuture` (T2), routes, and stale-reads. The derive is now held.
4. `r` re-derives, pulls the derive, and is held by T2.
5. `laneSeams` processes the stale entry: `readsHeld` is true and T2 is blocked, so it re-derives `r` on the committed world, and `r:5` is shown.

## Inventory: obligations that survive a discarded or superseded execution

Belong to the execution, but outlive it today:

1. `stagedReaders` entry: core `stagedRead`, verdict `watchVerdict`.
2. `T._reruns` entry plus `REACTIVE_FRAME_READ`. The flag lives on the node, the list on the transaction.
3. `ahead` (#4661), `entered` (#4284), `armed`/`parks` (parked frame flight adoption), `left` (reask).
4. Run owed: `_modified` plus a queued bound runner.
5. Staged `_pendingValue` plus `holdNode`. The slot belongs to the node; the value belongs to one execution.
6. Children it created (born held) and children it parked as zombies (`parkChildren`, `deferredZombies`).
7. Subscriptions it created. These consumers count subscribers without regard to gen:
   - `_fam.live`;
   - `readsHeld`;
   - `linkedTo`;
   - unobserved/auto-dispose;
   - `blockedBy` demand scans.
8. Transaction effects of its reads:
   - `joinFuture`;
   - `queuePendingNode` (`observeFlight`);
   - merges;
   - lane seating (`list`, `l.waits`, `l.over`).
9. Read-time marks:
   - `STAGED_READ`, `LANE_READ`, `JOINED`, `PROBED`, `PROBE_UNANSWERED`, `LANE_DIRTY`;
   - `MISSED_WAKE`;
   - `CONFIG_VERDICT` and `CONFIG_MOUNT_AHEAD`, which are config bits set by a read.
10. `heldTrims`: an unchanged pass's stale tail.

Belong to the node: the committed value, committed links and their subscriptions, the committed frame's children, the shown error, and hold membership created by writes.

## Cancellations made unnecessary by explicit execution identity

- Re-derive bookkeeping:
  - "a later pass clears FRAME_READ";
  - `reruns()` skipping disposed nodes;
  - the #4661 `ahead` strip;
  - v2/v3 mutual exclusion;
  - the v3 `consumes` walk.
- `_modified = false` voids:
  - #3322 in `reruns`;
  - the #3404 child loop;
  - `verdict.ts` 826;
  - the `core.ts:459` abandon.
- Staleness clauses in `laneSeams`:
  - the disposed clause;
  - the rebase splice at `lanes.ts` 1060;
  - the `readsHeld`/`blocked` re-check.

  The `bornInto` and probe clauses decide worlds, so they stay.
- Parked-flight and reask checks: `armed`/`parks` `_parked` and disposed checks, and `left`.
- The `deferredZombies` "park cancels, commit runs survivors" rule.
- The `markLateLinker` workaround.
- `adopted` (#4777).

Already identity-based: `served` (`_depGen`), and positional link trimming (`_gen`).

Not solved by identity alone: item 7. The counting consumers need to know which executions are live. When a display execution and a proposal execution are alive at once, that is membership.
