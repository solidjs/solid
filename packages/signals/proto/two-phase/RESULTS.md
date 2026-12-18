# Two-phase prototype: results (12-15)

## v20 (serialize landing propagation, not readers; reviewer 20:23Z)
v19 arbitrated at `prepare()`'s immediate verdict readers. With the verdicts
extracted (`px = isPending(x)`, `py = isPending(y)`, `pair = px + py`) the two
propagations met at `pair`, their origins cancelled, and `pair` stayed
`true true` for good. v19's reader check in `prepare()` is deleted.
- One ready landing starts propagating per round (`L`, scheduler-level, like
  `F`/`G`): a ready hold seen after another started this round stays open for
  the next round. Disjoint holds still land independently (one round apart);
  a hold waiting on its own question holds nothing back.
- Where the propagating landing reaches a node that holds another landing's
  unfinished result (`pvia` of another hold), it does not drop that result:
  it waits there (`open` + an entry in `later`) and continues at that node
  after that result has landed or gone, again one landing per round. The
  graph decides where landings meet; nothing is predicted.
- Third D-10 site (the commit step's dropped-input fixpoint) now also skips a
  landing's result, like the two in `pChange` (v18). Without it two landings
  that met at a chain merged and deadlocked.
- Tests: extracted verdict memos meeting below (memo and async reader, both
  end orders); three holds meeting two levels below (memo and async); a
  disjoint landing is not held back by another's outstanding question.
- Size: engine 5,575 B br (+30 vs v19), base 3,429 (flat).

## v19 (simultaneous landings; reviewer 18:42Z)
- `current()`: a source's landing time (`vt`) no longer makes an `isPending`
  link stale (reviewer's change). A value's commit is not a change of its
  pending observation; the verdict checks handle that. v18's KNOWN gap (the
  landing re-asking committed b:false / two:false) is now a passing check.
- Two holds sharing a verdict reader (`${isPending(x)} ${isPending(y)}`),
  both ended in one tick, overflowed the stack: both landings queued the
  reader, the two origins cancelled (`via` = none), it ran for neither, and
  both queued it again. Now ready landings propagate one after another
  through the same scheduler: `prepare(g)` does not queue a reader that is
  already queued for another landing or holds another landing's result; that
  hold stays open without revisiting, and continues in the commit step after
  a landing commits. No new state: the check reads `via`, `pvia` and the
  queue bit. A reader carries one origin at a time.
- Consequence: the second landing waits for the first landing's work in the
  shared reader (an async reader's first landing question must answer before
  the second landing re-derives it). Holds that share no verdict reader are
  unaffected.
- Tests: two holds (memo and async reader, both end orders), three holds
  (memo and async); each landing asks its question once, nothing torn.
- Size: engine 5,545 B br (+55 vs v18), base 3,429 (flat).

## v18 (one landing origin through propagation; reviewer 17:47Z)
v17 marked only the pass the landing invoked directly (`probe`); a memo
downstream of it computed for the landing but kept no origin, so with the
chain `pm = isPending(s)`, `r = \`${pm()} ${u()}\`` built BEFORE the action, a
write to u joined the landing (r showed `true 0`, a u-only effect was blocked).
Graphs built during the landing passed, which is why v17's tests missed it.
- `probe` is gone. A ready hold queues its verdict readers with an ordinary
  `p1(reader, hold)`: the same `via` every frame pass carries.
- A result's origin is decided by what the pass read, the same rule at every
  depth: a pass is the landing's when it reads a verdict as that landing turns
  it (its hold is `via` and the screen shows it pending) or reads a result that
  is already the landing's (`pvia` = `via`). Then it lands with `via` and keeps
  `pvia`. `landsFor` makes a pass reached by the landing run instead of
  counting as current. State: `via` (transient) and `pvia` (origin of a staged
  result), nothing else; `ctx.landing` lives only for one run.
- The two D-10 entanglement sites (a written source's committed reader with a
  hold, and a kept input) skip a reader whose staged result is a landing's:
  that reader starts over for the write instead of merging the write into the
  landing. Ordinary proposals still entangle.
- Tests: every landing-window test runs twice, graph built before the action
  and during the landing: unrelated write (memo r + u-only effect), verdict
  memo vs direct read, chain pm -> r -> rr, memo vs direct `[isPending, u]`,
  second badge. All pass in both forms.
- Known gap, printed as KNOWN (also on v17): a second badge on screen before
  the action makes the landing overtake an unrevealed verdict; the landing then
  re-asks b:false and two:false although their answers are committed (screen
  stays untorn). Cause: `current()` treats the source's landing time as a change
  for an `isPending` link though the committed verdict never moved.
- Size: engine 5,490 B br (+66 vs v17), base 3,429 (-6: probe gone).

## v17 (posture by the propagation that reached a pass; reviewer 17:39Z)
v16's landing window still blocked unrelated writes and mounted memos (a
landing can wait arbitrarily long). The `landing` read rule is gone. A
frame pass now carries `via`: the hold whose change reached it (set when it
is queued, none if two different holds reached it; base keeps a plain p1).
- A frame read of `isPending(x)` returns false only in a pass running FOR
  x's hold (via = x's hold); every other pass reads the verdict the screen
  shows. It joins nothing either way (D-25).
- A ready hold runs a pass for its landing (via = the hold) for each reader
  of a verdict it turns back that is not already its work, including
  readers with a question out (that question read the screen's verdict).
  The result is the landing's: a question makes the landing wait (F-1); a
  sync value re-derives its own readers for the landing (memo chains).
  `pvia` marks such a result; a pass reached by another hold neither sees
  nor adopts it and starts over, so an unrelated write is never held.
- When the screen's verdict changes (its lane lands), frame readers that ran
  for no hold of that verdict re-derive (they read the screen's verdict).
- The landing re-check for `isPending` readers is gone (frame passes no
  longer read the landed verdict ahead of the hold).
- New tests: during the landing an unrelated write updates at once (direct
  memo and a memo chain pm -> r -> rr), a mounted verdict memo agrees with
  the direct read; second badge in both answer orders (two:true asked once;
  in one order the landing overtakes its reveal).
- Size: engine 5,424 B br (+142 vs v16), base 3,435 (+26: p1/run plumbing).

## v16 (a verdict read joins nothing; the landing propagates the change; reviewer 16:02Z)
v15's rule (a frame read of `isPending(x)` joins x's hold) is reverted: a
verdict is an observation of a hold, not a dependency on its completion
(D-25, F-6). Both v15 re-pins restored. New test: one hold on s, a memo
`${isPending(A)} ${u()}`, an ordinary write to u: an effect reading only u
updates at once and r shows `true 1` (v15 held u).
- Kept from v15: the equal-answer fix (`told`).
- Dropped from v15: the reveal-time frame re-derive, the display pass for
  new nodes, `adoptProposal` (none needed once reads stopped joining).
- The landing propagates the proposed verdict: when a hold is ready it is
  marked `landing` (a state of the hold, not a notification flag). From then
  on (1) readers whose committed computation read a revealed `true` (`cp`)
  re-derive in its frame, and (2) any frame read of a verdict that hold turns
  back joins it, so a reader mounted while the landing waits is found by its
  own read. Before the landing starts, frame reads of verdicts join nothing.
- Second badge mounted during the landing: `0 true B2t` then `1 false B2f`.
  A reveal that the landing overtakes: the hold lands with the reader's
  committed value for false; nothing torn.
- Size: engine 5,282 B br (+33 vs v14, -71 vs v15), base 3,409.

## v15 (the verdict's proposed change is a frame input; reviewer 15:48Z)
- Equal async answer: `settle` now tells verdict readers when the verdict
  flips even if the answer equals the old value (F-9, D-23). Direct, memo,
  mounted, unheld and held forms all clear (6 tests).
- `tellVerdicts` and its once-per-hold flag are deleted. Instead:
  - A frame pass reading `isPending(x)` reads the verdict as x's hold lands it
    (false) and joins that hold, as a plain read of a staged value does. A
    reader mounted while the hold is landing is found by its own read.
  - When a verdict is revealed true (`cp` turns true), its frame value
    (false) now differs from the committed one: readers with no frame of
    their own get a frame pass, in that hold. Ordinary input change.
  - A node with no value yet that read an observation ahead also gets a
    display pass (new mounts).
  - `adoptProposal`: when the display would read exactly what the frame read
    and a verdict it read is being revealed, the display takes the frame's
    result or flight on the verdict's lane (mirror of adoptDisplay; `pFlight`
    is now the frame's flight either way). Without it the badge asked
    `bfalse` twice.
- Second badge mounted while the first badge's landing request is out:
  `0 true B2t`, then `1 false B2f`; never torn.
- Two re-pins, both consequences of the verdict joining the frame:
  1. accept "landing re-check": r = `[isPending(s2), u()]` now entangles t
     with t2 (t waits for t2, as `s2() + u()` would). Was: t lands, r shows
     `true 1`.
  2. pending "new mount": a memo created during the hold that reads
     isPending waits with the hold and the verdict's lane, like a memo over
     a held plain value; an effect reading it directly shows the committed
     verdict at once.
- Size: engine 5,353 B br (+104 vs v14), base 3,416 (+7). Bench noise.

## v14 (source-side observation invalidation; reviewer 12:51Z)
Harness: every outstanding request for a key is answered with its own value
(`v`, `v#2`, ...) and `answerOne` answers only the oldest, so mixed flights
show on screen. invalidation.test.js 25 checks; DUP count across all suites 0.
- The source tells an observation's readers only when that observation
  changed. latest() readers: the caller says whether the newest value moved
  (a flight starting or dropping does not). isPending() readers: the live
  verdict flipped against `pl`, one more source bit (the verdict last told).
  No per-reader state. `fetch(isPending(s))` over held writes 0->1->2->3 asks
  `false, true` in the direct and memo forms alike (v13 direct: false, true,
  true, true; answering the first true revealed nothing). `fetch(latest(M))`
  while M re-asks: R asks nothing until latest(M) moves (v13 direct re-asked
  r1 per re-ask).
- Landing tear (both forms, pre-existing): after the verdict's lane landed
  B(true), the hold landed `false` beside it and re-asked afterwards. A hold
  about to land with a member whose revealed verdict (`cp`) turns back first
  re-derives that member's verdict readers in its own frame (one pass per
  hold, `tellVerdicts`), so it lands with `false B(false)` (F-1).
- Checkout A->B->A (reviewer: 20 then 21, commit 20): the frame adopted the
  display flight, then the display re-ran (its plain input went 2->3->2) and
  replaced it. A display pass is skipped when the frame took its flight and
  it would ask the same question (`pFlight` = the flight the frame adopted,
  the node's own state). One t:2 request, screen and commit agree.
- Size: engine 5,249 B br (+163 vs v13), base 3,409 (+12). Bench noise.

## v13 (each observation its own lane, staged before propagation; reviewer 12:42Z)
- Shared face split: `face` reveals latest(), `pface` reveals isPending().
  Extended S-54 (`latest(left)` beside `left()` and `isPending(left)`): after
  left answers the row shows `1 2 true` (latest advances, value and pending
  wait for right, D-23); a new mount shows `2 true`.
- The retrospective `verdicts()` check is gone. `stageVerdict(n)` runs at the
  top of pChange/dChange, before any reader is queued, so a reader that asks
  on the verdict joins its lane in its first pass. Derivability history X now
  asks `m1, btrue` (v12: `m1, btrue, btrue`).
- harness.js now reports an answer that resolves several outstanding
  requests for one key (`DUP`) and counts them in the summary. Across all
  suites one remains, pre-existing (adversarial "display input changed and
  changed back in one flush": t:2 asked by the first guess, superseded by
  qty 3, asked again when it returns to 2). Pair history Y also re-asks
  `btrue` after the verdict went false and back without a reveal: the same
  changed-and-back family (a display pass that read a verdict re-runs; no
  record of what it read). Not fixed.
- Size: engine 5,086 B br, flat vs v12. Base unchanged.

## v12 (isPending as a committed observation, Ryan 12:22Z)
Not derivable: `pending.test.js` builds two histories that leave the async
memo M in the same hold and lane state (v, pv, pPend, pQuiet, hold, dv,
dPend, face, lv all equal); in one the screen must still show `false`
(never revealed, waits for the badge that reads it, D-23), in the other
`true` (revealed earlier; the false in between never showed). So one bit is
added: `cp`, the verdict `isPending()` last revealed, beside `lv`.
- Screen reads of `isPending(n)` return `cp` while `n.face` is out, else the
  live verdict. Display passes read the live verdict and join the face.
- A watched node whose verdict moved and has no face gets one: a new lane
  when it turned pending (only readers that ask on it can hold it back,
  S-51), the node's own lane when it turned settled (the answer shows with
  the value that carries it, S-54 row 2). Its display readers re-run in
  that lane. One check after phase 2; no new scheduler.
