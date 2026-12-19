# Execution-records prototype (standalone, not shipping)

Paper design: "Per-hold execution records for render effects that own work", parts 1 to 3. Main at 29ef6d9 for the comparison.

## Run

```
node cases-1.mjs   # Part 1: one effect, holds owning speculative children (21 cases)
node cases-2.mjs   # Parts 2 and 3: lanes, verdicts, S-50, S-51, S-54, S-57, D-33 (15 cases)
node cases-3.mjs   # Ryan's additions (12 cases)
node scale.mjs     # supersession vs independent-hold scaling
V=1 STATS=1 LOG=1 TRACE=1 ONLY=<substring>   # steps, counters, event log, compute trace, one case
```

`cases-*.out` hold the last run (V=1). Main: `main/part1-main.mjs` and `main/scale-main.mjs` run the same scripts on main through `main/main-adapter.mjs`; `main/main.build.mjs` is esbuild of `packages/signals/src/index.ts` with `__DEV__`, `__OBSERVE__`, `__TEST__` false. Outputs: `main-part1.out`, `scale-main.out`, `scale.out`.

## What is built

- Worlds: SCREEN, holds (actions, flush holds, mount roots), lanes (guess lanes, verdict lanes). Merge by union-find; a lane absorbs a hold.
- Render effects: the world of an execution is fixed when it is scheduled (screen, a hold, a lane) and never changed by a read. Executions outside the screen are records keyed (effect, world); kind at run end (owning, waiting, pure). Pure records with a screen execution do not outlive the flush. Landing promotes records; generalized P1 withdraws a record whose effect's new screen execution reads nothing its world owns; a record that read a value the landing changed re-runs in its world.
- Memos: main's semantics. One version, plain held read joins (D-1, D-10), D-25 posture with a last-run predictor and restart, S-51 frame questions owed at the landing (order 1) or parked frame flight adopted at the landing (order 2).
- Guesses (createOptimistic), latest/isPending companions as engine guesses in a verdict lane, guess revert staged as the hold's own write of the truth when its body ends.

## Counters per case

