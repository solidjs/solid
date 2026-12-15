# Two-phase prototype: results (12-15)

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