- The face lands: `cp` takes the live verdict, effects re-run. A hold or
  lane landing commits `cp` with the value. The immediate effect re-run on a
  pending change is gone.
- Same face for latest and isPending: one pointer, two committed values.
- Found on the way (pre-existing in v11): a lane landing left a node with no
  hold carrying a stale proposal mirror (S-54 final total stuck at 5);
  the D-10 fixpoint entangled a guessed slot's inert truth.
Tests: pending.test.js 34 (S-51 rows, memo form, unrelated wakes, new mounts
before and after the reveal and through a memo; S-54 rows, wake, mount, no
flicker; the derivability pair). All other suites green.
Size: engine +175 B br over v11 (same measure), base +7.

## v11 (one committed observation for every reader)
Reviewer 12:12Z: v10's mount rule let a mounted reader go backwards (2 then
1 on an unrelated write) and a transparent memo defeated it. Removed: every
screen reader, new or existing, sees latest()'s committed value until its
lane lands; mounts reveal with the lane. S-30 passes verbatim again ("Late
0"); R5 covers a mount through a memo plus an unrelated write (never
backwards, never torn). The 12-12 "newest at once in new mounts" reading is
not used: it needs per-reader state to stay monotonic.

## v10 (latest()'s committed value; mounts per 12-10/12-12)
Ryan 12:06Z: take the position that makes most sense within the reviewer's
constraints. Position: `latest(s)` is an observation with its own lifecycle
(Ryan 12-09: "like a different node"). A landed lane commits that
observation; `lv` is its committed value, kept on the original node only
while it differs from `v` (no companion node, no extra scheduling).
`isPending` needs no slot (hold state gives it).
- An effect already on screen reads latest()'s committed value: an
  unrelated sync write re-runs it at once (D-3) as `1 r(1) u1`.
- A new mount follows 12-10/12-12: reading only `latest(s)` it shows the
  newest at once (`2`; supersedes S-30 row 2's "Late 0"); reading the newest
  beside something its lane still asks, it waits and appears with the lane
  (`2 r(2)`).

## v9 (S-30 restored; one revealed-latest slot, pending Ryan's ruling)
v7 broke S-30 (reviewer 11:51Z): new mounts showed `2 r(1)` and unrelated
writes were held (sharing an effect is not sharing a derivation, D-3).
Reverted the effect suppression (`joinFaces`). The revealed value lives in
one node slot, `lv`: the value `latest()` last revealed, set when the face
lane lands and cleared when it equals the committed value. Effects and new
mounts read `latest()` as `lv` (else committed) while a face lane is out.
Argument that some slot is required: in 0 -> 1 -> 2 the screen shows two
values for s (plain 0, latest 1); 1 is neither committed, staged (2), nor
the display view's value (display reads of latest already see 2), and a new
mount must show it (S-30). Tests: S-30 verbatim and R5 in review.test.js.

## v8.1
A hold that postpones its landing to end its guesses is revisited next
round even when propagation queued nothing (a guess with only a direct
render-effect reader, or none, reverts without an extra flush).
Known conflict: S-30 (a latest() reader mounted mid-hold shows what is on
screen; a sync write re-running a latest() reader publishes at once) vs v7
(mounts show the newest; such writes join the lane).

## v8 (guesses end with their hold, not with an action)
Ryan 11:37Z: "Still making actions special?" Yes: v5/v6 ended guesses in
`action.end()` and kept a per-guess set of action bodies. Both removed. A
guess is a held write and ends when its hold lands: a hold with nothing open
or pending first turns its guessed slots' truths into ordinary proposals
(`endGuesses` in the commit step); their readers re-derive in the same flush,
and the hold lands with them. Two actions guessing one slot are one merged
hold, so the guess lasts until both are done without tracking either.
Actions are now only what ties a hold open. All suites green.

## v7 (face without a stored value)
`face` is now only a pointer to the lane that reveals the node's newest value
to `latest()` readers. The stored `shown` value is gone. What replaced it:
- An effect keeps showing its last output (which every effect already has)
  because it does not re-run while the lane is out: a change that would
  re-run an effect observing such a face joins that lane (S-57's rule,
  applied to effects). When the lane lands, its `latest()` effects re-run and
  compare their output.
- Effects read `latest()` as the newest value; a new mount shows the newest
  at once (engine guess = optimistic write, ruled 12-12).
- `R5` in review.test.js: 0 -> 1 -> 2 with the first lane revealed and the
  second out: screen keeps `1 r(1)`, an unrelated wake of that effect waits
  with the lane, `2 r(2) u1` lands together, no stored shown value.
Size: engine 4,900 B br (optimism +1,557, -10).

## v6 (lifecycle, after the 11:29Z review)
- A group waits on executions, not nodes: `pending` holds one key per
  outstanding question (`wait`/`unwait`, the node keeps its current key per
  view). An obsolete answer can no longer release the current question's
  wait. When a node's frame pass joins the node's own lane, the frame's
  question is the lane's: the display flight is superseded. S-57 with the
  superseded `6` answered first: nothing shows, nothing re-asks, `5 10 16`
  together.
- A guess ends when the last action body that guessed it returns (D-33,
  D-34): the guessed node keeps the set of action bodies that guessed it
  (lifecycle, not a value). Two actions guess 5 then 8; ending the first
  keeps `8`, ending the second asks the revert.
Size: base 3,343 B br (+49: execution keys are base), engine 4,910 B
(optimism +1,567, +49).

## v5 checkpoint (after the 11:20Z review)
- Disposal (D-9): `dispose` unlinks the committed record (`rec`) and leaves
  its lane. `R2c` in review.test.js: disposing the three-relationship reader
  mid-hold leaves nothing on `a`, and an independent write commits at once.
- `csubs` is created on first use (null on every node until a committed link
  loses its live pass); the commit-step fixpoint runs only when a hold is
  open or the flush's own group is not ready. Sync still pays: `pChange`
  checks `csubs`, `unlinkAll` tests it, and the fixpoint walks `ran` whenever
  any hold is open.
- S-57 (`s57.test.js`, case 1 and case ′) passes. Changes:
  - A guessed slot is inert in the frame: a frame pass reads it as shown
    (the guess), and while its lane still carries it the pass waits with that
    lane. So an ordinary write that reaches the guess's derivation joins the
    LANE (S-57 case 1: one ask, label(5,10); `5 10 16` reveals together),
    and with the lane landed a later hold combines with the shown guess
    (case ′: `11 2 14`).
  - When an action's body ends, each guess it made ends: its truth becomes
    an ordinary proposal, so the revert waits for its derivations (`1 10 12`,
    never `1 10 16`).
  - A guess settling to the value frame readers saw (the guess) is no
    change for them (confirming refresh asks nothing).
  - One landing time per group per flush round, shared by the frame and lane
    landings of a merged group.
  - The v4 tax re-pin is reverted: the tax write joins the lane, the display
    re-asks t:2:5, and the frame adopts it (S-57).
Size: base 3,294 B br, engine 4,812 B (optimism +1,518).

## v4 (committed dependencies entangle, after the 11:09Z review)
Rule: the committed computation's links keep the committed frame atomic until
a pass replaces it. They take part in entanglement, not execution.
- Same-flush abandonment (S-12 with both writes in one flush, either order):
  the commit step first merges, for every held pass that dropped committed
  inputs this flush (`prev`), the groups of those inputs' proposals into its
  hold (fixpoint, since merging can make another group unready).
- Committed links no live pass holds (a display pass replaced `deps`, a held
  pass parked): kept in a third set per source, `csubs`, only while the node
  is diverged. A proposal on such a source merges into the reader's hold, or
  re-derives the committed frame when the reader has no hold (D-10). Ahead
  observations (`latest`/`isPending` links) never entangle the frame.
  No field on sync links; sync passes never touch `csubs`.
- The reviewer's original three-relationship memo (`R2b` in review.test.js,
  plain `a()`): `a1` never shows beside `r(a0)`, nothing asks for `a`, the
  lane still shows `r(b0)` with `a0`, and `a1 r(c0)` lands together.
- Re-pinned: adversarial "unrelated input" (tax) is not unrelated: `total`'s
  committed frame read tax and the action's hold will replace it, so the tax
  write joins that hold. The frame then asks t:2:5 and does not adopt the
  stale t:2:0 flight.
- This reverses my earlier R2 position (zero executions was fine, but a
  write must still entangle; a stale-check after the commit is too late).
Size: base 3,220 B br (+156), engine 4,630 B (optimism +1,410). Bench this
round was dominated by machine noise (main itself varied by up to 50%).

## v3 (base first, after the 10:59Z review)
Base reproductions (`base-review.test.js`, 14 checks, both builds green):
- S-12 verbatim and its render-effect arm; plain `a()` committed input
  written during a hold. Fix: a write that reaches a held node through a kept
  (committed) link merges its group into that node's hold in `pChange`,
  before the commit step. No pass: the held proposal did not read the input.
  This re-pins two counts (base D-10 test: `sel` 0 passes and no `b1 b0`
  tear; worked example `selected` 4 passes, not 5).
- Zombies with child memos, and an outgoing child memo that would return an
  unresolved promise. Fix: real deferral. A pass whose owner may replace it in
  this flush (owner effect with a proposed input, or owner memo whose frame
  pass this flush dropped it) goes on a deferred list. After the commit step,
  children of a held owner run (zombies update); after effects, survivors
  run; replaced ones are disposed without running, so an outgoing async child
  never blocks its replacement.
- Also: pull (a pass reading a node at or above its height settles it
  first), re-queue when a source changes after the pass read it, `equals`
  (signals and memos), `createRoot`, `onCleanup` (owned like a child).

Ported existing tests (adapter in `ported/`): graph 100%, propagation-
isolation, recompute-missed-wake, held-conditional-memo, held-frame-
dependencies, getOwner all pass. Sync failures left are features the
prototype does not have: lazy/unobserved memos (3 createMemo + 1 untrack),
writable memos (2 + #4991), unobserved callbacks (2), error boundary (1).
Not counted: async/refresh/boundary tests in createMemo and the user-effect
suite in createEffect (no user effects in the prototype).

Cost: base 3,064 B br (+399 over v2: deferral, pull, equals, root, cleanup),
engine 4,471 B (optimism +1,407). Sync (us/iter, main / base / engine):
chain100 26 / 69 / 89, fan100 46 / 121 / 152, diamond20 9 / 24 / 25,
branch20 31 / 263 / 282. Zombie deferral roughly 1.6x'd the base's
branch20. The prototype base is far from main's speed; it is evidence for
semantics, not performance.

Open: the `face` slot (shown value of latest) is outside the agreed value
model; plan is to fold it into `dv` (the shown-ahead slot) with the lane
carrying the next value, after the base.

## v2 (after the reviewer's four reproductions)
All green: accept 84, adversarial 46, review 18, base 9 (both builds).

Structure changes asked for:
- One bucketed height queue with phase bits (bit 1 frame, bit 2 display),
  heights from deps and from the owner (children after their owner). One
  `pass(n, view)` replaces `execP`/`execD`.

Each reproduction and what fixed it:
- R1 inline latest tear: a watched source's newest value is staged as a
  per-node face `{shown, lane}`. Effects read `shown` until that lane lands;
  a pass that reads `latest` joins the lane; a hold is not ready while a
  member's face lane still has flights for nodes outside the hold. Inline and
  extracted now behave the same: requests `1`, screen `0 r0 -> 1 r1`. This is
  one node slot (the "shown-ahead" slot from the five-case analysis), not a
  per-link value.
- R2 committed-only write: kept as is. `rec` is only the committed
  computation's record for the CHECK when a view drops back. A write through
  it cannot change either live pass, so zero executions is right; the netting
  test shows the stale committed question is caught (asks a1 once).
- R3 memo pending stuck after netting: the CHECK now also needs `cclean`, set
  when the committed computation read no diverged source through `latest` or
  `isPending`. Plain reads stay clean because they join the group that lands
  what they read.
- R4 zombies: children ordered after their owner; a pass with no children
  still replaces the old ones; effects adopt their children.

Bugs found while restructuring (fixed):
- A group merged as both a hold and a lane: dropping one view, or landing the
  lane, removed the node from the other role. Both now keep it.
- A landed lane sets `ct` of its members to the landing time, so the CHECK
  sees them current; without it the checkout asked total:2 again.

Cost:
- minified+brotli: base 2,665 B (+301 over v1: queue, owner order, child
  swap), base+optimism 4,075 B (optimism +1,410, was +1,164).
- Sync bench (us/iter, 3 rounds): main's real bundle chain100 26, fan100 46,
  diamond20 10, branch20 32. Prototype base 66 / 102 / 21 / 162; prototype
  with optimism 75 / 103 / 25 / 190. The prototype's data structures (Sets of
  link objects, fresh arrays per pass) are 2-5x slower than main, so only the
  optimism-vs-base delta means anything: about 0-20% on sync, from per-read
  divergence checks and the CHECK's per-link view tests. Not established that
  a real engine gets this to zero.