| case | asks | promoted | effect re-derive | memo frame question | memo screen re-derive | restarts | parks | adoptions | records/effect max | live records max | wasted held visits |
|---|---|---|---|---|---|---|---|---|---|---|---|
| own3: display write beside a hold's subtree | 1 | 4 | 0 | 0 | 0 | 0 | 0 | 0 | 2 | 3 | 0 |
| stale3: three display writes while the subtree waits | 1 | 6 | 0 | 0 | 0 | 0 | 0 | 0 | 2 | 3 | 0 |
| conditional creation withdrawn by netting | 1 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 2 | 0 |
| nested ownership: A owns B, both async | 2 | 4 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 3 | 0 |
| cleanup order: superseded speculative child, then the shown branch | 2 | 4 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 3 | 0 |
| asym pin, A first | 2 | 3 | 0 | 0 | 0 | 0 | 0 | 0 | 2 | 4 | 0 |
| asym pin, B first | 2 | 5 | 0 | 0 | 0 | 0 | 0 | 0 | 2 | 4 | 0 |
| asym pin, 50 display writes, A first | 2 | 53 | 0 | 0 | 0 | 0 | 0 | 0 | 3 | 5 | 0 |
| asym pin, 50 display writes, B first | 2 | 55 | 0 | 0 | 0 | 0 | 0 | 0 | 3 | 5 | 0 |
| grouped hidden children, A first | 4 | 6 | 0 | 0 | 0 | 0 | 0 | 0 | 2 | 4 | 1 |
| grouped hidden children, B first | 4 | 6 | 0 | 0 | 0 | 0 | 0 | 0 | 2 | 4 | 1 |
| split hidden children, A first | 2 | 6 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 4 | 0 |
| split hidden children, B first | 2 | 6 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 4 | 0 |
| tag: the retained execution keeps its closure identity | 1 | 4 | 0 | 0 | 0 | 0 | 0 | 0 | 2 | 3 | 0 |
| navigation: second click supersedes the first | 2 | 3 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 3 | 0 |
| two holds: supersede one, withdraw other, dispose owner | 3 | 4 | 0 | 0 | 0 | 0 | 0 | 0 | 2 | 5 | 1 |
| scaling: 40 independent holds, pure effect over async memos | 40 | 41 | 0 | 0 | 0 | 0 | 0 | 0 | 40 | 40 | 780 |
| scaling: 400 independent holds, pure effect over async memos | 400 | 401 | 0 | 0 | 0 | 0 | 0 | 0 | 400 | 400 | 79800 |
| scaling: 400 same-key writes (supersession) | 400 | 3 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 3 | 0 |
| scaling: 20 independent holds, one owning effect | 1540 | 231 | 0 | 0 | 0 | 0 | 0 | 0 | 20 | 130 | 190 |
| scaling: 40 independent holds, one owning effect | 11480 | 861 | 0 | 0 | 0 | 0 | 0 | 0 | 40 | 460 | 780 |
| S-50, probe read first | 0 | 3 | 2 | 1 | 0 | 1 | 0 | 0 | 1 | 2 | 0 |
| S-50, plain read first | 0 | 3 | 2 | 1 | 0 | 1 | 0 | 0 | 1 | 2 | 0 |
| S-51, details declared first (rows 2-4) | 5 | 6 | 4 | 1 | 0 | 0 | 0 | 0 | 1 | 4 | 0 |
| S-51, details declared first, badge(2) before details(3) | 5 | 6 | 4 | 1 | 0 | 0 | 0 | 0 | 1 | 4 | 0 |
| S-51, badge declared first: the frame's question asked at the write, adopted | 5 | 6 | 4 | 0 | 0 | 0 | 1 | 1 | 2 | 5 | 1 |
| S-51, badge declared first, frame answers first | 5 | 6 | 4 | 0 | 0 | 0 | 1 | 2 | 2 | 5 | 1 |
| S-54 | 6 | 7 | 4 | 0 | 0 | 0 | 0 | 2 | 1 | 3 | 0 |
| S-57 case 1 | 4 | 5 | 3 | 0 | 0 | 0 | 0 | 2 | 1 | 3 | 0 |
| S-57 case ′ | 0 | 7 | 2 | 0 | 0 | 0 | 0 | 2 | 1 | 3 | 0 |
| S-57 with ownership, Show memo | 1 | 3 | 1 | 0 | 0 | 0 | 0 | 2 | 1 | 2 | 0 |
| S-57 with ownership, render effect | 1 | 5 | 0 | 0 | 0 | 0 | 0 | 2 | 2 | 3 | 0 |
| optimistic write over a hold (D-33) | 4 | 4 | 2 | 1 | 0 | 0 | 0 | 2 | 2 | 3 | 1 |
| shared verdict readers reveal together; sync write beside them | 2 | 9 | 2 | 0 | 1 | 0 | 0 | 2 | 1 | 4 | 0 |
| two holds and a lane on one effect, A first | 2 | 4 | 0 | 0 | 0 | 0 | 0 | 2 | 3 | 5 | 0 |
| two holds and a lane on one effect, B first | 2 | 6 | 0 | 0 | 0 | 0 | 0 | 2 | 3 | 5 | 0 |
| conditional probe, probes when on, starts probing | 0 | 8 | 1 | 1 | 0 | 0 | 0 | 0 | 1 | 3 | 0 |
| conditional probe, probes when on, starts not probing | 0 | 4 | 3 | 0 | 0 | 0 | 0 | 0 | 1 | 3 | 0 |
| conditional probe, probes when off, starts probing | 0 | 8 | 1 | 1 | 0 | 0 | 0 | 0 | 1 | 3 | 0 |
| conditional probe, probes when off, starts not probing | 0 | 4 | 3 | 0 | 0 | 0 | 0 | 0 | 1 | 3 | 0 |
| child created and cleaned before a restart, probe read first | 0 | 3 | 2 | 1 | 0 | 1 | 0 | 0 | 1 | 2 | 0 |
| child created and cleaned before a restart, plain read first | 0 | 3 | 2 | 1 | 0 | 1 | 0 | 0 | 1 | 2 | 0 |
| #4491 memo form, during | 1 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 1 | 0 |
| #4491 memo form, duringWrite | 4 | 4 | 1 | 2 | 0 | 0 | 1 | 0 | 1 | 2 | 2 |
| #4491 memo form, before | 5 | 4 | 1 | 2 | 0 | 0 | 2 | 0 | 2 | 3 | 2 |
| #4491 memo form, afterLanding | 1 | 4 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 2 | 0 |
| hanging request under continuous display writes | 2 | 456 | 0 | 0 | 0 | 0 | 0 | 0 | 3 | 6 | 0 |
| hanging request under continuous display writes it shows (own3) | 1 | 301 | 0 | 0 | 0 | 0 | 0 | 0 | 2 | 3 | 0 |