All acceptance cases pass: 84 checks in `accept.test.js` (parity x3 forms,
case 1 both answer orders, case 5 superseding + netting, case 2
discriminator, case 4 x3 shapes, case 3 checkout, worked example, variant 1
(latest(b)), variant 2 (enabled committed, B holds a), simultaneous writes x4
(both orders, unheld and held enabled), landing re-check, zombies). Base
semantics (`base.test.js`) pass on both builds.

## Size and sync
- minified+brotli: base 2,364 B, base+optimism 3,528 B (+1,164 B). Prototype
  code, not tuned; the ratio is the useful number.
- Sync bench (chain100, fan100, diamond, branch; 5 rounds each build): run to
  run noise of about 25% with no direction. Sync code paths only add checks of
  `l.obs` / `n.watched` / `n.readsAhead`, all false in a sync app.
- Ordinary sync links carry no extra field: `obs` is set only on links made by
  `latest()` / `isPending()`.

## The three holes
1. Two dependency sets are enough: `deps` (what produced the displayed value,
   in `src.subs`) and `pdeps` (what produces the proposal, in `src.psubs`,
   only while diverged). A held pass parks the committed links as the display
   set at the commit step (D-10), like zombies park children. A display pass
   on an undiverged node moves its committed links to the proposal role. No
   third set was needed.
2. Adoption by equality: variant 2 needs nothing. A reader of `latest(a)`
   alone is undiverged: its one pass is both views and commits; B's landing
   leaves `newest(a)` unchanged, so nothing re-runs and nothing is re-asked.
   The checkout needs more (see additions).
3. No hold flag on the reader. Phase 1 decides from the link's role and
   observation only; whether the node ends up held is known after the commit
   step, and phase 2 starts from marks collected during phase 1. Both write
   orders give identical asks, screens and compute counts.

## What optimism adds (each with the case that fails without it)
- Display view: `dv` + lane, `dPend`/`dq` per node; `latest`/`isPending`
  observations on links; phase 2 (`execD`, `answerD`, `landLane`).
- `agrees(n)`: skip a display pass when the proposal read nothing whose two
  views differ (the display value is the proposal's). Without it variant 2
  asks fetch(a1) twice.
- `adoptDisplay(n)`: a proposal pass whose inputs currently have equal values
  in both views takes the display's flight instead of asking. Without it the
  checkout asks total:2 again at the landing after the refresh confirms the
  guess. Compares current values of the node's inputs across views; no stored
  record.
- Landing re-check: a landed pass that read `isPending` of a hold still out
  is marked for phase 2. Without it `[isPending(s2), u()]` shows `false 1`
  while s2 is still held.
- A planned convergence sweep for frozen proposals was not needed by any case
  and was deleted.
- None of served / confirmed / owed / taken / lent / companion nodes /
  channel endpoints.

## Semantic choices to review
- F-1 inside the lane: a `latest()` view waits for async derived from it in
  the same lane (variant 1: `selected` shows b1 together with r(b1)).
- Simultaneous unheld writes: the flush holds on r(b0), and `latest(a)` reads
  ahead of that hold, so the lane asks a1 too (F-6, D-22). My first
  expectation (b0 only) was wrong.
- Case 4 `latest(x) + y()` effect: A's landing re-runs nothing.
- Worked example: `selected` runs 5 times (step 3 is the D-10 re-derive).

## Limits
Arrays and fresh link lists per pass (a real engine needs the positional
equivalent of parking); no boundaries, stores, hydration, errors; holds wait
on every flight they stage (no reader-based release); latest/isPending take an
accessor, not a thunk; effects are leaves (D-3).

## v21: display-ahead posture through extraction and changing dependencies (C2, C3)

The assessment of v20 against main's tests (assess/) found two failure groups
about posture. Both are fixed by one invariant, stated over the graph's state,
with no per-reader history and no new scheduling phase:

**A pass reads ahead when it reads an ahead observation, or a node that reads
ahead. A pass that reads ahead reads a held value plainly as the screen shows
it, unless it runs for that hold. A proposal that read only ahead is the
lane's display, not a hold.**

What implements it:
- `laneWork(n)`: a proposal whose group is a lane (its pass read only ahead).
  Readers read it as the lane's display in both views, so it never entangles
  a hold (frame read, D-10 fixpoint), it lands with its lane (`landLane`), and
  it has no display pass of its own. Its change queues its readers' display
  passes. `current()` sees it as diverged on the display.
- `runsFor(h)`: the hold a frame pass runs for is the one whose change reached
  it (`via`, or a source of its committed computation that hold changed since),
  or the one its own proposal is in.
- A frame pass that reads a held value plainly and then reads ahead for the
  first time starts over (`RESTART`, thrown like NotReady) so both plain reads
  agree (D-25, #4777).
- `prepare(g)`: a ready hold reaches readers ahead of its members that hold no
  pass for it, so their frame's question is asked before it commits (S-51: at
  the landing when the reader joined a hold already up). Without this a mount
  during a hold tore at the landing.
- `vChange`: a landing proposal reads the same to frame readers: they are not
  told (removed a duplicate frame question when lane work landed).
- `readsAhead` was already a node flag set at link time; it now also passes
  through plain reads of nodes that read ahead (so a memo over a latest memo
  reads as the inline form, D-22).

Results:
- posture.test.js (new, 68 checks): C2 in four shapes (inline, memo beside a
  plain read in both orders, two memos), memoOnly, and C3 (#4777 form, latest
  and isPending, sync and async; branch switch), each built before the hold
  and while it is up. All green. v20 fails 34 of them.
- All earlier suites green (accept 84, adversarial 46, review 41, s57 23,
  pending 42, invalidation 132, base-review 18, base 9).
- Main's tests (assess, 744): 336 pass (v20 326): gained 12 (#4777 x5,
  #4776, matrix latest self reversed x4, second-write latest memo cond x2),
  lost 2 (second-write latest plain/aheadFirst always: the imperative top-level
  isPending(source) now reads false until the screen's answer; the indicator
  shows /slow2 with that answer, as on main). Matrix: the 28 frame failures
  are gone; every remaining matrix failure is request order (ORDER) or count.
- Size: engine 5,838 B brotli (+263 vs v20), base 3,440 (+11).
- Removed again after trying: a lazily staged latest face, lane work in
  sameAsDisplay.

## v22: posture belongs to the pass; restart independent of the throw

Two holes the reviewer found in v21:
1. `readsAhead` was a node bit set at link time and never cleared, so an
   inactive branch that once read ahead changed how the active branch read
   (`on() ? id() : latest(x)`: `true | 0` shown before the landing).
2. The restart was a throw caught around the body. In a native `async`
   function the throw became a rejected promise: nothing asked, nothing updated.

Fix:
- Posture lives on the pass context (`ctx.ahead`). It turns on at the pass's
  first ahead observation, or its first read of a node whose CURRENT pass read
  ahead. `n.readsAhead` is now just that: written at the end of every pass from
  its context (replaced, never accumulated). link() no longer sets it.
- The restart is a flag on the pass (`ctx.restart`). The body still gets a throw
  so it stops before asking; run() decides by the flag, not by what came back,
  swallows the rejection of a returned promise, and runs the pass again with
  the posture on from the start. A body that catches the throw is restarted too.

Tests (posture.test.js, now 84): the reviewer's repro inline and extracted,
built before and during the hold; C3 with an `async function` body and with a
body that catches. All pass; v21 fails all 6 new cases (the async one crashes
the run). All earlier suites green. Main's tests: 336 of 744, unchanged.
Size: engine 5,870 B (+32 vs v21), base 3,444 (+4).

Cost to note: a frame pass that reads a held value plainly before its first
ahead read runs its body up to that read twice, on every such pass (posture is
no longer remembered between passes).

## v23: display work entangles nothing in the commit-step fixpoint

Reviewer repro: `m = async(k() ? \`${k()}:${id()}/${latest(id)}\` : "off")`, id
held by an action, k written 1, 2, 3 (unheld), each answer settling. Main shows
1:0/1, 2:0/1, 3:0/1, then 3:1/1 at landing; v22 stuck on 1:0/1. Cause: the
D-10 commit-step fixpoint merged m's flush group into id's hold because m's
committed links include id, though m's pass read id as the screen shows it
(display work, D-25); the third update then ran for the hold and asked the
frame's question.

Fix: the fixpoint skips a reader whose current pass reads ahead (`n.readsAhead`,
the pass's posture). Such a pass joined a hold only if it ran for it, in which
case the two are already one group, so the skip only drops display reads.
posture.test.js 88 (2 new, both orders of the latest read; v22 fails both).
All suites green; main's tests 336 unchanged. Engine 5,860 B (-10 vs v22: brotli noise for +1 line).
Checked against main with a two-action variant (second action writes id while
k=2 is out): both builds diverge from the simple picture there (main asks
nothing for k=3); not pursued.

## v24: release when the last reader goes away (R1, F-3)

A memo whose last link goes is put on an `idle` list; the next commit step (after
the phase-1 passes relinked, so a reader that re-reads it keeps it) releases it
if it still has no reader: its frame and display proposals drop (so no hold waits
on its question), it unsubscribes from its sources, and it keeps its committed
links (unsubscribed) as the record of what its value came from. Main's dormancy,
applied to owned memos too (main keeps an owned memo computing with no readers;
this asks less).

Read again from a pass, it re-subscribes (`rouse`, recursively through released
sources). If anything it read committed since, its value no longer follows its
inputs and the reader waits for the next one; otherwise it shows its committed
value at once and asks nothing (the "Copy: 0" reveal in write-proposals). Read
from outside any pass it computes from the screen's values and stays asleep (no
cache: every outside read recomputes; main caches).

Effects and frame passes now link their new links before unlinking the old ones,
so a source read again never looks unread (else every sync pass put its sources
on `idle`).

Display vs frame: release counts readers in both roles (subs and psubs); a
committed link that a held pass replaced (csubs, D-10) still counts, because the
committed frame needs the memo to stay atomic. That is the known gap below.

release.test.js 24 + 1 known (v23 fails 7): gate away from a never-answering
memo built before/during the hold; outside read fresh; reader handover in one
flush asks once; read again unchanged (with and without its input held).
KNOWN: gate closed and source written in ONE flush: the reader's committed link
keeps the memo, so its new question holds the write that replaces that link.
Main's tests: 339 of 744 (+3, 0 lost): #3426 last async reader unmounting,
P1 gating, removing the last reader releases the write. Still failing:
"reader stopped reading a memo" (main asks the orphan again: pending 2, we ask 1).
Size: engine 6,096 B (+236 vs v23), base 3,667 (+223; main has this machinery).
Sync bench: level (min/median within noise on all four cases).

## v25: one invariant for entanglement and release

Reviewer: D-10 (which inputs stay atomic with what is shown) and F-3 (which
outstanding questions the next display needs) are different questions about the
same graph. Invariant now used at every site:

- Committed links preserve atomicity. A committed input a held reader's
  replacement does not read entangles with that replacement (D-10): pChange
  csubs, pChange parked subs, commit-step fixpoint.
- Proposal links (and live links of undiverged readers) establish demand. A hold
  waits on a pending question only if something it shows next reads it
  (`demanded(n, g)` in `ready`): a proposal link, a live link, a display-ahead
  link, or a committed link of a reader g does not replace (D-9: that reader's
  committed frame still reads it for other holds). A stale render effect's link
  counts only if its next compute reads the node: the compute runs in the frame
  without applying the callback (`probe`, once per round). Before letting a
  question go, every stale effect is probed (it may read the node again through
  a released memo it roused).
- Reading ahead exempts the input read as shown, not the node: `shownRead(n, x)`
  = the replacement pass reads ahead AND reads x plainly. Used at the fixpoint
  (replaces v23's `!n.readsAhead`) and the parked-subs site.
- Release (dormancy) stays "no link of any role"; readiness is demand.

Fixes: `sel = fixed() ? latest(x) : count()` with fixed held and count written
outside in one flush (stack overflow in v23/v24, both orders; main 0 then 2):
count stays atomic with the committed sel. Gate closed + source written in one
flush, memo gate and inline effect gate (main releases both; v24 waited).
posture.test.js 96 (8 new), release.test.js 29 (v24 fails 3), all suites green.
Main's tests 340 of 744 (+1, 0 lost: P1 same-flush). Engine 6,291 B (+195 vs
v24), base 3,836 (+169: demanded/probe are base). Sync bench level (medians).
Cost: a probed effect's compute runs twice in that flush (probe, then apply);
only when a pending question's demand is otherwise absent.

## v26: render effects are frame readers; demand as if this hold alone committed

Reviewer found two tears in v25 (both verified on main): (1) an open action
hides the data reader, an independent write asks again: v25's probe saw the
other hold's removal and let the write land beside the old answer; (2) one
flush hides one reader and shows another of the same memo while writing its
input: the probe found the incoming read, but `demanded()` only looked at
existing subscribers. Invariant asked for: demand is judged against the display
that would exist if THIS HOLD ALONE committed (F-1, F-3, D-9), including newly
acquired dependencies and excluding ones this commit removes.

Change: the probe and its per-effect Set are deleted. A render effect computes
in the frame like any other reader, through the same pass, the same link roles
and the same landing: its replacement links are proposal links (psubs), its
committed links are parked like a memo's. Differences, each because an effect's
committed frame is the screen (it re-runs when an input commits, so nothing
needs to stay atomic with it):
- it joins only the hold whose change reached it (`via`, else this flush); it
  never merges the holds it reads, and is skipped at all three D-10 sites;
- it never waits on a question (what it reads waits);
- at its landing it applies the frame value in the effect phase (`apply`,
  one compute) if that pass read only this hold's proposals (`own`, the pass's
  posture like readsAhead) and nothing ahead; otherwise it computes the screen.
- its frame pass runs only when some hold waits on a question (`waits` count),
  at the commit step, so sync flushes keep the old path (effects run once, on
  the screen).
`demanded(n, g)`: a reader g replaces counts by its replacement links (psubs);
any other reader by its committed or live links; a replacement that read another
hold's proposal (`own === false`) did not compute g alone, so its committed
links count too (conservative: can over-wait, never tears).

release.test.js 34 (both reviewer cases; v25 fails 4 of the 5 checks), all
suites green, posture 96. Main's tests 340 (0 lost, 0 gained). Engine 6,431 B
(+140 vs v25), base 3,987 (+151). Sync bench level within noise.

## v27: grouping independence; an effect's frame reads other holds as committed

Ryan: the compiler groups render effects, users see each binding as its own.
Reviewer (verified on main): v26's `own` approximation can tear, not only
over-wait. Under-wait: bindings s(), show()?m():"hidden",
show()?"gone":allow()?m():"blocked"; an action holds allow=false; show=false and
s=1 together: separate effects tore (the incoming reader never read m, so its
committed links could not stand in). Over-wait: s(), show()?m():"hidden",
allow(); m never answers for s=1: grouped effects stuck at 0 | a0 | true even
after the action ends. Main passes both in both groupings.

grouping.test.js (hard acceptance): each case runs in all ordered set
partitions of its bindings (separate, grouped, partial groupings, every order;
24 layouts for 3 bindings) and must show the same frames in all: under-wait,
over-wait, foreign hold lands first, plus v25's two cases. All pass (v26 fails 3).
Main is grouping independent on the first two; on "foreign hold lands first"
main waits for the answer in the 10 layouts where bindings 1 and 2 share an
effect and lands at the action's end in the other 14; we land at the end in all.

Change (no new reader state; `own` deleted):
- an effect's frame pass for hold g reads any value another hold proposes as
  committed (`ctx.g`): its frame is the screen g alone would commit (F-1), so its
  proposal links are g's demand, newly read inputs included;
- demand is judged again when that changes: a landing of a value an effect's
  frame read as committed re-frames the effect (transient `reframe` set, like
  `stale`); a merge of the effect's hold with another does the same (its frame
  was for one hold alone);
- an effect reached again after its frame pass drops its frame value (`pv`), so
  its landing computes the screen instead of applying a stale frame.
Main's tests 340 (0 lost, 0 gained; one interim loss, optimistic refetch hold,
was the stale-frame case above). All suites green. Engine 6,496 B (+65 vs v26),
base 4,058 (+71). Sync bench level within noise.

## v28: base keeps effect origins; unrelated sync work stays cheap while async is out

Reviewer: the stripped base failed all 24 "foreign hold lands first" layouts.
Cause: which hold reached an effect (`via`) was optimism-only code, so in base a
re-framed effect joined a new frame group. An effect's frame pass now takes
`via || n.via` in base too (ordinary async needs it). Base: grouping 5/5,
release 34, base-review 18.

bench-async.js: the same graphs as bench.js plus 100 separate effects on one
signal, timed with nothing outstanding ("none"), an unrelated async memo asked
and never answered ("flight"), or an action holding a write read by an
unanswered async memo ("hold"). Min of 15 batches x 3 runs, us per update:

| case | mode | v25 | v26 | v27 | v28 |
|---|---|---|---|---|---|
| effects100 | none | 67.1 | 63.4 | 73.9 | 75.0 |
| effects100 | flight | 69.8 | 139.9 | 148.9 | 75.1 |
| effects100 | hold | 60.3 | 152.9 | 148.2 | 75.8 |
| fan100 | none | 143.3 | 147.0 | 145.7 | 162.5 |
| fan100 | flight | 167.5 | 242.6 | 260.4 | 174.8 |
| fan100 | hold | 141.2 | 257.9 | 262.3 | 166.7 |
| chain100 | none | 83.1 | 82.6 | 79.1 | 80.4 |
| chain100 | flight | 82.9 | 98.2 | 101.3 | 86.8 |
| chain100 | hold | 85.6 | 99.9 | 103.9 | 92.6 |
| diamond | none | 27.9 | 28.8 | 24.6 | 25.1 |
| diamond | flight | 29.9 | 29.2 | 35.2 | 33.2 |
| diamond | hold | 23.7 | 31.5 | 33.9 | 32.9 |

The cost was v26's effect staging (every stale render effect ran a frame pass
whenever any question was outstanding anywhere), not v27's grouping
independence (v26 -> v27 flat). v28 frames a stale effect only where it can
decide demand:
- the hold that reached it waits on a question, or
- a question is about to go (its group is ready with keys nobody demands) while
  effects are stale or still queued to run: the question waits one round for
  them to frame or run (F-3), then goes.
Found on the way: an effect whose frame went stale landed by swapping in that
stale frame's links (a pass cut short by a pending read lacks later reads), so a
memo it still read was released and re-asked when read again (S-51 inline r1
first asked 20 twice). A stale frame's links are now dropped; the screen run
relinks from the committed ones.
All suites green (grouping 5/5 and release 34 on engine and base). Main's tests
340 (0 lost, 0 gained). Engine 6,588 B (+92 vs v27), base 4,140 (+82).

## v29: no missed wakeup after release; grouped posture and release coverage

Reviewer (v28): m = s() ? never : "a0"; effect show() ? m() : "hidden"; primed,
then setShow(false); setS(1); flush(). Main shows hidden with s = 1 at once; v28
stayed at a0 / s = 0 until a second flush (both builds, inline and extracted).
The tests' repeated flushes hid it. Two missing wakeups:
- the first readiness check runs before park() restores the replacement's
  committed links, so demanded() sees no link and says "demanded"; parking
  changed the answer but nothing judged the group again. A group that parked
  members is judged again when it is now ready (revisit);
- a reader let go in the effect phase (idle) and a question waiting one round
  for effects (recheck) were left to a scheduled microtask flush. The same flush
  now takes another commit step for them.

Tests: release.test.js and grouping.test.js assert right after explicit flushes
(a tick only where an answer must arrive). grouping.test.js adds the reviewer's
case ("gate and write in one flush", inline binding beside a gate memo).
harness.js: view(E, parts, join, push) renders bindings as one effect as written;
GROUPED=1 runs every test of release.test.js and posture.test.js in every ordered
set partition of its view's bindings (frame = one per flush). release: 11 tests
x all layouts; posture: 28 tests (22 with 2-binding views). All pass on engine;
release also on base. One expectation made per binding: a view built during the
hold with a separate s-only binding shows committed 0 at once (main does too);
only the data binding must wait.
Found, not fixed: a top-level memo that nothing reads still computes and holds a
write it reads (making memos idle at creation broke most suites: top-level memos
are read from outside). Main's tests 340 (0 lost, 0 gained). Engine 6,584 B
(-4), base 4,143 (+3). Async bench unchanged within noise.

## v30: demand is transitive

Reviewer (v29): m = s() ? never : "a0"; copy = memo(m); effects s and
show() ? copy() : "hidden"; primed, setShow(false); setS(1); flush(). Main shows
1 | hidden at once; v29 stayed 0 | a0 (both builds, both groupings). A proposal
reader in the same hold counted as demand although nothing displayed that reader.
A memo computing a value and the screen needing it are independent facts (F-3, D-9).

Change:
- demanded(n, g) asks the same question of each reader whose read counts (proposal
  readers in g; committed readers not replaced by g, reading ahead, or of other
  holds; committed-only links of other holds) and ends at render effects. A memo
  with no reader is not demanded (the old "no link yet = first read" rule is
  gone). One readiness check judges each node once (cache per check).
- A hold that is ready with questions nothing needs lands without them: those
  questions, and the members that waited on them or read them in the frame, stay
  out as their own open hold (keys move with them); if nothing else is left, the
  hold just stays open. What stayed out does not re-run for the landing (it read
  it already). Its committed value no longer follows what landed under it, so it
  and the memos reading it are marked uncomputed: a reader mounted later waits
  for the answer instead of showing the old answer beside the new input (main
  does the same).
Two re-pins (both also pass on v29): accept "variant 1" now also shows `result`,
pending "S-54 extended" also shows `total`: in both the case's waiting came from
an async memo nothing showed, which under transitive demand holds nothing.

demand.test.js (24 checks; GROUPED=1 runs all layouts, 16): direct / copy / chain /
diamond x (gate away and write, still read, mounted after the write landed without
it), a diamond with one arm still shown elsewhere, owned memos never rendered
(depth 1, 2), an unread top-level memo. v29 fails 12 of the grouped ones.
All suites green on engine; release, grouping, demand on base too. Main's tests 341
(+1: pending-gated-landing-replay, 0 lost). Engine 6,814 B (+230), base 4,407 (+264).

Cost: the walk runs on every readiness check of a hold with a question out.
bench-async.js "deep" (the outstanding question reaches its effect through 100
memos), us per unrelated sync update: v29 -> v30 effects100 87 -> 173, diamond
35 -> 140, branch 11 -> 112. The other modes are level. So this is the traversal
the reviewer warned about; not yet solved.

## v31: holds are judged only when something about them changes

Reviewer (v30): one unrelated sync update with a 100-memo pending chain ran four
readiness checks and 408 demand visits (an unobserved chain 303, plus a landing
attempt every update); and land()'s "gone" walk was exponential (12 shared
diamonds: 16,381 visits) because nodes were marked when processed, not queued.

- gone: nodes are marked when queued (12 diamonds: 16,380 -> 48 visits).
- The commit step no longer reconsiders every open hold. A hold is judged when
  something about it changed, recorded in a transient set of holds to judge:
  a question asked, answered or superseded (wait/unwait), its action ended, a
  merge, a member dropped, a landing that met another landing released (`later`),
  a parked reader, and a reader gained, lost or changing role on a node the hold
  holds (link, unlinkAll, toRole touch the source's hold and its question's
  hold). A lane's question changing touches the open holds (faces gate them;
  optimism only). Holds a pass ran in this round and this flush's group are
  judged as before. Holds are judged in the order they opened.
  No per-hold subscriptions: the touch reads fields the node already has
  (`hold`, `pKey`). Unrelated sync work touches only its own flush group.
cost.test.js (36): observed chain of 100, unobserved chain of 100, 12 shared
diamonds x unheld flight, ended action, two overlapping holds sharing a reader:
three unrelated updates each run 0 readiness checks, 0 demand visits, 0 landings
of a hold with questions out (v30: 4 checks / 408 visits; 3 / 303 + a landing).
bench-async "deep" (us per unrelated update, v29 / v30 / v31): effects100
76.8 / 146.5 / 76.0, diamond 30.7 / 128.5 / 30.9, branch 8.4 / 90.9 / 7.4; other
modes level. All suites green on engine (and the ones the base supports on
base); grouped demand/release/posture green. Main's tests 341 (0 lost, 0 gained;
one interim loss came from link additions not touching: a verdict reader linked
to a held question must be re-derived by its landing first, so adding a reader
touches too). Engine 6,954 B (+140 incl. stats counters), base 4,564 (+157).

## v32: demand loss travels upstream

Reviewer (v31): (1) m -> a -> b, an owned memo reading b never rendered, effects
s and show() ? b() : "hidden" (separate); s(1), flush, show(false), flush: main
1 | hidden, v31 0 | hidden forever. The unrendered memo keeps b subscribed; b has
no hold, so losing its shown reader told no hold. Demand was transitive,
invalidating it was not. (2) cost.test.js built the unrelated graph after the
hold opened, which flushed leftover work before counting: the first unrelated
update really ran 4 readiness checks / 408 visits.