`asks` includes priming asks. `effect re-derive` = screen executions re-run by a landing (effects without a record). `memo frame question` = owed S-51 questions asked at a landing.

## Scaling (scale.out, scale-main.out)

| case | N | records asks | main asks | records reads (links) | main reads |
|---|---|---|---|---|---|
| same key, N actions, owning effect | 400 | 400 (one live record, 400 supersessions) | not run | 802 | |
| independent holds, one pure effect over async memos | 100 | 100 | 100 | 348,550 | 5,447 |
| independent holds, one pure effect over async memos | 400 | 400 | 400 | 21,574,200 | 81,797 |
| independent holds, one grouped owning effect | 10 | 220 | 97 | 835 | 210 |
| independent holds, one grouped owning effect | 20 | 1,540 | 392 | 5,970 | 820 |
| independent holds, split effects (one per hold) | 400 | 400 | not run | 1,600 | |

Each landing re-runs every remaining record that read the landed value: ~K^3/6 reads for waiting chain records and ~K^3/6 child creations (asks) for grouped owning records, against main's ~K^2.

## Deviations from the proposal (stop conditions)

1. A memo needs a second execution for S-51 declared badge-first (and #4491): the parked frame run keeps its own value, flight and reads beside the verdict seat, and the landing adopts it. This is main's `_parked`/`adoptParked`, but it is a second value on a memo, and the Part 3 claim "no adoption remains" was wrong.
2. Bookkeeping outside records for displaced memo runs: per-hold `owed` frame questions (S-51), memo zombies (the shown value's children kept while a held re-run is pending), kept committed links on a memo pending elsewhere (needed by S-57 with a Show memo). All three are main's existing memo mechanisms; none is needed for render effects.
3. Three supersession rules on the parked run and verdict seat were needed for #4491 (a write or a joining hold supersedes the parked run; a park triggered inside a merge is already superseded; the landing's question supersedes its own verdict seat).

No effect case needed a read to change the pass's world, no restart outside D-25 posture flips occurred, and no landing rebased a record that read nothing the landing changed.

## Main on the same scripts (main-part1.out)

| case | records | main |
|---|---|---|
| own3 / stale3 | each label write shows; A asked once | label never shows while T holds; A disposed and re-asked on every label write (4 asks for 3 writes) |
| asym, A first | A; T2's record withdrawn (B cleaned) | blank child: A re-asked at the landing, outer shows before inner |
| asym, B first | B, then A | label stays L1 after B lands (T2's B never shows), A asked twice |
| asym, 50 display writes | writes show; 2 asks | writes never show; A asked 51 times |
| grouped hidden children | A or B first, then the other's record rebased (2 extra asks) | blank|blank after the first answer, 3 extra asks |
| split hidden children | as sync, 2 asks | as sync, 2 asks |
| tag | body runs 3, A's execution kept | body runs 4, A recreated |
| navigation | users cleaned at the second click | users kept until posts answers |
| S-50 | rows match (one restart at the flip) | ruled-not-built: shows `m 2 | k 1` after row 2 |
| #4491 memo form | 3 of 4 forms match main's pinned frames; after-landing differs because prototype memos are lazy (out of scope) | pinned |

## Mechanisms eliminated

Versus main, for render effects only: effect staging into `_pendingValue`/CONFIG_HELD at the seam, recency-based `parkChildren` and the #3404 abandon, per-read `frameRead` for effects, landing re-derive of effects with records (promoted instead), `stagedReaders`/FRAME_READ/`blockedBy` link demand (a hold waits on its waiting records). Not eliminated: everything for derivations (verdict park/adopt/reask, landing frame questions, zombies, kept tails, D-25 restart), and landing re-derive of effects that hold no record.

Versus v49 (756be2c3, 2,067 lines; this engine 1,364): per-read world selection and ownership marks for effects (`read` world logic, `own`/`mark`/`marked`, `landingRead`, `outside`, `landsFor`, `pull`), display/proposal adoption (`adoptDisplay`, `adoptProposal`, `sameAsDisplay`, `agrees`, `swapKids`), restarts on consuming another hold, `later` waits and `demanded()` link walks. Kept: D-25 restart for memos and the S-51 park/adopt for memos.

## Discarded executions (cases-4.mjs, audit on every step)

Ryan 12-19 17:01Z: validation v3 showed a discarded execution's obligations escaping through subscriptions, scheduling, ownership and hold membership; these are requirements here. `engine.audit()` runs at every harness step in all four case files and fails the case on any of: a discarded execution (record, replaced screen execution, disposed memo) still subscribed to a source; queued for P1 or run under a discarded owner; a child alive or cleanup pending; still a member of a world or the effect's record; a landed world keeping records; an open request owned by a disposed memo; a callback run under a discarded or unpromoted execution.

The audit found two leaks, both fixed in the general mechanism: merged-away worlds kept their node and owed sets, and a memo's zombie children (kept for the shown value) still re-ran in the world that displaced them and asked a duplicate request (now they do no work in that world). v3's nested-child probe ported: only the landing's child runs, with r:6, as on main.

## Discarded executions: what stops, what cannot be undone (cases-5.mjs)

71e5184e ported exactly (#4491 memo form, duringWrite, the reader making a child effect after it reads m1). Four r executions: 1 (F3, waited) discarded; 2 (F4, read m1 = 4, built child 2) discarded; 3 (F4, waited) discarded; 4 (F4, read 6, built child 4) promoted. Only child 4 runs, with r:6, as on main. Child 2 was built from an answer the parent never published; it was disposed with its parent's record and never committed.

What a dropped record stops contributing (each case audited at every step):
- demand: a hold waits only on its waiting records; dropping one releases the hold (the netting case lands y at once);
- queued callbacks: callbacks run only at promotion; a record queued for re-run or P1 and then dropped runs nothing, its children's cleanups run once;
- lane scheduling: a superseded record in a guess lane does not hold the reveal;
- entanglement: an effect's records never merge holds.

What dropping a record cannot undo:
1. Requests it caused were sent (aborted, still issued).
2. Bodies it ran (component bodies, child constructions) ran; only cleanup answers them.
3. Memo work it pulled in its world stays: a child memo born in the record's world that plainly reads another hold's value joins that hold (D-1, D-10). The merge outlives the record: in the "not undone" case T2's unrelated write z stays held until T1's answer although the record that caused the merge is gone. This also changes the record's own world mid-run (through its owned memo, not its own read).
4. Landings and reveals its withdrawal allowed have happened (correctly, but irreversibly).

## Eliminated vs relocated

Eliminated (no counterpart in the prototype): per-read frame checks for effects (FRAME_READ clause, frameRead join-vs-stale), the #3404 abandon and recency parkChildren for effects, the stagedReaders lane wake (v3's escape path), and from v49 per-read world selection and ownership marks, restarts on consuming another hold, display/proposal adoption for effects.

Relocated into execution management (same job, new owner): effect staging into _pendingValue/CONFIG_HELD (record value + promotion); blockedBy link demand and v49's demanded walks (waiting records per world); landing re-derive of effects (promotion, P1 withdraw, and rebase, which is a re-derive in the record's world); zombie and cleanup deferral for effects' children (record ownership); stale-reader registration (register on screen executions).

Unchanged for derivations: verdict park/adopt/reask, owed frame questions, zombies, kept tails, D-25 restart, D-9/D-10 merges.