- (2) cause: park() marked its own hold (directly and through toRole) after the
  hold had been judged, so the next flush, however unrelated, judged it again.
  A hold parking its readers is judged right after anyway; park tells only other
  holds. Link/unlink tell a hold only when the reader really starts or stops
  reading the node (a relink of the same input is no change).
- (1): a reader really lost while any question is out climbs the node's inputs
  (deps, proposal deps, parked committed deps) and tells each hold met (the node's
  own hold and its question's hold). Each input is climbed once per flush however
  many readers it lost. Holds told during the effect phase are judged in the same
  flush (the flush loop also runs again for them).
cost.test.js: unrelated graph built before the holds; it also has a binding whose
inputs change every update (drops a 20-memo chain, then reads it again). All 36
checks: 0 readiness checks, 0 demand visits, 0 landings with questions out, from
the first update. Reported, not asserted: open holds scanned for order (one per
open hold, 2 or 4), inputs climbed after the unrelated binding dropped its chain
(41 on the update that drops it, 1 on the next; without the per-flush set it was
441).
demand.test.js adds the reviewer's case at depth 1 and 2 (all layouts).
All suites green (grouped too); main's tests 341 (0/0). Engine 7,137 B (+183),
base 4,734 (+170). Async bench level within noise.
Open: the climb is a traversal on unrelated structural work (inputs of a dropped
reader, upstream only, linear) while any question is out. Bounding it further
needs knowing whether an input reaches a hold, i.e. per-node state.

## v33: positional link reconciliation (replaces `reads()`)

Reviewer (05:29Z): v32's `reads()` searched the old dep list for every new link while a
question was outstanding, O(n²) on unchanged lists. Asked whether main's positional
reconciliation removes it, or document it as a limit of the disposable link lists.

It removes it. Relinking now compares the new list with the old one by position
(`relinkTo(links, n, role, was)`, `unlinkAll(list, same)`): a link at the same position with
the same source is no change, so a reader that reads what it read before tells nobody. Only a
real addition (`link` tells the source's holds) or a real removal (`lostReader` climbs) does
work. `reads()` deleted. No per-node reachability state added. Same caveat as main: a
reordered read list counts as removals plus additions (extra touches, never a missed one).

Wide bench (one effect reads w signals, first written; µs per update, min of 3 runs):

| case | mode | v31 | v32 | v33 |
|---|---|---|---|---|
| wide100 | none | 23.9 | 25.0 | 24.9 |
| wide100 | flight | 26.1 | 33.6 | 27.1 |
| wide500 | none | 264.2 | 256.7 | 258.6 |
| wide500 | flight | 263.5 | 429.6 | 268.5 |
| wide1000 | none | 1002.7 | 989.2 | 973.7 |
| wide1000 | flight | 982.3 | 1620.2 | 1022.4 |

Climb kept as provisionally accepted: it still runs when another reader keeps displaying the
chain (reviewer measured 101 visits); cost test update 1 climbs 41, unchanged.

All suites green (cost 36, demand 28 / GROUPED 18, posture 96, release 35, grouping 6).
Assessment 341/744, 0 lost, 0 gained vs v32. Engine 7,190 B br (+53), base 4,771 (+37).

## v34: production representation (from v33, frozen as reference)

Reviewer (05:50Z): keep the two-phase architecture, adopt main's data structures (intrusive
positional links, heap, zombie marking, lazy async state), import none of main's async,
transaction or lane machinery; measure each change against v33 and main, time and allocation.
Approved adaptation (06:24Z): share the matching prefix, keep the displaced committed suffix,
make separate lists only when the frame parks.

Benchmark: `rep/bench.mjs` (+ `rep/run.sh`), µs per update (min of 15 batches) and bytes
allocated per update (heap delta with a 128 MB young generation, min of 3 GC-free samples).
Modes: none, flight (unrelated question out), hold (action holding a write read by an
unanswered question), deep (flight reaching its effect through 100 memos). Main is 59c0ad9c
(prod build) behind `rep/main-adapter.mjs`. v33 column is v33 + the pull fix below (v33 hangs
on `diamonds` with a question out).

What changed:
- Heap: two of main's intrusive heaps (per height, head.prev = tail), O(1) insert and removal.
  v33 searched a bucket (`find` + `splice`) for every pop. Display-heap fields sit on the
  prototype, so a node never queued for the display carries none.
- pull: each node once per pull, nothing below the lowest queued height. v33's pull walked
  every path of a DAG: exponential on layered diamonds (10x10 never finished setting up).
- Links: a source keeps one intrusive reader list; a link's role (1 display, 2 proposal,
  3 committed only, 0 detached record) changes in O(1), no list move. Reads go to a buffer
  shared by nested passes; a repeated read is dropped by a stamp on the source (v33 scanned
  the pass's reads: the 499,500 comparisons). After the pass the reads are reconciled with
  the list they replace by position: an unchanged list is reused as is (no link made, no
  reader list touched). The first frame pass reconciles against the committed list: the
  matching prefix is shared, displaced committed links are detached but kept (records, D-10);
  keep drops them, park gives the proposal its own copies of the shared ones (once, on
  divergence). Once diverged, frame passes reconcile against the proposal list.
- Zombie check by run id (`born`/`prun`) instead of searching the owner's child list.
- Per pass: pass records pooled by depth; a pass reading one hold keeps it without a Set;
  not-ready is thrown as one preallocated value (v33 built an Error with a stack per not-ready
  read); `ran` is a list plus a stamp; the effect phase sorts once (v33 scanned for the
  lowest id per effect: quadratic); per-name stats off in benchmarks.
- Groups: union-find with path compression; merge keeps the larger sets. v33's group chain
  grew by one per update while a hold was open, so held updates slowed down over time.
- Async/optimism node state defaults on the prototype (written only when first used).
- Compute: an effect whose frame pass ran after a merge is not framed again for that merge
  (held100: 201 -> 101 effect computes per update). Readiness no longer allocates per member.

Sync only (µs / bytes per update):

| bench | main | v33 | v34 |
|---|---|---|---|
| chain100 | 28.7 / 7.4 KB | 108.0 / 189 KB | 55.3 / 16.0 KB |
| fan100 | 56.0 / 13.5 KB | 195.7 / 287 KB | 94.2 / 31.4 KB |
| effects100 | 23.7 / 7.2 KB | 77.3 / 147 KB | 25.0 / 24.2 KB |
| diamond20 | 8.1 / 3.1 KB | 34.1 / 63 KB | 15.9 / 5.1 KB |
| diamonds (10x10) | 95.8 / 45.8 KB | 293.4 / 302 KB | 142.9 / 24.0 KB |
| wide100 | 3.2 / 4.9 KB | 31.0 / 45 KB | 5.0 / 2.2 KB |
| wide1000 | 29.0 / 40.9 KB | 1029.2 / 198 KB | 39.9 / 2.7 KB |
| churn50 | 5.0 / 6.6 KB | 16.6 / 39 KB | 5.0 / 7.7 KB |
| branch | 1.9 / 1.5 KB | 9.5 / 34 KB | 2.3 / 3.3 KB |
| rows100 | 72.2 / 103 KB | 897.3 / 703 KB | 173.2 / 225 KB |
| zombie100 | 43.7 / 67 KB | 219.1 / 278 KB | 65.0 / 119 KB |
| held100 | 91.9 / 21 KB | 576.6 / 422 KB | 159.5 / 52 KB |
| park100 | n/a | 472.1 / 804 KB | 265.0 / 199 KB |

(park100 on main: the action shim resumes asynchronously, so a synchronous loop does not
measure it.) Full four-mode table: `rep/RESULTS-v34.md`.

With a question out (flight; hold and deep are within noise of it), v34 vs none: chain100
+20%, fan100 +13%, effects100 +34%, diamonds +53%, wide1000 +65% (main: +0..8%). Part is the
D-10 fixpoint, which walks every ran node's committed links whenever any hold is open
(diamonds 211 -> 184 µs with it off); the rest is not yet attributed.

What remains architectural (not representation):
- Every sync update stages each node in the frame group (Set membership) and lands it.
- An effect created by an effect run reads its new memo before that memo's frame lands,
  so it runs twice (rows100).
- park100: netting a held write back re-runs all 100 effects on the screen with equal values.
- Held updates: 1 frame pass per memo and effect, no links made, no park; 52 KB per update
  for 200 passes is pass bookkeeping (group membership, stale/reframe sets).

All suites green (accept 84, adversarial 46, review 41, s57 23, pending 42, invalidation 132,
base-review 18, cost 36, demand 28, release 35, grouping 6, posture 96, base 9; GROUPED and
base builds too). review.test.js R2c now reads the reader counts instead of the old Sets.
Assessment 341/744, 0 lost, 0 gained. Size: engine 8,231 B br (+1,041 vs v33), base 5,827
(+1,056).

## v35: retention fix and stable node shape

Reviewer (07:20Z): wide1000 in one engine instance was 23 µs before any async, 39 µs while a
question was out, and stayed at 39 µs after it settled (no holds, no questions left): a
persistent JIT/shape effect, not work. Also a root reading 1,000 signals stayed retained after
disposal because the read buffer kept references.

Retention:
- The read buffer is cleared when a pass's region is done (`cut`), not just truncated.
- Pooled pass records are cleared when no pass runs (end of flush, end of an outside read).
- The demand cache of the last readiness check (`seen`) is dropped at the end of a flush.
  This one predates v34: v33 kept the payloads of a graph disposed while a question was out,
  and of one whose held write had landed.
- `retention.test.js` (node --expose-gc): 1,000-signal effect, memo chain after updates,
  disposed with a question out, held write landed, outside read of a released memo; payloads
  tracked by WeakRef after dispose + GC. v33 fails 2, v34 fails 5, v35 passes 5 (base too).

Shapes: v34 put async and optimism fields on the prototype and many fields were written
lazily (`via`, `pvia`, `readsAhead`, `watched`, `__quiet`, `__old`, `cb`, group `r`/`t`/
`ended`). The first async or optimistic node gave nodes new maps; hot functions deopted with
"wrong map" and stayed polymorphic for ordinary nodes afterwards. Now every node and group
has every field from birth (one shape). `rep/phases.mjs` measures one instance through never
async, pending, settled, pending again, settled again (µs per update):

| bench | build | never | pending | settled | pending 2 | settled 2 |
|---|---|---|---|---|---|---|
| wide1000 | v34 | 45.4 | 65.2 | 66.4 | 65.1 | 65.0 |
| wide1000 | v35 | 40.4 | 38.6 | 38.6 | 37.8 | 37.6 |
| chain100 | v34 | 51.3 | 62.2 | 84.4 | 95.0 | 93.3 |
| chain100 | v35 | 42.4 | 43.5 | 41.7 | 43.0 | 43.2 |
| diamonds | v35 | 127.5 | 139.4 | 128.1 | 139.0 | 128.7 |
| effects100 | v35 | 23.6 | 23.3 | 21.3 | 22.7 | 22.5 |
| wide1000 | main | 31.5 | 30.1 | 27.0 | 28.5 | 27.2 |
| chain100 | main | 27.6 | 31.4 | 29.4 | 28.0 | 27.3 |

(Control: the same five timings with no async stay flat, within 10%.)

What remains while a question is out (algorithmic, only while pending):
- D-10 fixpoint: with any hold open it walks every committed link of every node that ran this
  flush. diamonds pending 138 -> 127 µs with it disabled (same as never).
- Lost-reader climb (provisionally accepted in v32): churn50 climbs 50 per update while a
  question is out (5.3 -> 8.7 µs).

Sync only now (v35, µs / bytes per update; main in parentheses): chain100 47 / 16 KB (29 /
7.4 KB), fan100 80 / 31 KB (56 / 13.5 KB), effects100 24 / 17 KB (24 / 7.2 KB), diamond20 12 /
5 KB (8 / 3 KB), diamonds 112 / 24 KB (96 / 46 KB), wide1000 37 / 2 KB (29 / 41 KB), churn50
5.3 / 7.8 KB (5.0 / 6.6 KB), branch 2.2 / 5.8 KB (1.9 / 1.5 KB), rows100 166 / 245 KB (72 / 103
KB), zombie100 70 / 139 KB (44 / 67 KB), held100 97 / 52 KB (92 / 21 KB), park100 150 / 183 KB.
The full-field node costs rows100 about 20 KB more per 200 nodes created (lazy state would
need main's `_x` extension object with its own fixed shape, not prototype defaults).

chain100 profile (never async): pass/pass0 ~29%, landing (land, commitStep, ready, prepare)
~19%, reads 6%, run 5.5%, notification 5%: the remaining gap is the frame pass bookkeeping
and the commit step per node (staging), not links or scheduling.

All suites green; assessment 341/744, 0 lost, 0 gained. Engine 8,341 B br (+110 vs v34),
base 5,935 (+108).

## Deferring sync staging (paper analysis, no implementation; 12-17)

Question: can an ordinary sync computation skip staging (pv/hold, F membership, land) until it
meets something that needs holding? D-10 and the lost-reader climb left alone.

Probes (prototype and main 59c0ad9c agree on all three; /tmp/claude-0/sem*.mjs):
1. s -> d (sync memo), s -> q (async memo, rendered), unrelated u written in the same flush.
   After `setS(1); setU(1)`: `A:0|0 B:q0 U:0`; after the answer `A:1|10 B:q1 U:1`. A question
   discovered downstream holds the whole flush, including effects that read only sync nodes
   and the unrelated write (frame atomicity).
2. Same graph, q not rendered: `A:1|10` at once, outside `d()` = 10 (F-3: no demand, no hold).
3. While held, an outside `d()` returns 0 (committed) in both. So once a flush holds, the
   committed/proposed split must exist for every node the flush computed.

Verdict: the semantics allow deferral only as "compute in place, retro-stage exactly if the
flush turns out to hold". A flush cannot know before propagation ends: in probe 1, d has
computed before q is discovered. Deferring further than the flush (lazily staging a node when
someone later needs its old value) is not allowed: probe 3's outside read needs v = 0.

Invariants an implementation would need:
- I1: nothing computed in place is observable outside the flush before the commit step
  (effects already run after it; S-view reads inside passes are owned and follow the frame).
- I2: in-place nodes are implicit members of F. A read of one registers F (the merge with
  another hold must still happen); any merge into F, or a pending key on F, retro-stages them
  (D-10 at write time, csubs, the fixpoint, a pass's group).
- I3: retro-staging restores v, vt, ct, cclean, rec/prev (displaced links kept until commit),
  children (disposal deferred zombie-style) and init.
- I4: watched, optimistic, guessed or otherwise held nodes, and passes that hold anything
  other than F, stage as now.

Caveat: render-effect frames of another open hold H read F's nodes as committed (ctx.g)
during the same flush. While other holds are open the old value must stay readable, so the
value split cannot be dropped then; only the bookkeeping can (F.members, the land loop,
ready(F) member scans, the keep loop). Simplest safe rule: in-place only when no hold is open
at flush start, convert at commitStep if F then holds. "Async discovered downstream" then
costs one conversion over the flush's in-place nodes, only when F actually holds.

Main's precedent: main computes memos in place and holds the screen by deferring effects plus
signals' `_pendingValue`, i.e. it already relies on I1 for memos.

Estimate: chain100 profile puts landing at ~19% plus part of pass0 in staging; deferral could
win 25-35% on never-async sync updates. Not measured.

## v36: implicit flush-group membership (12-17)

Reviewer's counter-proposal to in-place + retro-staging: keep v/pv, make membership in the
ordinary flush group implicit, reuse `ran`. Done; no rollback machinery, no second strategy.

- The flush group F (`getF`) is born `imp`: a frame pass or write it holds joins by being in
  `ran` (`join`), not by a Set add. `members(g)` builds the set from `ran` (nodes whose
  `hold === g`) only when something needs one: a merge (`merge` builds both sides), a hold
  that stays open (`reopen` and the park branch), a landing with questions out, a member
  with a face (ready, opt), a reader reading ahead of an implicit member (pChange, opt: the
  landing's `prepare` reaches it). Watched nodes always join explicitly.
- `land(g)` with nothing out walks `ran` for g's members. Readers committing in the same
  landing are skipped by a landing stamp `lt` (one field) instead of `landing.has`; landLane
  uses the same stamp.
- commitStep walks `ran` by index: for-of left an array iterator per loop per round in the
  (large) optimized commitStep, about 4 KB per update on chain100.
- Applies to unrelated sync work while other holds are open: only F is implicit; another
  hold's state is untouched, so the flight and hold modes gain as much as none.

Bench (min of 4 alternating runs, µs / bytes per update; v35 -> v36):

| bench | none | flight (unrelated question out) | hold (action holding) |
|---|---|---|---|
| chain100 | 42.5 / 15.9 KB -> 32.8 / 6.2 KB | 45.0 / 24.1 KB -> 36.3 / 10.5 KB | 47.4 / 24.1 KB -> 38.4 / 10.5 KB |
| fan100 | 77.7 / 31.3 KB -> 70.5 / 21.7 KB | 77.2 / 52.3 KB -> 62.6 / 38.6 KB | 70.3 / 52.3 KB -> 65.3 / 38.6 KB |
| diamond20 | 12.1 / 5.0 KB -> 10.4 / 2.6 KB | 11.9 / 10.3 KB -> 12.1 / 6.9 KB | 13.5 / 10.3 KB -> 11.5 / 6.9 KB |
| diamonds | 102 / 24 KB -> 113 / 14.5 KB | 131 / 77 KB -> 125 / 64 KB | 120 / 77 KB -> 111 / 64 KB |
| rows100 | 165 / 245 KB -> 149 / 237 KB | 162 / 280 KB -> 159 / 267 KB | 168 / 280 KB -> 155 / 267 KB |
| held100 | 88 / 52 KB -> 90 / 27 KB | 87 / 60 KB -> 87 / 27 KB | 98 / 60 KB -> 87 / 27 KB |
| park100 | 141 / 183 KB -> 150 / 174 KB | 155 / 190 KB -> 144 / 180 KB | 139 / 190 KB -> 146 / 180 KB |

effects100, wide, churn50, branch, zombie100: within noise (±10% run to run on this VM).
Main for reference (v35 runs): chain100 29 µs / 7.4 KB, fan100 56 / 13.5 KB.

Why not in-place + retro-staging: the profile answers the reviewer's question. Before v36 the
flush group's Set (`g.members.add`, 13% of chain100) and per-loop iterators were the cost; the
staging writes themselves (pv, prev links, the landing's commit per node) are a few percent.
Retro-staging would have to restore exactly those writes (v, vt, ct, cclean, rec/prev,
children, init), so it saves nothing implicit staging does not, and it needs a rollback path
and the "no hold open" restriction (which would bring back the unrelated-async cliff).

All suites green (base build too, GROUPED posture); retention 10/10; assessment 341/744,
0 lost, 0 gained. Size: engine 8,594 B br (+244 vs v35), base 6,105 (+170): `members`/`join`/
`reopen`, the `lt` stamp, and land's implicit walk. Not trimmed yet.

## v37: joins during the commit step (12-17)

Reviewer's regression on v36: a memo's cleanup writing another signal during the landing
(`onCleanup(() => setX(v + 1))`) left `[1,0,2]` on screen for good. The write joined the
implicit flush group by `ran`, after the landing had chosen its members and just before `ran`
was cleared, so b committed with the new x but x itself never did (F-1).

Fix: once commitStep starts judging holds (`sealed`, until `ran` clears), anything that joins
the flush group joins its explicit set and touches it; the next round lands it (v35's timing:
v35 put such a join into the new members set). That covers every commit-time path, not only
land's loop: the keep loops (unchanged value), children disposed by a landing, the final keep
of a dropped pass, a guess's landing. `release()` runs before the seal, so its cleanups join by
`ran` and land in the same round.

landing-writes.test.js (11 cases, 28 checks): memo cleanup, unchanged-value memo cleanup,
disposed child cleanup, effect cleanup, each with and without an unrelated question out; a
cleanup write nobody reads; a cleanup write to a signal an open action holds; a cleanup write
while a guess lands. v36 failed 13 checks, v35 failed one (the unread write stayed staged: no
round judged its group again; the touch fixes that too). v37 28/28.

All suites green (base build too, GROUPED posture); retention 10/10; assessment 341/744,
0 lost, 0 gained vs v35. Bench unchanged vs v36 (chain100/fan100, none and flight, within
noise). Size: engine 8,623 B br (+29 vs v36), base 6,119 (+14).

## v38: commit-step joins independent of membership form (12-17)

Reviewer: v37's `join()` checked explicit membership before `sealed`, so with a `latest(z)`
binding in the same effect (the flush group goes explicit) a cleanup write read only by that
effect skipped the re-judge: `[1,0,10]` for good, while split bindings or `z()` were right.
Grouping changed a committed value.

Fix: `join` checks `sealed` first for every group (explicit or implicit): a join while the
commit step judges holds goes into the set and touches the group. setOptimistic, refresh and
adoptDisplay now join through `join` too (they added to the set directly).

landing-writes.test.js: every binding goes through `view()`, so `GROUPED=1` runs each case in
all layouts; variants with a `latest()` binding; the reviewer's shape (cleanup write read only
by the screen, beside `latest(z)` and beside `z()`). v37 fails the reviewer's shape as written
and in 4+ of 24 layouts; v38 passes all (58 checks plain, 21 grouped summaries; base build 30
/ 11, optimism cases skipped there).

All suites green (base too, GROUPED posture/release); retention 10/10; assessment 341/744,
0 lost/0 gained. Engine 8,619 B br, base 6,125.

## v39: the landing keeps the frame's question (C1, 12-17)

Two causes, both "the landing invalidates a valid proposal", neither needs request caching or
value history.

1. Self-held (`inline, isPending self`): the frame pass that opens the hold reads the verdict
   as that hold lands it (false). The read marked the computation unclean (an observation of a
   diverged source), so when the verdict's reveal lane landed afterwards, `current()` failed and
   the reader asked `1/false` again. A frame pass's verdict read for the hold it runs for is the
   verdict as that hold commits it (D-25): it no longer marks the pass unclean (opt only).
2. Extracted verdict memo beside a plain read (`plainPlusMemo`/`memoPlusPlain`, action and
   holderFirst; the reviewer's case): `v = memo(isPending(id))` showed `true` through its reveal
   lane, and landLane dropped v's mirrored frame value (`pv` = the old committed value, no hold),
   so the committed value moved under m's staged proposal. At the action's end `prepare`
   re-derived v for the landing (`false`), compared it with the revealed `true`, and pChange
   re-ran m: `1/false` asked again with its answer already staged, and the reveal waited for it.
   Now a lane landing keeps that mirror while proposal readers in an open hold read it (the
   display moved, not the frame); v's landing pass then equals it and m's proposal is adopted.
   The mirror joins no hold (a first try staged it in the readers' hold: the verdict memo's
   display then waited for the hold, a pending that should clear at an equal answer stuck).

frame-identity.test.js (5 shapes x isPending/latest x answered / still out / superseded, plus
a verdict memo settling mid-hold; all through view(), GROUPED=1 all layouts): v38 failed 10
checks, v39 0. KNOWN (v38 too, 2 cases): an extracted `latest()` memo beside a plain read is
lane work, commits with its lane after the reader's hold landed, and the reader asks `1/1`
again (vChange from the lane's landing; same family as the remaining matrix `latest self`
duplicates).

Matrix after v39: duplicates 28 -> 4 (the latest lane-work gap); order-only 80 (left alone);
main asks more than we do in 16. Assessment 351/744 (+10, 0 lost vs v35): 8 matrix
`isPending self` rows, 2 second-write `isPending memoFirst/memoLast cond`. All suites green.
Engine 8,655 B br (+30), base 6,125 (0).

## v40: mirror lifetime; lane work lands with its reader (12-17)

Reviewer on v39: the kept mirror outlived its reason. After `action` set 1 then 0 and ended
(no hold, lane or question left), `v = memo(() => ({ pending: isPending(id) }))` still had the
old object as `pv`; a new reader got it (`copy() !== v()`) and it was retained. `heldReaders()`
said when to keep a mirror, never when to stop.

Fix (no new value storage):
- `mirrors`: the nodes whose mirror a display landing kept (scheduling state, like `dirty`).
  `endMirrors()` after every commit step and at the end of the flush drops each one no open
  hold's reader reads any more (landing, netting, reader disposed, branch changed), or forgets
  it once the node has a frame of its own. Empty for sync work.
- A kept mirror is the frame only for passes a hold's change reached (`cur.via`); any other
  frame pass reads the committed value, so a new unrelated reader never captures it.

mirror.test.js (object identity, `--expose-gc`): netted action (the reviewer's case), a held
write landing with an async reader (identity checked while held and after), the reader
disposed mid-hold, the reader branching away mid-hold, the old object collected. v39 fails 2,
v38 fails 1 (branch away: a display mirror left without a frame of its own), v40 0; all
groupings.

Latest duplicate (the 4 remaining matrix duplicates, frame-identity KNOWN): `v =
memo(latest(id))` beside a plain read is lane work; m's frame read v's lane value, m landed with
the hold, v committed later with its lane, and vChange re-ran m: `1/1` asked again, a false
pending period, and a second reveal if the answer differed. Now a landing also commits the lane
work its members' frames read, when that lane work reads ahead only of what this landing
commits (`laneInputs`, only members with a proposal list): its value is the landing's (F-1).

All suites green (base, GROUPED posture/landing-writes/frame-identity/mirror); retention
10/10; frame-identity 0 known. Assessment 355/744 (+14 vs v35, 0 lost): matrix 12, second-write
2; matrix duplicates 4 -> 0. Bench chain100/held100 level with v38. Size: engine 8,857 B br
(+202 vs v39: mirrors/endMirrors, the mirror read rule, laneInputs), base 6,122.

## v41: frame ownership at compute time (from v38)

Reviewer (15:45Z) rejected v40's mirror: an unrelated update read another hold's mirror (cx1),
and the latest duplicate came back with a second identity memo (cx2). v41 starts again from v38
with one invariant instead of a mirror:

A frame value computed by reading an observation (isPending or latest) for hold g, as g lands
it, belongs to g (`pvia` = g), and so does anything that reads it plainly in g's frame. Only
passes running for g see it; every other pass reads the screen; it never entangles another hold.
Owning a result does not ask anything earlier (S-51): see "Timing" below.

Changes against v38:
- read(): a P-view verdict read for the source's hold owns the result without v38's `cp` gate;
  a latest() read for the source's hold owns it too (before: lane work). landsFor drops the
  same `cp` gate. track(): such a read leaves the pass clean (v39's change, now for both
  observations: the value is the one the hold lands).
- `landingRes(s)`: a landing's result (pvia = the landing now propagating) still starts over
  for a write and entangles nothing; an owned result of a hold that is not landing is that
  hold's ordinary frame, so a write to a committed input still joins it (D-10, R2b).
- Display of an owned result (`adoptProposal`, `shares`): when the display would read what the
  owned frame read (agrees), the display shows that frame's value or shares its flight in the
  lane, instead of being dropped to the committed value. One computation and one question
  for a latest-only reader (F-6, R1). Not when the owned pass made children (a branch the
  display mounts itself: verdict-seat-merged-lane latest mount) or waits without a flight.
  P passes now keep `pFlight`.
- Timing (`own(n, g)`): a verdict memo's frame for g is computed when a pass running for g
  reads it plainly (before the read, like pull: sources first, each node once per read).
  A hold's change does NOT push frame passes to verdict readers: a direct
  `fetch(isPending(s))` still asks its frame question at the landing (S-51; pushing them
  asked it mid-hold, invalidation "badge direct" and pending pair Y failed). A pass that
  computes a source this way does not queue itself again.
- Competing holds over one node (one pv slot), two condition changes, no new state:
  1. A landing meeting another hold's owned result waits (v20 `later`) only if that hold's
     actions have ended (it is landing); if its action still runs, the landing takes the node
     and the other hold computes its frame again when its own work or landing reads it.
  2. releaseFace: a frame owned by another hold that read this verdict as the screen showed it
     computes again for its owner (two holds, B lands first: p's B frame read a's unrevealed
     verdict false and kept "00").

ownership.test.js (all groupings): two holds, shared `isPending(a)`/`isPending(b)` memo + identity
chain 0/1/3, signal and async, both landing orders, superseding second write: `00|11`,
`10|01` / `01|10`, `11|00`, one question per key. cx1 (unrelated update keeps `1/true`), cx2
with 1/2/3/5 memos (one question per key). v38 fails cx2 (8), v40 fails cx1 + cx2 (7), v41 0.

All suites green (accept 84, adversarial 46, review 41, s57 23, pending 42, invalidation 132,
base-review 18, cost 36, demand 28, release 35, grouping 6, posture 96, landing-writes 58,
frame-identity 92 (v38: 10 fail), mirror 7 (v38: 1 fail), ownership 123); GROUPED ownership,
frame-identity, landing-writes, posture, release, mirror green; base green; retention 12/0.
Assessment 355/744 (= v40, +14 vs v35, 0 lost). Bench none/flight/hold level with v38 and v40
(min of 4 alternating runs; within ±4%). Size: engine 8,918 B br (+299 vs v38, +61 vs v40),
base 6,125 (flat).

## v42: independent landings and a bounded ownership walk (v41 fixes)

Reviewer (20:44Z) reproduced two v41 problems; keep the ownership direction, no new
ownership state.

1. Independent landings (D-9). `p = isPending(a)+isPending(b)` with a, b plain signals each
   driving its own rendered async memo; write a, flush, write b, flush, no actions; a answers
   first. v38 `00|11 -> 10|01 -> 11|00`; v41 `00|11 -> 11|00` in the one-effect layout (A waited
   behind B's owned `p`). Cause: v41 waited whenever the owner had no open action, but an
   ended (or absent) action does not make a hold a landing one.
   Fix: `landing(h)`: a hold is landing when it is ready, or when its actions have ended and
   every question it still waits on is a result it owns (its landing's own work). Only then does
   another landing wait (v20 `later`); otherwise it takes the node. Consults existing pending
   keys and `pvia`, no new state. Two cut versions tried on the way: "owner ready" broke
   sequential landings that wait on the first landing's own question (invalidation two-holds
   tests); "node's own question out" livelocked two initial F holds (each took p back from
   the other every round) and re-asked in the three-holds converge test (8 vs 5).
   Tests: ownership.test.js "sequential writes, independent async", signals and async memos,
   both answer orders, all groupings. v41 fails 5 checks (and 5 grouped), v38 and v42 pass.

2. `own()` was quadratic: each read got a fresh stamp and walked the chain again (identity
   chain of n memos: n(n+1)/2 visits). Now `own()` stops at a node the hold already owns
   (before descending), and a node visited and left alone is not visited again in the same
   round for the same hold (one stamp per hold per round, transient). Visits: chain of 160 =
   160 (latest), 319 (isPending), was 12,880; 50 hold readers of an unaffected chain of 40 =
   89, was 2,000. cost.test.js has both as scaling checks (`stats.own`).
   Held update through the chain (min of 15 x 50, action per update): chain 160 latest v38
   209 us, v41 717, v42 238; isPending 252 / 682 / 252; chain 40 all within noise.

All suites green, ownership 139 (grouped 27), cost 39; base green; retention 12/0.
Assessment 355/744 (= v41, 0 lost, 0 gained). Size: engine 8,993 B br (+75 vs v41: landing(),
the walk stamp, the `own` counter), base 6,131 (+6, counter).

## v43: landing as explicit state, ownership by propagation marking (two steps)

Reviewer (21:06Z) showed both v42 fixes were inferences that fail in other shapes: B's
question reading `isPending(b)`/`latest(b)` made `landing()` call B landing (A waited), and
`own()` was quadratic across alternating holds (1,600 / 6,400). Both facts are produced by
the scheduler and were being re-inferred afterwards.

### Step 1 (e9eacfe8): landing bit

`Group.landing` is set where commitStep starts a landing (`L = g`, after `prepare`). It is
arbitration only: no read consults it. `landingRes(s)` = `s.pvia` whose hold is landing;
pass0 waits (`later`) only behind a landing hold; a waiting landing is released when the
owner lands, drops, or stops landing. `landing()` and the `!open` rule are deleted.
Merge rule: the bit survives a merge only when the absorbed hold's work is already judged
(no open action, no pending question, e.g. the landing's own flush group); absorbing an
open action or an outstanding question clears it, and the next round re-decides. Tried:
AND (the landing's own propagation merged the round's F, cleared the bit, two initial F holds
ping-ponged); OR (the landing absorbed B's open action and kept the bit, so Y waited for B).
Test "landing hold merges with an ordinary hold (open action)": Y lands alone, then the merged
hold, one question per key (v38, v42 and the OR variant fail). Assessment 355 (0/0). Engine
9,020 (+27), base 6,131.

### Step 2: propagation mark replaces the ownership walk

pChange of a held node marks its observation readers (`om` = the hold, or `BOTH` once a
second hold marks it), continuing through plain readers that read ahead. A mark is a hint,
never ownership: it computes and asks nothing. A frame pass for g reading a node marked for
g (or BOTH) computes it for g first (`own`, no walk; an unmarked node is never visited). A
pass via g consumes only g's own mark; BOTH is cleared only when the node's proposal commits,
so A's use cannot discard B's need. No hold identities beyond one-or-many are retained.
Deleted: the recursive walk, ownG/ownR/ownE.

Work (cost.test.js, `stats.mark` + `stats.own`): chains 10/40/160 = 10/40/160 own visits;
50 hold readers of an unaffected chain 50; two holds alternating = clustered = 40/80 (v42
1,600/6,400); shared diamonds 12 (37 nodes): mark 51 + own 49; 48 (145): 195 + 193; wide
100: 301 + 200; wide 1000: 3001 + 2000. Asserted mark + own <= 3 per affected node.

Competing marks (ownership.test.js, both landing orders): A and B both rewrite in one flush,
so `v = isPending(x)+isPending(y)` is marked BOTH. A's frame reads v as A lands it (asked
once). B's need is kept, but with one proposal slot per node B's frame of v cannot coexist
with A's, so B's question reads the screen's v and is asked again at B's landing, as on v38
(known). Giving B its own frame there would need a second value slot (out of bounds). Found
on the way, pre-existing on v38: in this scenario A does not land when its action ends; A and
B land together and v keeps A's frame "01" (known). GROUPED: 4 of 24 layouts ask A's frame
twice in the A-first order (v43a identical; same scenario).

All suites green, ownership 188 + 13 known, cost 43; GROUPED frame-identity, landing-writes,
posture, release, mirror green; base green; retention 12/0. Assessment 355/744 (0 lost, 0
gained vs step 1). Held update through the chain (160, min of 15 x 50): latest v38 203 us,
v42 238, step 1 235, step 2 242; isPending 252 / 234 / 250 / 254. Sync bench level with step
1 (3 alternating runs; the commit-time mark clear is guarded so sync writes nothing).
Engine 9,084 (+64 vs step 1), base 6,133.

## v44: a frame computed for one hold is not the merged hold's (sync competing holds)

Reviewer (21:59Z) reduced competing marks to sync memos: `v = isPending(x)+isPending(y)`,
`ma = x/v`, `mb = y/v`, separate effects, two actions write 1 (then 2), end A, end B.
Main `2/00 2/00 00`; v38 and v43 `2/01 2/01 01` (both verdicts false). Single writes: v43
showed `1/11 0/01 01` when A landed (ma disagrees with v beside it).

Which world does that pass compute for? Traced (superseding writes, A ends): mb runs via A
(A's landing reached it through v), is held by B, reads B's `y` proposal (joins B, D-10)
and v as A lands it (A alone: `isPending(y)` true), computes `2/01`, merges A and B. The
pass's world is not fixed when it starts: each read decides for itself (a plain proposal
joins its hold, a verdict or owned result is judged against `via`), so the result mixes A's
landing with B's proposal. The merge then kept v's A-alone result (`01`) as the merged
hold's and committed it at B's end.

Two causes, two changes, no new state:
1. merge(): a result computed as one hold lands alone (`pvia`) that read a node the other
   hold changes (verdict, or value as committed) is computed again for the merged hold
   (pvia dropped, p1). The same rule merge() already applied to render effects ("an effect's
   frame computed one hold alone: merged, it shows the screen at the landing"); a link scan
   of owned members only.
2. The single-write tear: A's landing took v over from B's owned result; that drop told
   v's readers with no hold, so ma ran for no hold, read A's `x` proposal but v's committed
   value (owned results are read only by their hold's passes): `1/11` beside `01`. The
   takeover's drop now reaches readers with the pass's `via`.

Sync results: superseding writes `2/00 2/00 00` both orders (= main: holds merge, nothing lands
at the first end). Single writes: A lands alone `1/01 0/01 01`, then `1/00 1/00 00` (main
merges and shows nothing at A's end; ours keeps D-9 independent landing, no tear).
Async competing (questions in ma/mb): both land `2/00`, one merged question per key; the
pass that met both holds still asks `2/01` (A first) or `2/10` (B first) once before the merge
shows its world (main asks only `2/00`); pinned as known. GROUPED ownership now 0 failed
(v43: 4 of 24 layouts asked A twice).
Tests: ownership.test.js "competing holds, sync readers" (single/superseding x both orders:
landed values + no screen where a memo disagrees with v; v43 fails 6, v38 fails more),
competing marks rewritten for the merged outcome.
All suites green (ownership 208 + 7 known), GROUPED green, base green, retention 12/0.
Assessment 355 (0/0 vs v43). Sync bench level. Engine 9,125 (+41), base 6,134.

## v45: one world per frame pass (restart on a mixed read)

Reviewer (23:01Z): two more sync F-1 counterexamples on v44. Inline verdict (`v` a plain
function), superseding writes: v44 `2/00 2/01` (mb's pass computes `2/01`, triggers the merge,
but is not yet a member when merge() scans, so its invalid result is installed). One-sided
supersession (B writes 2 only): v44 `1/11 2/00 00` (ma runs with no `via`, reads A's proposal
beside the committed verdict).

Invariant: a pass cannot finish with observations from a different world than the proposals
it consumed; detected during the reads, before the computation can ask anything. Each frame
pass records the holds whose state it read as another world's (`ctx.out`: a verdict read as
pending, a landing result read as committed). It starts over (the existing restart, now
carrying the merged hold to run for) when it
- consumes the proposal of a hold in `out`;
- reads a hold's state as outside after consuming that hold's proposal;
- reads as `via` lands (verdict, latest, owned result) and has consumed, or then consumes, the
  proposal of another hold with work left (open action or question out).
A read that consumes nothing (a reader ahead reading a held value as the screen shows it,
D-25) records nothing and merges nothing. Render effect frames are exempt (they read other
holds as committed by design, grouping independence).

Matrix (ownership.test.js "one world per pass", 48 cases: inline/extracted verdict x read
order x/v and v/x x writes one/both/B-only x either end first; landed values + no screen
whose memos disagree on the verdict): v45 all pass, v44 fails 15, v43 29. Merged cases land
together as on main (`2/00`, `1/00 2/00`). Single writes land each hold alone (D-9), main
merges them. The async competing test no longer asks the mixed question (`2/01`).

Can the invariant remove v44's two changes? Tried each (scratch e45-noscan/notake):
- merge-time scan: still needed. Restart covers the running pass only; a pass that already
  finished coherently for A alone (inline: ma read `isPending(y)` as pending) becomes wrong when
  a later pass merges A and B. 6 sync tears without it.
- takeover propagation: the sync tear it fixed is now caught by the restart, but the async
  case asks `2/11` and `2/10` again without it: a reader reached by the drop with no hold reads
  an unowned verdict memo, whose value carries no world to conflict with.

Left (known, grouped only): layouts [ma v][mb] ask B's frame question `2/10` once before the
merge. mb's pass for B alone is coherent when it runs; ma's pass for B then finds ma holding A's
proposal (D-10) and merges. Entanglement is found in pass order, not at propagation; deciding
it when v's B result propagates to a reader holding another unfinished proposal would be the
next step. Screens are grouping-independent.

All suites green (ownership 257 + 6 known), GROUPED green, base green, retention 12/0.
Assessment 355 (0/0 vs v44). Sync bench 1-4% slower on chain/diamonds/fan (first cut allocated an
array per held read: chain100 +30%, fixed). Engine 9,306 (+181), base 6,153 (+19).

## v46: cancellation with mixed sync/async readers (no new rule)

Reviewer (23:38Z): `v` verdict memo, `ma = x/v` sync, `mb = y/v` async; A and B write 1, B
writes y back to 0 (nets out) with both open. v45 separate effects: `0/10 0/11 10` after the
cancel, then A's end merged A and B (`0/10 0/11 10`); one grouped effect: `0/10 0/10 10`,
then A landed `1/00 0/00 00`. Different committed x by layout.

Two causes, both existing rules applied to owned results (v41 ownership):
1. **The owner kept a node it no longer owned.** v's frame for B was owned (read as B lands).
   After the cancel, B's re-derivation of v reads no B state (y has no hold), so it is not
   owned, but pass0 still merged the pass's group with v's previous hold (B): v stayed B's.
   Separate layout: A's landing reached v and merged A with B (D-10 through a stale hold).
   Grouped: the effect frame's pass for the flush group computed v first, so v belonged to the
   flush group and A landed alone. Effect framing did not decide ownership; it only changed
   which pass reached v first while v still carried B's stale hold. Fix: when a pass of an
   owned result no longer reads as its owner lands, it leaves the owner's hold (removed from its
   members) instead of merging with it. Same as the existing render-effect rule ("it moves").
2. **Readers outside an owned result missed its commit.** mb's frame (flush group) read v as
   committed (owned by B, outside). v's verdict lane then committed 10 while v's proposal stayed;
   vChange told only display readers ("the proposal stayed: frame readers read it"), so mb's
   question 0/11 answered and landed with v = 10. Fix: when the proposal stays and it is an
   owned result, readers whose frame is not the owner's are frame readers of the committed
   value: p1, not p2.
Also: own() skipped only a node owned by g; it now skips any node already in g's frame and not
queued (a BOTH mark recomputed mb for the flush group after it had just computed there: one
duplicate question). Tried and dropped: forcing pChange when ownership ends (not needed), and
consuming marks by the pass's final hold (not needed once own() checks the hold).

Both layouts now: cancel `0/10 0/10 10`, A's end `1/00 0/00 00` (B has nothing left: A lands
alone, D-9; main merges and waits for B), questions 0/11, 0/10, 0/00 in both (main 0/10, 0/00;
the early 0/11 is pre-existing: y's value reaches mb before its verdict reaches v).
Matrix: "one world per pass" adds writes `cancel`, sync and async mb (64 cases; v45 passes as
written but fails 4 grouped). All suites green (ownership 297 + 6 known), GROUPED green, base
green, retention 12/0. Assessment 355 (0/0). Sync bench level. Engine 9,330 (+24), base 6,153.

## v47: a frame question on the committed verdict is superseded when the verdict lands

Reviewer (00:11Z): inline verdict, cancellation, controlled answers. After B nets y back, two
questions are out: `0/11` and `0/10`. Answering `0/10` then `0/11` left `0/10 0/11 10` with
nothing outstanding and `isPending(mb)` false (extracted verdict ignored the stale answer).

Why the obsolete question could commit: they are two different questions by design. The frame
(flush group) reads a verdict as the screen shows it (`cp`, still true until the verdict's lane
lands) and asks `0/11`; the display reads the live verdict and asks `0/10`. When the verdict
lane landed (with mb's display answer `0/10`), releaseFace re-derived the verdict's frame readers
except those ahead (with a display), so mb's frame question `0/11` was not superseded (no new
question id) and its answer committed over the screen. With the verdict extracted, v is the
reader releaseFace re-derives and mb follows through v.
Fix (existing supersession): releaseFace also re-derives an ahead reader whose display just
landed in that lane, when its frame belongs to a hold with no open action. Its frame read the
old verdict: the pass re-runs with the new one and the old question's answer is stale. (All
ahead readers: broke 18 tests where the frame is an action's hold.)
Tried and dropped: frame reads a hold-less verdict live (asks 0/10 in the frame, but the
extracted case still asks 0/11 first: y's value reaches mb before its verdict reaches v; and the
inline display asks 0/10 again); verdict reads no longer making a pass unclean (removed 0/11
in the inline case, broke 6 tests).

Test: ownership.test.js "cancellation, controlled answers" (inline/extracted x oldest/newest
answer first): whenever nothing is outstanding the screen is `0/10 0/10 10`; v46 fails inline
newest-first. Known: inline asks `0/10` twice (the frame re-asks the display's question after the
lane lands; the display pass read diverged verdicts, so its commit is not `current` for the
frame). Not equivalent yet: after the cancel, inline shows `0/11 0/11 11` until mb answers (mb
reads the verdict directly and joins its lane), extracted shows `0/10 0/11 10` (v's display lands
on its own); main shows `0/11 0/11 11` for both and asks `0/10` only.
All suites green (ownership 311 + 8 known), GROUPED green, base green, retention 12/0.
Assessment 355 (0/0). Engine 9,346 (+16), base 6,153. Sync path untouched.

## v48: a netted verdict travels through the frame

Ruling (reviewer via Ryan, 01:19Z/01:29Z): keep `cp` as committed screen state; stop using it
for the question a computing pass asks once the hold behind the verdict is gone (D-8); the
reveal still needs coordination (F-6); use the flush group, not B; no new mechanism for an
unrevealed verdict.

Model: a verdict can outlive the proposal that caused it.
- Frame read (P view, not the hold it runs for): `cp` while a hold or flight is behind the
  verdict, the live verdict when nothing is (B netted y back).
- stageVerdict: a verdict turning settled with no lane, hold or flight behind it is staged on
  the flush group (`pface` = F) instead of a new lane. It reveals when F lands (land() already
  calls releaseFace for its members), with everything computed from it.
- Screen and display reads of a verdict staged on a frame return `cp` until it lands (unrelated
  readers and mid-flight mounts see the committed verdict). `moved()` tells such a verdict's
  readers in the frame (p1) and not the display; moving back to `cp` before the reveal unstages
  it (a staging that held the verdict made a rewrite by B merge the flush group into B).
- releaseFace re-derives frame readers only for a lane reveal (frame reveals were computed live).
  v47's special re-derivation of ahead readers is gone.
- D-8 for a derived frame value: a frame pass that read no hold's proposal and computes the
  committed value proposes nothing (needed for B's rewrite: v recomputed 11 = committed but
  stayed a flush-group proposal and entangled B's next landing with A's).
Inline and extracted now agree: one `0/10`, the screen keeps `0/11 0/11 11` until it answers,
then `0/10 0/10 10` in one step (main's sequence). No 0/11 is asked.
Tests (ownership.test.js "netting, every screen": inline/extracted x none/mid-netting mount/
unrelated update reading the verdict/B rewrites before 0/10 answers; every screen asserted):
v47 fails 26 checks. Known: in the rewrite case extracted also asks B's frame question with the
screen's verdict first (1/11) before 1/10; B's 1/10 goes now or at B's landing by layout (S-51).
pending.test.js v12 pair: behavior unchanged (X never reveals, Y keeps true), but the two
histories no longer reach the same state (Y's flip back unstages `pface`): `cp`'s necessity
should be re-shown with another pair.
All suites green (ownership 368 + 7 known), GROUPED green, base green, retention 12/0.
Assessment 355 (0/0). Sync bench level. Engine 9,428 (+82), base 6,153.

## v49: only the revealing frame reads a frame-staged verdict live

Reviewer (via Ryan, 12-18 01:48Z): v48's live read was too broad. A fresh `copy = isPending(y)`
mounted mid-netting with an effect reading `[isPending(y), copy()]` showed `[true, false]`
(main delays the mount and shows `[false, false]`). "A pass computing for the frame that will
reveal the verdict reads the live verdict. Other passes do not acquire that privilege merely by
being frame passes." Use the existing `pface`; no new state; keep D-8 (a netted write) apart
from an equal derived result.

How `pface` tells the two apart: the revealing frame is the group `pface` names (F), and the
passes computing for it are the ones that group reached:
- `moved()` tells a frame-staged verdict's readers with via = `pface`; a node with no hold whose
  verdict is frame-staged reaches its value readers with via = `pface` too (pChange `takeVia`;
  before, the value change came with no hold and `reach()` nulled the pass's via, so an inline
  `mb` asked 0/11).
- P-view verdict read: live only when the pass's via is the `pface` group, and that read owns the
  result for that frame (`landingRead()`, pvia = F, like a verdict read as its hold lands). Any
  other P pass (a fresh mount, an unrelated memo starting to read it) reads `cp`, as screen and
  display reads already did.
- releaseFace re-derives verdict readers outside the revealing frame for frame reveals too (a
  memo that read `cp` before the reveal goes to false with it; it skips readers held by it).
- Moving back to `cp` before the reveal (B rewrites) unstages the verdict and drops what readers
  computed in that frame (drop, reached by the hold now behind the verdict, like a takeover). The
  display never moved, so it is not told: v48 re-asked B's answered question in the pending pair
  (`btrue`), and a told display asked the committed 0/11 again.
- v48's "D-8 for a derived frame value" (a hold-less P pass computing the committed value
  proposes nothing) is removed: D-8 stays the netted write's rule only. B's rewrite now works by
  ownership: the F-owned results drop, the hold behind the verdict marks and owns them again.

Results: mount mid-netting `[true,true]` then `[false,false]` with the badge's answer (combined
and split effects agree); unrelated memo `[true,"-"]`, `[true,true]`, then `[false,false]`.
No tear; main instead holds the mount back until the answer. Controlled-answer cancel: inline =
extracted = main. Rewrite: inline and extracted both ask 0/10, 1/10, 1/00 and land `1/00 1/00
00` (v48 extracted also asked 1/11). pending.test.js pair: Y asks m1, btrue, bfalse, m1 (v48 also
re-asked btrue). New tests "netting: fresh memo mounted / unrelated memo starts reading the
verdict mid-netting" (v48 fails both). All suites green (ownership 381 + 6 known), GROUPED
green, base green, retention 12/0. Assessment 355 (0/0, out-v49). Sync bench level. Engine
9,479 (+51 vs v48).
