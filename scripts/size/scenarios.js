// Import-cost scenarios for #2883, measured against the built prod artifacts
// (browser, and the server entry for the `server:` scenarios). Each entry is
// bundled by size.mjs with Rolldown (bundle.mjs): `path` is the entry (or,
// with `import`, the module a synthetic entry imports the named bindings
// from), `alias` routes bare specifiers to the built dists so nothing here
// touches the workspace dependency graph, `external` leaves specifiers
// unbundled, `platform` (default "browser") and `conditions` set how
// third-party imports resolve, and `limit` is the brotli cap on
// the eager entry chunk. Lazy chunks are reported, never counted. Limits
// carry a little headroom over the sizes at landing: a breach means
// tree-shaking regressed (or a deliberate feature landed — bump the limit in
// the same PR and say why).
//
// Minified allowance (2026-10-05): a PR fails a scenario only when it is over
// its brotli limit AND grew more than gate.mjs's MINIFIED_ALLOWANCE (20 B)
// minified over its base; over the limit within the allowance is brotli
// layout noise and passes with a warning. An optional `minifiedAllowance`
// overrides it per scenario. Limits are lowered (never raised) per RC by
// ratchet.mjs, which writes a dated `Ratchet` line above each one it moves.
//
// Recorded minified (2026-10-06): `capMinified` (floor-caps.json's
// `minified` for the floors) is the minified size measured when the limit
// was set; the allowance is measured against it rather than per PR, so
// growth cannot creep across PRs. Set it with the limit, from the same CI
// measurement. Seeded for every scenario from CI on next @ fff1615ee (Size run
// 37443080193), limits unchanged; the base comparison is the fail-safe for a
// limit without one.
//
// Bundler switch (2026-09-26): the harness measured with esbuild through
// size-limit until this date; it now measures with Rolldown, the bundler Vite
// ships, pinned exactly in package.json. Every cap was re-based on that day
// (table in the PR and in floor-caps.json's history); the dated notes below
// are esbuild numbers up to the switch and Rolldown numbers after it. The two
// track the same code — Rolldown's minifier lands ~3–5% lower — so the ledger
// stays readable across the seam, but deltas must not be read across it.
//
// Subpath aliases first: Rolldown's alias matches like Vite's — the first
// entry that equals the specifier or prefixes it at a `/` wins — so the bare
// `solid-js` entry would otherwise remap `solid-js/internal` (the seams the
// runtimes consume — packages/solid/src/internal.ts) to `solid.js/internal`.
const alias = {
  "solid-js/internal": "../../packages/solid/dist/internal.js",
  "solid-js": "../../packages/solid/dist/solid.js",
  "@solidjs/web": "../../packages/web/dist/web.js",
  "@solidjs/signals": "../../packages/signals/dist/prod/index.js"
};

// The three floor caps, the two server-component page caps and the two
// server-entry floors are FROZEN
// (size-reduction effort, 2026-09-26 — documentation/archive/plans/size-reduction-audit.md
// §A): they live in floor-caps.json, and check-floor-caps.mjs fails a PR that raises one
// without a `Size-Exception:` line in its body. Lowering is always allowed.
// The dated notes on each scenario below remain the ledger of how the
// floor got here.
// Each entry is { cap, minified }: the brotli cap and the minified size
// measured when it was set (the gate measures minified growth against it).
const floorFile = require("./floor-caps.json");
const floorCaps = Object.fromEntries(
  Object.entries(floorFile).map(([name, e]) => [name, typeof e === "string" ? e : e.cap])
);
const floorMinified = Object.fromEntries(
  Object.entries(floorFile).map(([name, e]) => [name, e.minified])
);

// Server-component PAGES (audit §1): everything such a page ships eagerly,
// nothing external — the frames client and the server-function transport
// resolve to their dists alongside solid-js/web/signals. The seroval codec
// is a dynamic import in both clients and a separate chunk in production;
// Rolldown splits it the same way, so it shows up in the report as a lazy
// chunk at its true size and stays out of the cap. (Under size-limit the
// specifiers resolved to a stub because esbuild did not split there.) The
// frames client's TRACES TIER (`@solidjs/web/frames/trace` — plan step C3,
// 2026-10-06: solid's container-trace materializer, reached through its own
// `solid-js/internal/container-trace` entry, plus the plugin's client half;
// the store engine's one edge into these pages) is its second dynamic import
// and reports the same way: `trace.js` is the tier + the engine, lazy, not
// counted; its REGIONS TIER (`@solidjs/web/frames/regions` — plan step C4,
// 2026-10-06: nested server-content regions) is the third, `regions.js`,
// and its ASSETS TIER (`@solidjs/web/frames/assets` — plan step C5,
// 2026-10-06: the stylesheet gate, module / typed preloads, inline styles)
// the fourth, `assets.js`, and its LIVE WIRE TIER (`@solidjs/web/frames/wire`
// — plan step C2, 2026-10-06: a `live()` loop's connection — join / open /
// supersede, the SSE reader, the lifetime told to the loop, the have-list
// ledger and the resume request) the fifth, `wire.js` — each lazy, not
// counted. (A bind tier, `bind.js`, was the fifth until binding slots were
// removed, 2026-10-16.) The "frames: eager client consumer" scenario measures the
// package; these measure the page.
// Subpath aliases first (see above) — the tier specifiers before
// `@solidjs/web/frames` and `solid-js/internal`, which would otherwise
// swallow them.
const pageAlias = {
  "@solidjs/web/frames/trace": "../../packages/web/frames/dist/trace.js",
  "@solidjs/web/frames/regions": "../../packages/web/frames/dist/regions.js",
  "@solidjs/web/frames/assets": "../../packages/web/frames/dist/assets.js",
  "@solidjs/web/frames/wire": "../../packages/web/frames/dist/wire.js",
  "solid-js/internal/container-trace": "../../packages/solid/dist/container-trace.js",
  "@solidjs/web/server-functions/client": "../../packages/web/server-functions/dist/client.js",
  "@solidjs/web/server-functions": "../../packages/web/server-functions/dist/client.js",
  "@solidjs/web/frames": "../../packages/web/frames/dist/client.js",
  "@solidjs/web/serialization/decode": "../../packages/web/serialization/dist/decode.js",
  "@solidjs/web/serialization": "../../packages/web/serialization/dist/serialization.js",
  ...alias
};

// The `solid` export condition (2026-10-08): how a Vite application resolves
// `@solidjs/router` — @solidjs/vite-plugin puts `solid` ahead of the client
// defaults (`['solid', ...defaultClientConditions]`), so the router's
// `exports["."]` selects `dist/index.jsx` and its per-module output (two of
// them JSX, compiled by the app's compiler — here the measured checkout's,
// hydratable, through the scenario's `compile`) instead of the flat
// `default` build, `dist/index.js`. The flat build is rolled up with
// `inlineDynamicImports`, which turns `data/events`' lazy
// `import("./serverForms.js")` — the server-form fallback — into a static
// edge to `data/action`, `data/query`, signals' `action` and the flight
// consumer; a Vite app ships that as a lazy chunk. Rolldown's own browser set
// is `["import", "browser", "default"]`; `conditions` replaces it, so the set
// is spelled out with `solid` first. Only the router has a `solid` condition
// in these graphs — seroval and everything else resolve as before.
const solidConditions = ["solid", "import", "browser", "default"];

// Observe tier (documentation/archive/plans/observe-tier-plan.md): the artifacts the
// `observe` export condition selects — wiring kept (attribution hook sites,
// owner labels, edge counters, the diagnostics channel), checks folded. Its
// scenario measures what a production observability build ships; the prod
// scenarios above it must not move because of the tier's existence.
// Subpath aliases are listed first: the bare `solid-js` entry would otherwise
// swallow `solid-js/attribution` (see the matching note above).
const observeAlias = {
  "solid-js/attribution": "../../packages/solid/dist/attribution.js",
  "solid-js/internal": "../../packages/solid/dist/internal.js",
  "@solidjs/signals/attribution": "../../packages/signals/dist/observe/attribution.js",
  "solid-js": "../../packages/solid/dist/solid.observe.js",
  "@solidjs/web": "../../packages/web/dist/web.observe.js",
  "@solidjs/signals": "../../packages/signals/dist/observe/index.js"
};

// The frames scenario measures the EAGER graph a server-component consumer
// ships: the frames client entry plus the server-function transport it
// carries. `@solidjs/web/serialization` (the seroval codec, ~13 KB gz) is
// external because it loads lazily via the host's `prepareData` hook — a
// static seroval import creeping back into either dist blows this limit
// (or fails resolution outright), which is the regression this guards.
// No `alias` spread: `solid-js`/`@solidjs/web` are external here, and the
// "@solidjs/web" alias would prefix-clobber the subpath specifiers before
// `external` could match them. Only the bundled transport needs routing.
const framesAlias = {
  "@solidjs/web/server-functions/client": "../../packages/web/server-functions/dist/client.js"
};
const framesExternal = [
  "solid-js",
  "solid-js/internal",
  // The traces tier: lazily imported by the frames client (plan step C3,
  // 2026-10-06) — external like the codec, so this scenario keeps measuring
  // the eager graph alone; its own `solid-js` entry rides with it. The
  // regions tier (C4), the assets tier (C5) and the live wire tier (C2)
  // likewise.
  "solid-js/internal/container-trace",
  "@solidjs/web/frames/trace",
  "@solidjs/web/frames/regions",
  "@solidjs/web/frames/assets",
  "@solidjs/web/frames/wire",
  "@solidjs/web",
  "@solidjs/web/serialization",
  "@solidjs/web/serialization/decode"
];

// Server entry (2026-09-30): what a server bundle (Vite SSR, a Worker) keeps
// of `@solidjs/web`. `solid-js` and `@solidjs/web` route to the artifacts
// their `node` export condition selects (dist/server.js); `solid-js/internal`
// has one artifact for every condition and re-enters `solid-js` through this
// alias. Nothing is external — seroval resolves from @solidjs/web's own
// dependency edge and is bundled, as the page scenarios bundle it (there it
// splits into a lazy chunk; the server entry imports it statically). The
// scenarios pin `platform: "node"` and Rolldown's node conditions without
// `development`, so seroval resolves to its production build.
const serverAlias = {
  "solid-js/internal": "../../packages/solid/dist/internal.js",
  "solid-js": "../../packages/solid/dist/server.js",
  "@solidjs/web": "../../packages/web/dist/server.js",
  "@solidjs/signals": "../../packages/signals/dist/prod/index.js"
};
const serverConditions = ["import", "node", "default"];

// RC.6 correctness reconciliation (2026-09-01): these caps were last
// reconciled before #3181's synchronous superseded-flight settle walk, the
// held-truth/optimistic-store follow-ups (#3146, #3147, #3178), and the
// hydration/DOM correctness batch (#3163, #3180, #3182, #3187, #3189).
// #3181 explicitly accepted its core-retained cost and updated the
// in-package treeshake budget, but this scenario gate was missed. The frames
// delta is the separately reviewed server-function transport hardening.
// Limits below are the measured Linux CI/local artifacts rounded up to the
// next 0.01 kB; this is a ratchet reconciliation, not additional headroom.
//
// Delegated EventListenerObject parity (#3206): scenarios retaining the
// delegated dispatcher pay for object-form invocation and for clearing a
// replaced bound tuple's data slot. Linux CI/local measurements are rounded
// to the next 0.01 kB at the affected limits below.
//
// Own-property parity (#3204): style and spread now match SSR for inherited
// attributes, children, and refs. The affected client scenarios are likewise
// rounded up to the next 0.01 kB.
//
// Post-RC.6 audit (2026-09-02): #3226's pending-source ownership fix is
// core-retained, adding 12 B to isPending/latest and up to 16 B to hydrating
// builds on Linux. The remaining caps are ratcheted to the larger of the
// measured Linux CI and macOS artifacts, rounded up to the next 0.01 kB.
module.exports = [
  {
    name: "signals: core floor (createSignal/Memo/Effect/Root/flush)",
    path: "../../packages/signals/dist/prod/index.js",
    import: "{ createSignal, createMemo, createEffect, createRoot, flush }",
    // loadingValue (commit #0): 7.1 -> 7.35 KB, measured at 7.18 KB. The
    // loading window lives on always-retained paths by construction — it's
    // an OPTION on createMemo/createSignal, so its support (the `_loading`
    // field, the window checks in recompute/handleAsync, the parking of
    // unready sources without read-visible pending) is reachable from the
    // core entry points and cannot shake based on usage. ~110 B brotli after
    // a dedupe pass (parkLoadingWindow shared by recompute's catch and
    // handleError, hoisted instanceof, unconditional window clears); the
    // alternatives (a STATUS_UNINITIALIZED ride-along, null-slot hooks)
    // either break the born-committed invariant or don't shake anyway.
    //
    // 2.0.0-rc: 7.35 -> 7.45 KB, measured at 7.32. Per-commit: flatten
    // promise-of-AsyncIterable (66accfb8, ~+100 B — the deferred pump,
    // el-targeted close registration, and in-flight identity guards all sit
    // on handleAsync, which every async-capable entry retains) plus the
    // effect-phase read gating (#3006, ~+15 B). A textual dedupe pass on the
    // flatten path (shared NotReady tail / probe / disposal push) measured
    // NEGATIVE under brotli — repeats compress nearly free, indirection adds
    // unique tokens — so the bytes are the feature's real cost.
    //
    // Stage-3 hot-path batch (pre-release ratchet): 7.45 -> 7.85 KB, measured
    // at 7.70. The perf rework trades bytes for monomorphic speed on the
    // core loop: node-shape alignment + presence bits (88a856d8), the
    // cold-field extension split `_x` (7bde47fe, 97d7a277, ece1cc77,
    // 46d7d325, e89a66d3), the signal-literal diet + `_transition` return
    // (f895a3bf, 8b38e874), the staged-rewrite fast path (f1a35423), the
    // companion-walk gate (#3038, debc22b9), and the #3042/#3043 transition
    // fixes. Verified the prod chunks carry no dev diagnostics — this is
    // the batch's real retained cost, accepted for its runtime wins.
    // Re-audit-5 hardening ripple (2026-08-27): the mergeTransitionState
    // stash move + stamp retarget and the dispatch snapshot marks are
    // core-retained — a few dozen brotli bytes on every scenario.
    //
    // #3122 eager iterator teardown (2026-08-31): 7.9 -> 7.91 KB, measured
    // at 7.903. The _flightTeardown release sits on recompute's supersede
    // path, which the core loop always retains. Conscious bump — see the
    // in-package treeshake budget note.
    //
    // #3164 fold ruling (2026-08-31): 7.91 -> 7.95 KB, measured at 7.94.
    // read()'s A17-for-held-truth arm (fold-staged truth masked from
    // ordinary readers under a live optimism-retaining transition) plus the
    // GlobalQueue._heldTruthMasked hook slot. The mask's ledger and the
    // transition-optimism probe live in the optimistic module behind the
    // hook — the floor pays only the guarded call site.
    //
    // Fold relocation pass (2026-09-01): 7.95 -> 7.94 KB, measured at 7.93.
    // heldTruthNodes + transitionHoldsOptimism moved from scheduler.ts into
    // the optimistic module, and read()'s latest()/authoritative-read
    // exemptions moved inside the hook (which now takes the observer) —
    // the floor keeps only `config-gate && hook?.(el, c)`.
    //
    // Patch-channel removal (2026-09-02): 8.02 -> 7.98 KB, measured at
    // 7.95. The channel is deleted from next — regions own value delivery,
    // the unified-For design owns structure — reclaiming the store write-path emission seams retained by the core floor.
    //
    // Store create-floor diet (2026-09-04): 7.98 -> 8.00 KB, measured at
    // 7.995. The slot-node unobserved dispatch sits on the two core sweep
    // sites (unlinkSubs, sweepTransientStoreNodes): a config-flag branch to
    // the ONE shared hook. slotSignal itself shakes out of storeless
    // bundles; these ~15 B buy the store scenarios their per-node closure/
    // NodeExtension diet (see the createStore note).
    //
    // Contested-effect re-derivation (#3322, 2026-09-09): 8.00 -> 8.10 KB,
    // measured at 8.07. Effects have one value slot and do not entangle
    // transactions, so a second live transaction (or mainline) recomputing a
    // shared render effect overwrote the value the first still owed a run
    // for, and its silent commit then published it. Effect._valueTransition
    // stamps the owner, contestEffect records the effect on the owed
    // transaction(s), finalizePureQueue re-dirties them ahead of the heap
    // run; read()'s signal fast path gains the stale-reader mask for foreign
    // staged writes the slow path already had. ~+240 B minified, all of it
    // core: the clobber happens in recompute and the fix IS commit ordering.
    // Every scenario below moves by the same ~70-90 B.
    //
    // Effect ownership on finalize re-entry (#3319, 2026-09-09): 8.10 -> 8.18 KB,
    // measured at 8.146. finalizePureQueue captures the batch it started with
    // and no longer commits/reverts a batch that a commit hook, boundary
    // sweep or recompute handed to an entered transaction (the PR's guard),
    // while a completing transaction with a separate ambient batch still
    // settles its own containers. Effects then follow the #3322 owner stamp:
    // in a flush whose finalize entered a transaction, runEffect leaves runs
    // owned by a still-held transaction queued for the next gate to park,
    // and applies everything computed mainline. ~+166 B minified; the coarse
    // alternative (park the whole flush) measured +70 B but left the write
    // that caused the flush readable while its own render stayed stale.
    // Lanes are exempt by construction (they never enter the ordinary queue).
    // Firewall child chain doubly linked (#3351, 2026-09-10): 8.18 -> 8.22 KB,
    // measured at 8.181 (was 8.152). `_prevChild` on the signal literals (both
    // tiers) plus linkFirewallChild/unlinkFirewallChild: a projection leaf the
    // unobserved sweep drops now leaves the chain in O(1) instead of being
    // retained (with its last value) for the projection's lifetime.
    //
    // Lane authority (#3335, #3334, #3330, #3331, A15 re-rule; ported from
    // #3347 onto `next` @ 4935c7dd, 2026-09-11): 8.19 -> 8.37 KB, measured at
    // 8369 B against `next`'s 8188 (+181 B). Core-retained seams of the lane
    // fixes:
    // read()'s override arm (superseded-node selection hook), the reveal
    // carve-out gated on input visibility (three bit tests, one lane hook,
    // `heldFromStale` recording late readers for the commit replay),
    // commitPendingNode marking a still-pending node's inputs published,
    // recompute's stale-recording drop, runEffect's lane-less owner gate,
    // the provenance carrier (`origin`) captured per flight and re-armed at
    // the landing, INV-11's compare-slot term, setSignal's authoritative
    // store-landing dispatch, the contested re-derive deferred past a
    // reverting settle. The decision logic (supersession, provenance
    // comparison, lane demotion, replay gating, the landing) lives in
    // optimistic.ts and shakes out of this floor. In-package floor 22,252 ->
    // 22,737.
    //
    // Conditional pending recovery (#3371, 2026-09-11): a memo that drops
    // a pending source and recovers to an unchanged value retires that
    // source from the dependents it orphaned (settlePendingSource takes a
    // `source`; retryReaches is core-retained as the alternate-path
    // guard). +191 B minified in the in-package floor (22,457 -> 22,648);
    // measured here at 8428 B against the 8.40 KB cap.
    // Second write while an async chain is in flight (#3373/#3376, #3375,
    // #3374; 2026-09-12): 8.45 -> 8.50 KB, measured at 8471 B against
    // `next`'s 8428 (+43) — a landing retires only its own pending entry
    // (`landStatus`), a fresh flight drops inherited entries, the
    // transaction tests a source's own flight by its self entry, and the
    // stale-reader carve-out joins the reporters of a node the transaction
    // waits on. +132 B minified in the in-package floor (22,648 -> 22,780).
    // Boundary reset ends the hold (#3375 ruling, 2026-09-12): 8.50 -> 8.55 KB,
    // measured at 8507 B against 8471 (+36) — a reporter behind a collecting
    // loading boundary no longer blocks its transaction, and parked
    // transactions can be woken for re-judgement (`wokenTransitions`, entered
    // from the finally of an idle pass). +135 B minified in the in-package
    // floor (22,780 -> 22,915).
    // Held reader disposed / lane direct-commit over a stale hold (#3372,
    // #3377; 2026-09-12): 8.55 -> 8.60 KB, measured at 8556 B against 8507
    // (+49) — the disposal wake site and the lane hold drop. +58 B minified
    // in the in-package floor (22,915 -> 22,973).
    // Lane release + shared hole (#3426, #3427, #3407; 2026-09-14): 8.60 ->
    // 8.65 KB, measured at 8628 B against `next`'s 8572 (+56) — the hold
    // check prunes dead reporters itself (`sourceObserved`, shared with the
    // settle verdict and the landing), the action body's end starts the
    // correction (`_acted`, the `_endOptimism` hook from flush), and an
    // effect's recompute no longer re-enters its stamp: a landing folds in
    // every transaction waiting on the flight (`enterWaiting`) instead.
    // +137 B minified in the in-package floor (23,058 -> 23,195).
    // Held-input rules (#3408, #3410; 2026-09-14, on top of #3434): 8.65 ->
    // 8.70 KB, measured at 8685 B against `next`'s 8628 (+57) — `enterStagedRead` on read()'s value
    // selections and the deferred dependency trim; see the core floor note.
    // Overlapping flights (#3443, #3444; 2026-09-14, on top of #3442): 8.70 ->
    // 8.75 KB, measured at 8718 B against `next`'s 8691 (+27) — pending
    // propagation onto a memo another transaction HOLDS enters its
    // transaction (`initTransition` at notifyStatus's dependent walk, keyed on
    // STATUS_PENDING / a staged value, not the stamp alone), and a
    // lane-dirtied zombie runs instead of being cancelled; +54 B minified in
    // the in-package floor (23,365 -> 23,419). The first cut (stamp-only
    // entanglement) fit at 8690; the holds carve-out is what tips the cap.
    // Born held (A29 creation-time form, 2026-09-14): 8.70 -> 8.85 KB,
    // measured at 8796 B against 8691 (+105) — a memo or effect created from
    // mainline while a hold is live stages INTO the transaction instead of
    // committing (recompute), the read-side "no committed value" rule, the
    // commit-time init, and enterStagedRead's pass-scoped path (no ambient
    // entry from creation code: an unrelated write after the mount stays
    // mainline). +316 B minified in the in-package floor (23,365 -> 23,681).
    // Rebased over #3443/#3444 (2026-09-15): measured at 8820 B against
    // `next`'s 8708 (+112); 23,419 -> 23,753 minified.
    // Async landing keeps the committed frame's deps (A30 landing arm,
    // #3461, 2026-09-15): 8.85 -> 8.90 KB, measured at 8851 B against
    // `next`'s 8849 (+2, brotli noise for a moved call: asyncWrite's
    // trimStaleDeps now runs after the write, only when the landing
    // published; 0 B minified in the in-package floor, 23,752 flat).
    // Superseded source keeps blocking (#3462, 2026-09-15): transitionComplete
    // judges a reporter's source by a non-empty `_pendingSources`, not the
    // self entry alone; -2 B minified (23,750), measured at 8855 B on top of #3464 (8851).
    // A28 — writes visible at flush, read-side (2026-09-15, rebased over #3464–#3471):
    // measured at 9,102 B against `next` (+204 B). `unflushedValue` and its exemptions,
    // the flushed-value selection arms and late-linker latch, `_flushedStaged` for
    // held rewrites, CONFIG_PROMOTED, the companion re-sync at flush start (lazy
    // companions join it), the override arm's flush gate; the write-path arms are cold
    // helpers and the read sites test one module flag, keeping the write loop at
    // parity. +728 B minified in the in-package floor (23,752 -> 24,480).
    // Hold-consistency batch 2 (#3479, 2026-09-15; #3456 #3458 #3460 #3463 #3469):
    // measured at 9,266 B (+164 B on A28's 9,102). All core-retained: recompute's
    // re-park sweep over the sources a pass stopped carrying; `heldFromStale`
    // notifying a first observer's pending up its queue chain; `reporterBlocksSource`
    // walking a zombie's owner chain to the transaction staging its removal (+ the
    // `verdict` argument through `sourceObserved`); `heldTrims` deferring an unchanged
    // pass's dep trim to the flush verdict; and read()'s override arm folded to one
    // engine hook (`_overrideRead`, absorbing `_supersededRead` and carrying the lane
    // outside-view rule, whose body sheds with the engine). +358 B minified in the
    // in-package floor (24,478 -> 24,836). Golf measured: terser source compressed
    // WORSE under brotli (9,253 -> 9,301); the hook fold is the one that held.
    // Lanes stage (#3479 review, 2026-09-15): measured at 9,298 B (+32 B; 9,292 with
    // recompute's derived-override posture branch, 2026-09-16 — noise). The
    // recompute publish arm routes an optimistic-dirty memo through the
    // `_laneOverride` engine hook and its override test admits a derived one;
    // the rest (laneOverride, the derived arms in the verdict, lane and status
    // modules) sheds with the engine.
    // Reporter-liveness fix rebased over `_parent` mangling (#3495 + #3496,
    // 2026-09-16): measured at 9,379 B. The signals floor is unchanged
    // minified; the combined property names shift brotli layout.
    // A projection's leaf companions die with it; latest() of a dead leaf creates
    // none (spec O5, 2026-09-16): 9,393 B (+13 over the cap); +104 B minified in
    // owner.ts (core floor), the shadow retirement lives in verdict.ts.
    // One `unflushed` for signal and store (spec O4, 2026-09-16): 9,418 B (+18 over
    // the cap); CONFIG_ADOPTED_UNFLUSHED set at adoption, cleared by the carrying
    // flush; +56 B minified in the signals floor (25,193 -> 25,249).
    // Move 3b, one implementation per rule (#3523, 2026-09-17), rebased over
    // #3518/#3522: readerSeesCommitted / visibleOverride (step 1, merged as
    // #3515), the store's node reads through it (step 2), recordStaleReplay
    // (step 3), A29 at the store's untracked paths (step 4), S7, one ownership
    // relation ownsHold (6b) and serve() — Rule 1's one slow selection (6c).
    // Core minified: +31 (replay helper) +1 (enterStagedRead null node) +44
    // (ownsHold, not inlined) +88 (serve wrapper/parameter/guard) = +164 B.
    // Five store/signal divergences fixed (posture-store-parity S4, S5, S7, S8;
    // S6 ruled and deferred); every paired matrix state row-identical.
    // Measured at 9,489 B (+39 over the rebased cap).
    // A write is a proposal (A34, #3494 / #3519 review, 2026-09-17): 9,543 B against
    // `next`'s 9,489 (+54 B). Core-retained: `batchJoins` (a held node's
    // mainline write records the join and schedules; drained inside flush's
    // try, the fast sync path defers to it), the adoption loop's no-proposal
    // drop (signals and writable memos, through commitPendingNode), a
    // kept-tail pending mark re-deriving its subscriber (A30), and
    // reporterBlocksSource following `_pendingSources` one hop.
    // Born held exempts boundaries (A29 amended, #3540, 2026-09-18): 9,613 B
    // against `next`'s 9,567 (+46 B). Core-retained: `underFreshLoadingBoundary`
    // (the queue-chain walk to the nearest pending-collecting boundary),
    // enterStagedRead taking the staging path inside a flush for a pass under a
    // fresh boundary (the mainline and in-flush arms folded to one predicate),
    // recompute's born-held arm restaging a re-pass instead of re-queuing it
    // and telling the fresh boundary (queue.notify with a NotReadyError), and
    // `spectating` refusing the entry (enterStagedRead) and the staged-only
    // value (serve) for the boundary's priming read. +169 B minified in the
    // in-package floor (25,660 -> 25,829). Relocation measured NO-WIN: the
    // walk behind a `GlobalQueue` slot installed by boundaries.ts saved 8 B
    // here and cost the boundary-using app scenarios 50-70 B each.
    // rc.10: on follows the frame (#3540): 9,653 B against `next`'s 9,640
    // (+13 B) — the re-arm drain moves from finalizePureQueue to `flush`,
    // after the heap and before the verdict (`drainRearms()` + heap re-run;
    // `_endOptimism` moved ahead of it), and `notifyOnLane` (the display-ahead
    // swap's lane-channel notification). The DEV-only after-the-fact
    // LOADING_ON_OUTSIDE_HOLD sweep is 0 B here (its own shaken function).
    // Boundaries are not retained by this floor.
    // Lazy memo relink + dead-owner freeze (#3555, 2026-09-22): 9,685 B
    // against `next`'s 9,675 (+10 B; 15 B under the cap, which is unchanged).
    // Core-retained: `linkChild` (the one head link shared by createOwner,
    // setupComputedNode and prepareComputed's auto-dispose reawaken, with its
    // zombie guard), the freeze branch in prepareComputed (a dormant node
    // read under a disposed owner drops AUTO_DISPOSE and returns instead of
    // recomputing, #3024), and disposeChildren detaching the chain before
    // its loop, pointing each drained child's prev at itself and reading its
    // next sibling after its disposal. +63 B minified in the in-package
    // floor (26,054 -> 26,117); the rest is mangler/brotli layout.
    // Held truth masks lane passes only (#3164 ruling, #3568; 2026-09-22):
    // 9.70 -> 9.75 KB, measured at 9,711 B against `next`'s 9,685 (+26 B).
    // Core-retained: readerSeesCommitted's CONFIG_HELD_TRUTH arm gains a
    // `currentOptimisticLane !== null` term — deriving readers of held truth
    // fall through to the A29 arm instead of being served committed. +10 B
    // minified in the in-package floor (26,117 -> 26,127); the rest is brotli
    // layout. The store twin (`heldTruthMasked`) is in the store module:
    // + createStore is -5 B, isPending/latest -45 B (mangler/brotli layout).
    // A node disposed during its own pass stays disposed, the pass void
    // (#3621, 2026-09-23): 9,733 B against `next`'s 9,724 (+9 B; 17 B under
    // the cap, which is unchanged). Core-retained: recompute's `finally` mask
    // (and updateIfNecessary's) carries REACTIVE_DISPOSED — the bits are
    // free — and recompute returns on it after the body: `clearDeps` (the
    // reads after the `dispose()` call re-linked the dead node to its
    // sources), the flight retire (`_inFlight = null`, so a promise the body
    // returned after disposing lands on a retired identity), and the lane
    // restore. +72 B minified in the in-package floor (26,193 -> 26,265).
    // + createStore is -22 B, isPending/latest -5 B (mangler/brotli layout).
    // A held derivation is not a proposal (#3612, 2026-09-23): 9.75 -> 9.80
    // KB, measured at 9,792 B against `next`'s 9,733 (+59 B). Core-retained:
    // `setMemo` asks `heldDerivation` up front — the node is stamped by
    // another transaction and neither it nor its `_firewall` carries
    // REACTIVE_MANUAL_WRITE — and on a hit resolves an updater against the
    // committed value, takes the A34 join as before, and `rederiveHeld`s
    // (DIRTY + enqueue) instead of masking; updateIfNecessary's post-pull
    // wipe now carries the mask, which is state, not scheduling (a
    // `latest()` probe must not decide proposal vs prev). +150 B minified
    // in the in-package floor (26,265 -> 26,415); the store twin is in the
    // store module (see + createStore).
    // Stage 8 Phase A live transport (#3653, 2026-09-25): 9.80 -> 9.82 KB,
    // measured at 9,810 B against `next`'s 9,778 (+32 B; 10 B over the
    // cap). The one signals change: `setSignal` asks `captureWriteSnapshot`
    // while hydration's snapshot capture is active — a first write during
    // capture to a plain signal with no snapshot (created before the pass)
    // records its pre-write value and is held like any other write. The
    // cold half is a function; the hot path pays one `snapshotCaptureActive`
    // read. +120 B minified in the retained core (same +120 in every
    // scenario below). Store engine, solid, web: 0 B.
    // A lane frame is the run's (#3662, 2026-09-26): 9.82 -> 9.94 KB,
    // measured at 9,922 B against `next`'s 9,800 (+122 B; 102 B over the
    // cap). Core-retained: recompute's parking site flags an effect's lane
    // pass's parked frame CONFIG_LANE_FRAME instead of queuing/stamping the
    // node for the action's commit, its tail releases an older frame's
    // zombies for a lane pass as for a contested mainline pass (the reported
    // keyed-Show disposal) and leaves a lane frame parked, the lane's render
    // entry the parking site pushes drains the frame ahead of the new frame's
    // effects (cleanups before side effects), `cancelZombieRecompute`
    // skips the #3444 exception for its members (`laneZombie`),
    // `reporterBlocksSource` reads the lane's transaction for them, and
    // `commitPendingNode` clears the flag. +209 B minified in the in-package
    // floor (26,440 -> 26,649): the #3444 skip is 89 B, the #3463 liveness
    // 38 B, the rest is the flag's parking (with the drain entry), tail and
    // commit sites. Every scenario below moves by +52..+113 B brotli (the
    // same retained core).
    // Bundler switch, esbuild -> Rolldown 1.2.11 (2026-09-26): 9922 -> 9506 B
    // on the same artifacts (next @ cad2ce724); cap re-based to 9.51 KB, measured
    // rounded up to the next 0.01 kB. Deltas across this line are not comparable.
    // Rebased onto `next` @ ee49b3eee (2026-09-28): 9506 -> 9508 B (+2 B) — the
    // three signals fixes that landed since the switch was measured (#3678 F3/F5,
    // #3684 F6, #3682 F1; the esbuild notes above record them), now Rolldown-measured;
    // cap 9.51 KB, measured rounded up to the next 0.01 kB.
    // Size-Exception (#3733, 2026-10-01): 9.51 -> 9.53 KB, measured at
    // 9,527 B against `next` @ 309b08730's 9,508 (+19 B; +52 B minified).
    // `masked()` in heap.ts compares the node's `_manualWriteTime` to
    // `clock` beside REACTIVE_MANUAL_WRITE at both heap inserts, so a manual
    // write to `createSignal(fn)`/`createStore(fn)` refuses only its own
    // frame's re-run instead of the whole hold; `markRefresh`'s same-tick arm
    // folds into it. Clearing the flag instead would need a per-flush list
    // and would break A34's proposal discriminator.
    // Accepted by the maintainer. The cap is frozen again at 9.53 KB.
    // Rule B (#3733, 2026-10-01): 9.53 -> 9.51 KB, measured at 9,492 B
    // against `next` @ 3ed381009's 9,527 (-35 B; -80..-82 B minified). Derived
    // writes apply first, then derivations re-run: the frame-scoped mask
    // above is gone (no heap refusal, no `_manualWriteTime`, no
    // `deleteFromHeap` in the setter). Reverts the #3740 raise. The cap is
    // frozen again at 9.51 KB.
    // Size-Exception (fuzz Batch A, #3801, 2026-10-05): 7.33 -> 7.35 KB,
    // measured at 7,338 B by CI against `next` @ b0bad0267's 7,319
    // (+19 B; 8 B over the cap; +56 B minified) — fuzz Batch A
    // F3/F4/F9/F10-11/F13 (+56 B minified batch on the core floor: landing
    // re-judge +11, blockedBy errored tail +16, verdict settle +16, born-held
    // lane re-stage +13, verdict pull +1). Cap set at measured + 10 B rounded
    // up to 0.01 KB. Accepted by the maintainer (2026-10-05). The cap is
    // frozen again at 7.35 KB.
    // Ratchet (2026-10-06, seed, next @ fff1615ee, Size run 37443080193): cap
    // unchanged at 7.35 KB, recorded minified 20,133 B (first record);
    // CI-measured at 7,361 B (20,133 B minified). Lower only: cap at measured +
    // 10 B rounded up to 0.01 KB; recorded minified never raised.
    // Size-Exception (first-pass lane seating, #3869 — #3835/#3851,
    // 2026-10-07): 7.35 KB -> 7.40 KB (floor-caps.json), measured at 7,384 B
    // by CI (Size run 37642512669) against `next` @ 53ef0e69e's 7,374 (+10 B;
    // 34 B over the cap; +34 B minified, 20,144 -> 20,178; recorded 20,133 ->
    // 20,178) — the signals core: a first pass seated in its creator's guess
    // lane, the verdict-lane filter, lane work over a pending flight entering
    // (#3843), a verdict lane's mount born held for a staged read, and
    // verdict-lane stagedReaders. Cap set at measured + 10 B rounded up to
    // 0.01 KB. Accepted by the maintainer 2026-10-07. The cap is frozen again
    // at 7.40 KB.
    // Size-Exception (a new async memo created over a hold lands its first
    // answer into it, #3800, 2026-10-07): 7.40 KB -> 7.45 KB (floor-caps.json),
    // measured at 7,432 B by CI (Size run 37684843282) against `next` @
    // dafad1db3's 7,382 (+50 B; 32 B over the cap; +139 B minified, 20,177 ->
    // 20,316; recorded 20,178 -> 20,316) — the signals core: a pending first
    // pass records the transaction it was born into (`_bornIn`), and its first
    // landing stages into it while it is live (`liveTx`, `holdNode`). Cap set
    // at measured + 10 B rounded up to 0.01 KB. Accepted by the maintainer
    // 2026-10-07 on the condition hello world stays under 10 KB. The cap is
    // frozen again at 7.45 KB.
    // Size-Exception (a Show branch mounted by a held write reads its own
    // transaction, #4010, 2026-10-13): 7.45 KB -> 7.48 KB (floor-caps.json),
    // measured at 7,468 B against `next` @ be845cb9's 7,443 (+25 B; 18 B over
    // the cap; +89 B minified; recorded 20,316 -> 20,436) — the signals core:
    // `holdFrame` tags a held frame's members (CONFIG_HELD_FRAME) so
    // `recompute`, `frameRead` and `stagedScreen` serve them their transaction
    // instead of the committed screen. Cap set at measured + 10 B rounded up to
    // 0.01 KB. Accepted by the maintainer 2026-10-13; hello world stays under
    // 10 KB at 9,966 B. The cap is frozen again at 7.48 KB.
    // Size-Exception (createDeferred, D-40, #4067, 2026-10-14): 7.48 -> 7.50 KB (floor-caps.json)
    // (20,436 -> 20,469 B minified), measured at 7,481 B against `next`
    // @ 0109a56 — +14 B minified: the D11 check in `recompute`'s held-node
    // arm (a held deferred re-pass joins nothing, 12 B) and the
    // `REACTIVE_REASK` mask (2 B); `next` already sat 18-19 B over the
    // recorded minified. Cap set at measured + 10 B rounded up to 0.01 KB.
    // Accepted by the maintainer 2026-10-14. The cap is frozen
    // again at 7.50 KB.
    // Size-Exception (a held error waits for its frame, D-41, #4085, 2026-10-15):
    // 7.50 -> 7.67 KB, measured locally at 7656 B against `next` @
    // 4a1ed17's 7484 (+172 B; +437 B minified, 20469 ->
    // 20906) — the signals core: an error a held node finds is staged like a
    // value and published at its frame's commit, a shown error stays the
    // display through its retry, `latest` throws a staged error. Cap set at
    // measured + 10 B rounded up to 0.01 KB. Accepted by the maintainer
    // 2026-10-15 (golf first, then raise by what is left).
    // Ratchet (2026-10-15): 7.67 KB -> 7.25 KB, recorded minified 20,906 ->
    // 19,773 B; measured locally (linux) at 7,238 B (19,773 B minified). Lower
    // only: cap at measured + 10 B rounded up to 0.01 KB; recorded minified
    // never raised.
    // Stale staged error cleared on re-run (#4109, 2026-10-19, over next @ fda29a4c): 7.25 KB -> 7.27 KB, measured in CI at 7,257 B brotli / 19,827 B minified (+37 B minified over next): a re-run pass drops an earlier pass's staged error before it computes, so a recompute that no longer throws does not publish the old one. Correctness; Size-Exception accepted by the maintainer (2026-10-19). Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Lazy memo read through a rebuilt child memo (#4142, 2026-10-19, over next @ a9b9f9e4, accepted by the maintainer): 7.27 -> 7.35 KB, recorded minified 19,827 -> 19,934 B, measured locally (linux) at 7,336 B brotli / 19,934 B minified (+107 B minified over the recorded size): a disposal during a pending pass defers releasing lazy memos until the pass ends, so a memo the rebuilt child reads again is not released and re-run. Correctness; CI re-bases.
    // Every comparator call guarded, default comparators on a fast path (#4111, 2026-10-20, over next @ 6371b910): cap 7.35 KB unchanged, recorded minified 19,934 -> 19,962 B (+28 B), measured in CI at 7,338 B brotli. `isSame` is the one guarded comparator call (a NotReady read is a change, any other throw goes to the node's boundary, A3), with `isEqual` on a fast path so the propagation benches keep next's speed. Size-Exception accepted by the maintainer (2026-10-19). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // Writable memo write clears its error without a torn read (#4110, 2026-10-20, over next @ 7014aca4, accepted by the maintainer): 7.35 -> 7.39 KB, recorded minified 19,962 -> 20,021 B, measured locally (linux) at 7,374 B brotli / 20,021 B minified (+59 B minified over the recorded size), which includes #4163's +9 B merged without re-recording: a write to an errored writable memo recovers it at commit and keeps the error shown until then, and clears an error a pass staged under the same hold. Correctness; matches CI's numbers.
    // Verdict-mount lane provenance for nested first passes (#4166, 2026-10-20, over next @ 5a4b2e85): cap 7.39 KB unchanged, recorded minified 20,021 -> 19,991 B (-30 B), measured in CI at 7,350 B brotli. A module-local laneRoot carries the mount's lane through nested first passes, gated on the lane engine, so bundles without it shrink. Size-Exception accepted by the maintainer (2026-10-20). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // Throwing cleanups no longer abort teardown (#4213, 2026-10-21, over next @ a2a5b6f8): 7.39 KB -> 7.44 KB, recorded minified 19,991 -> 20,137 B (+146 B), measured in CI at 7,426 B brotli. Every onCleanup and effect cleanup runs when one throws; the first error is rethrown by a root's dispose() or at the end of the flush. Size-Exception accepted by the maintainer (2026-10-21). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // A frame node re-run outside its hold re-derives the readers of the staging it replaces (#4378, 2026-10-28, over next @ b68942ca): cap unchanged, recorded minified 20,137 B unchanged, measured locally (linux) at 7,432 B brotli / 19,987 B minified (+16 B minified over next). A held boundary output, and the boundary trees and outputs above it, re-run outside the hold published the committed fallback back unchanged, so their readers kept the hold's stale run of the content and the landing applied it: an empty hole. The re-derive sits in recompute's mainline-publish arm, the one place every frame node drops a staging. Correctness.
    // Batch re-record (2026-10-29, over next @ 3b7ea81c): 7.44 -> 7.53 KB, recorded minified 20,137 -> 20,189 B (+52 B), measured in CI at 7,512 B brotli. Growth is the 2026-10-29 bug-fix batch (#4401, #4397, #4383, #4393, #4406); the maintainer asked for one re-record on next after it (2026-10-29). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // Ratchet (2026-10-29, next @ 5d57e12, after the 2026-10-29 afternoon batch
    // (#4418, #4414)): 7.53 KB -> 7.43 KB, recorded minified 20,189 -> 19,907
    // B; CI-measured at 7,416 B (19,907 B minified). Lower only: cap at
    // measured + 10 B rounded up to 0.01 KB; recorded minified never raised.
    // Batch re-record (2026-10-30, next @ 32163a9, size job 123956613767): cap unchanged, recorded minified 19,907 -> 19,908 B, measured in CI at 7,415 B brotli. Growth is the 2026-10-30 merges (#4424, #4436, #4416, #4442); #4416's truncation sweep is the +19 B minified on the hydrating scenarios. Cap at measured + 10 B rounded up to 0.01 KB where over; recorded minified = measured.
    // Batch re-record (2026-10-30, over next @ 71a6a75: #4512, #4506, #4509): cap unchanged at 7.43 KB, recorded minified 19,908 -> 19,923 B (+15 B), measured at 7,424 B brotli. Re-recorded once after the batch, per the batch process.
    // 2026-11-14 (#4850, #4848: when adjustHeight raises a node, liftOwned lifts the computations it owns (through roots) above it, so a binding under a raised branch no longer runs before the branch closes; over next @ ddf8281, size job 132361468878 on 57776c4): frozen floor 7.43 KB -> 7.49 KB (floor-caps.json, Size-Exception in the PR body), recorded minified 19,923 -> 19,921 B, measured at 7,478 B brotli. +102 B minified in every signals bundle. The first version's per-insert owner walk cost 5-7% on CodSpeed; this one benches like next. Growth accepted by the maintainer (2026-11-14).
    // 2026-11-16 (#4908, Milo's lean.test.ts repros: sync glitches S0-S4, netted ticks, held user effects, T1/E1/K1; over next @ 221b5f9, measured locally with the native compiler, which matched CI's size check to the byte on this branch): 7.49 KB -> 7.56 KB, recorded minified 19,921 -> 20,057 B (+136 B), measured at 7,542 B brotli. Frozen floor (floor-caps.json, Size-Exception in the PR body). Growth accepted by the maintainer (2026-11-16). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // 2026-11-16 (#4908 perf follow-up: the T1 commit drop moved to a cold helper so the commit loop keeps commitPendingNode inlined, CodSpeed update1to1; measured locally, matching CI): cap unchanged at 7.56 KB, recorded minified 20,057 -> 20,090 B (+33 B), measured at 7,554 B brotli. Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // 2026-12-18 (#5461 for #5459: dispose() parks an owner its parent's running pass removes, until that pass commits; offset in the floor by creatorPass() and dropping GlobalQueue._dispose, so hello world stays under 10,000 B; CI size check job 155041181250 on 6d0d9ee, over main @ 3750297; the maintainer chose always-in-dispose with offsets, 2026-12-18): frozen floor (floor-caps.json) 7.56 KB -> 7.58 KB, recorded minified 20,090 -> 20,129 B, measured 7,567 B brotli. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // 2026-12-25 (batch for #5547, #5118, #5608, #5610, #5614 and two linked guesses in one action (#5657-#5660, #5615, #5611): most of it is the re-ask check that refresh() loads (#5659) and the hydration snapshot read (#5615); measured locally on all six merged together over main @ f3aaac803, +5 B brotli, +5 B minified; growth accepted by the maintainer 2026-12-25): cap 7.58 -> 7.60 KB, recorded minified 20,129 -> 20,089 B, measured 7,588 B brotli.
    limit: floorCaps["signals: core floor (createSignal/Memo/Effect/Root/flush)"],
    capMinified: floorMinified["signals: core floor (createSignal/Memo/Effect/Root/flush)"],
    alias
  },
  {
    name: "signals: + createStore",
    path: "../../packages/signals/dist/prod/index.js",
    import: "{ createSignal, createMemo, createEffect, createRoot, flush, createStore }",
    // 2.0.0-beta.25: +~0.7 KB from shallow stores + markRaw landing in the
    // createStore graph (the options.shallow branch retains wrapShallow /
    // applyStateShallow under tree-shaking) plus the reconcile raw-leaf
    // handling. Reviewed trade-off — see PR #2931.
    //
    // 2.0.0-beta.27: 12.5 -> 12.85 KB, measured at 12.59 KB. Not one feature:
    // correctness fixes accumulated across the store + scheduler graph, and
    // the scenario had already drifted ~30 B past the cap before this batch.
    // The identifiable additions are reconcile's container-kind guard
    // (`recursablePair`, #2946), the projection derive-swap path (#2941), and
    // the queue-traversal pass stamp that makes child disposal recoverable
    // (#2947). Each was reviewed on its own; none is shakeable, since all sit
    // on paths `createStore` always retains. Headroom is back to the ~2% the
    // sibling scenarios carry.
    //
    // 2.0.0-beta.32: 12.85 -> 13.15 KB, measured at 12.89 KB. Same shape as
    // the beta.27 bump: no single feature, ~300 B of correctness fixes
    // accumulated on always-retained store/scheduler paths since the limit
    // was set (per-commit measurement): never-wrap-platform-objects (#2952,
    // +70 B), the projection derive-swap chain (#2941, +60 B), zombie-
    // recompute cancellation for parking transitions (+60 B), bare
    // IteratorResult tolerance in async-iterable reads (+60 B), the silent-
    // recovery dependent sweep (#2949, +50 B), errored-derive memo parity
    // (#2897, +30 B), optimistic layer holds (#2951, +10 B) — offset by the
    // blocked-check shrink (-30 B) and lane-replay cleanup (-10 B). The
    // breach sat unnoticed from the first over-cap landing because this
    // gate only runs on pull_request (size.yml); direct pushes to next never
    // measure. Headroom restored to the ~2% convention.
    //
    // 2.0.0-rc: 13.15 -> 13.5 KB, measured at 13.23. Per-commit: flatten
    // promise-of-AsyncIterable (66accfb8, ~+100 B core — see the core-floor
    // note), latest() wake-only lane demotion (#3009, ~+50 B in
    // recomputeLane), effect-phase read gating (#3006, ~+20 B). All on
    // always-retained core paths.
    //
    // Store rewrite: ratcheted 13.5 -> 12.2 KB, measured at 11.98. The
    // single-implementation store (legacy deleted) plus the tree-shakeable
    // optimistic channel (injection table installed by createOptimisticStore;
    // plain-store graphs retain none of it) took −1.26 KB out of this
    // scenario. Locked in at the ~2% headroom convention.
    //
    // Stage-3 batch (pre-release ratchet): 12.2 -> 13.4 KB, measured at
    // 13.16. The core bytes from the core-floor note plus the store-side
    // O(written) work: prototype-overlay pending backings (#3044, a1b8958c),
    // the pre-shaped target constructor (c38bc24e — #3044 fields tipped
    // object targets into dictionary mode), and the written-keys notify
    // bound (2888642e). All on paths createStore always retains.
    //
    // Projection transition isolation (#3074/#3075): 13.4 -> 13.5 KB,
    // measured at 13.40 exactly. The held-view mask (adoption under a live
    // transition serves the pre-hold committed backing to untracked readers)
    // plus the latest() pull in the get trap. Not shakeable: the derived
    // createStore overload retains projection machinery in every store graph
    // (see treeshake.test.ts) — an injection-table split was measured and
    // came out LARGER under brotli (indirection adds unique tokens).
    //
    // Stage-2 patch channel: 13.5 -> 14.1 KB (measured 13.71 pre-#3074, ~13.8
    // with the held-view bytes). The channel itself is pay-for-use (emitters
    // ride hooks installed at first registration — patch-hooks.ts — and
    // shake out of this scenario); the ~490 B here are the write-path SEAMS
    // that must live on always-retained trap/walk/fold code: the `pc`
    // extension + guards at every emission site, the setter-channel row-ops
    // branch in drainFolds, and the fold-commit family emission. Compare the
    // app-floor scenarios below, which carry only the ~100 B insert seam.
    //
    // Re-audit-2 correctness batch + upstream drift: 14.1 -> 14.35 KB
    // (measured 14.31). Occurrence-aware key matching (adoption window +
    // buildRowOps queues, SameValueZero everywhere keys compare), the
    // same-batch coalescing stamp (pc.qa/ql + pushSelf), adoption-seam
    // accessor demotion gates, and unhandled-halt parity; the rest is
    // upstream core drift (#3082's visibility gate, the shared notifier,
    // #3078's dormancy sweep) since the 14.1 ratchet.
    //
    // Fold scheduling (#3089, merged from next): 14.35 -> 14.45 KB. The
    // always-arm in queueFold (the size-gated arm stranded later folds), the
    // write-time transition stamp (foldBatches WeakMap + ensurePB stamp), and
    // the drain's defer check — ~40 B measured on the pre-stage-2 base. All
    // load-bearing correctness on paths createStore always retains.
    //
    // #3122/#3123 correctness batch (2026-08-31): 14.45 -> 14.51 KB,
    // measured at 14.503. The #3122 teardown core bytes plus the store-walk
    // exports (arrayStructureChanged/membershipChanged) the landing-
    // contradiction gate reads; the replay machinery itself stays in the
    // optimistic module (see the store-family app scenario).
    //
    // #3164 fold ruling (2026-08-31): 14.51 -> 14.56 KB, measured at 14.55.
    // The core-floor arm (see that note) plus the held-truth mask SEAMS on
    // always-retained store paths: nodeValue's guarded _heldTruthMasked
    // call, readSource's optHooks.retainsOptimism dispatch, and the
    // tentativePBs draft-session guard in ensurePB. The mask bodies
    // themselves ride the optimistic module (see the store-family app
    // scenario).
    //
    // Fold relocation pass (2026-09-01): 14.56 -> 14.55 KB, measured at
    // 14.54 — the core-floor relocation (see that note).
    //
    // Patch-channel removal (2026-09-02): 14.66 -> 14.05 KB, measured at
    // 14.00. The channel is deleted from next — regions own value delivery,
    // the unified-For design owns structure — reclaiming the write-path seams, wk struct indirection, and reconcile row-ops builders.
    //
    // Store create-floor diet (2026-09-04): 14.05 -> 14.16 KB, measured at
    // 14.155. slotSignal (the pre-shaped store-leaf literal: _host/_key
    // backrefs replacing the per-node options object, equals closure,
    // unobserved closure, and NodeExtension) plus the get trap's first-read
    // dedupe (one descriptor probe threaded to node creation, one node-map
    // lookup, first-read wrap-cache population). ~105 B of retained code
    // that deletes four allocations + three hidden-class transitions per
    // store leaf: getNode self-time −23%, get-trap self-time −19%, dbmon
    // mount min −4%. Conscious speed-for-bytes trade, same ruling as the
    // Stage-3 hot-path batch.
    //
    // Store correctness batch (2026-09-04): 14.16 -> 14.20 KB, measured at
    // 14.197 on Linux CI (14.19 macOS). The livestream-found fixes on
    // always-retained store paths: the first-flight transaction carve-out
    // (#3264), the held-manual-write re-ask classification (#3265), the
    // draft compose-read gate (#3266, its dev-only sibling #3263 costs
    // nothing in prod), plus routing async setter errors through the node's
    // error state (#3262, handleAsync). A golf pass was attempted and
    // measured: extracting the repeated compose-gate/override-read into
    // helpers came out +29 B, fully inlining the #3266 helper +70 B, and
    // merging the has-trap's twin override arms −1 B here but +7 B on the
    // store-family app — the graph sits at its brotli optimum post-#3270
    // (repeats compress free; indirection adds unique tokens). Ratcheted,
    // not golfed.
    //
    // Fold privatization merge (#3271): 14.20 -> 14.29 KB, measured at
    // 14.282 macOS (Linux typically +~7 B on this scenario). Clone-path
    // folds finding their container privatized mid-batch (a descendant fold
    // path-copied through them) merge written keys in place instead of
    // swapping in the stale ensurePB clone — the swap orphaned the
    // ancestor's writes (parent CAS failed against the privatization
    // clone). Silent data loss on writable projections; load-bearing.
    //
    // rc.6 P1 store sweep (#3282/#3283/#3284): 14.29 -> 14.35 KB, measured
    // at 14.35 macOS. Three corruption/disconnection fixes: identity-
    // resolved parent-slot keys at fold time (wrap-time pk goes stale when
    // arrays move — an edited moved row folded onto a sibling's slot),
    // family-map registration of privatization clones (derived stores
    // orphaned ancestor observers and broke proxy identity), and the #3044
    // overlay key merge in deep()'s walk (mid-flush re-walks dropped every
    // untouched child from the effect's dependency set). All fold-time or
    // deep()-only paths — no hot read/write cost.
    //
    // Tracked-effect wakes ride the heap (#3291, 2026-09-06): 14.35 -> 14.42
    // KB, measured at 14.391 macOS (+45 B). Not retained code: the tracked
    // special case in enqueueSub is DELETED and GlobalQueue._update gains a
    // four-line branch; the signals core floor is 75 B SMALLER minified
    // (21,536 -> 21,461). Brotli layout drift on this scenario's output —
    // the other seven scenarios moved -28…+21 B in both directions. Capped
    // with ~30 B of Linux headroom (cf. the simple-app cap, 2026-09-05).
    //
    // Adoption diffs against the pending view (#3296, 2026-09-06): measured
    // at 14374 macOS — 17 B UNDER the pre-fix 14391, cap unchanged. The
    // adoption diff base is the view the nodes were last told (the draft's
    // pending backing when one preceded the adoption), carried to the
    // deferred fold in the slot that was the boolean `adopted` flag; the
    // eager reconcile path reads `prev` it already had. An interim cancel
    // pass (+44 B) was replaced by this before release.
    // Contested-effect re-derivation (#3322, 2026-09-09): 14.42 -> 14.52 KB,
    // measured at 14.49. Core scheduler cost; see the core-floor note.
    // Effect ownership on finalize re-entry (#3319, 2026-09-09): 14.52 KB -> 14.60 KB,
    // measured at 14.559. Core scheduler cost; see the core-floor note.
    // deep()/identity over chained views (#3323, 2026-09-09): 14.60 KB -> 14.70 KB,
    // measured at 14.663. resolveChainedRaw (a chained target's pending-backing
    // child resolves to the inner family's proxy — reachable from serveDataKey,
    // so every store bundle carries it; chaining is not optimistic-only), the
    // snapshot's wrapper redirect below chained families, and the ownKeys /
    // getOwnPropertyDescriptor trap bodies extracted into visibleKeys /
    // visibleDescriptor so the deep() walk shares them.
    // Projection root writes on the overlay path (#3352, 2026-09-10): 14.70 ->
    // 14.75 KB, measured at 14.696 (was 14.654; brotli layout swung equivalent
    // variants 14.658–14.700). ensurePB's overlay
    // eligibility widens to non-optimistic families (chained backings stay on
    // the clone), the overlay flatten is a shared helper the write-override
    // landing now calls instead of swapping the backing, and privatizeCommitted
    // CASes the parent slot (a pre-existing overlay bug: a child flatten
    // resurrected a slot the parent's earlier fold had replaced or deleted).
    // Firewall child chain doubly linked (#3351, 2026-09-10): 14.75 -> 14.83 KB,
    // measured at 14.776 (was 14.696). The core-floor arm plus the slot-node
    // literal's `_prevChild` and the unlink calls in the four unobserved
    // hooks (value, presence, key-set, deep witness).
    // Narrow-store write floor (#3360, 2026-09-10): 14.83 -> 14.97 KB,
    // measured at 14.921 (was 14.770). The scan grade + own-key count on
    // the target, the spread arm in cloneRaw, the width/ownership gate on
    // the overlay, and the bare-assignment arms in the set trap and
    // flatten. Buys 1.85x on per-write cost (629 -> 340 ns steady state).
    // Ownership stamp (#3360 part two, 2026-09-10): 14.97 -> 15.06 KB,
    // measured at 15.012 (was 14.921). Owned backings carry `$OWNER` instead
    // of two weak-collection registrations per draft: the stamp-first
    // lookup helper, the stamp filter in the ownKeys trap / snapshot /
    // membership diff / key walks, and the trap guards. 340 -> ~178 ns.
    //
    // Lane authority (#3335, #3334, #3330, #3331, A15 re-rule; ported from
    // #3347 onto `next` @ 4935c7dd, 2026-09-11): 15.01 -> 15.32 KB, measured
    // at 15318 B against `next`'s 15012 (+306 B). The core seams (see the
    // core floor note)
    // plus the store twins: held adoption under a live transaction on
    // optimistic families (`heldMaskView`, `stageHeldAdoptions`),
    // `notifyOptimisticWrites` judging against the view readers see, and
    // the authoritative landing on an override-covered node dispatching to
    // the engine.
    // Second write while an async chain is in flight (#3373–#3376,
    // 2026-09-12): 15.35 -> 15.45 KB, measured at 15413 B against `next`'s
    // 15340 (+73 — the core seams, see the core floor note).
    // #3372/#3377 (2026-09-12): 15.45 -> 15.50 KB, measured at 15485 B against 15427
    // (+58); see the core floor note.
    // Companion lane parented (#3379, 2026-09-12): 15.50 -> 15.55 KB, measured
    // at 15522 B against 15485 (+37 brotli on a -4 B minified reorder — the
    // statement moved across a block boundary; noise, not weight).
    // Held children (#3404, 2026-09-13): 15.55 -> 15.60 KB, measured at
    // 15552 B on the merge with `next` — CONFIG_HELD_CHILDREN set/cleared
    // around recompute and commitPendingNode.
    // Effect arm of A30 (#3438, 2026-09-14): 15.60 -> 15.65 KB, measured at
    // 15636 B against `next`'s 15580 (+56 brotli on +35 B minified — the
    // `_modified` gate on recompute's trim and runEffect's trim); see the
    // core floor note.
    // Memo lane posture (#3442, 2026-09-14): no bump, measured at 15624 B on
    // the rebase over #3438 (+12 B minified — one assignment in recompute's
    // head; brotli noise absorbs it; see the core floor note).
    // Overlapping flights (#3443, #3444; 2026-09-14, on top of #3442): 15.65 ->
    // 15.70 KB, measured at 15679 B — pending propagation onto a held memo enters
    // its transaction, and a lane-dirtied zombie runs instead of being
    // cancelled (+54 B minified in the in-package floor); see the core floor note.
    // Born held (2026-09-14): 15.65 -> 15.80 KB, measured at 15750 B against
    // 15624 (+126); rebased over #3443/#3444: 15743 B against `next`'s 15658
    // (+85); see the core floor note.
    // #3454 + #3455 together (2026-09-15): 15.80 -> 15.85 KB, measured at 15809 B
    // on `next` a8a89497. Each fit alone (#3454's lazy merge/omit views in
    // store/utils; #3455's verdict/optimistic changes measured 15780 against
    // the pre-#3454 `next`) — the union tipped the cap by 9 B after both
    // merged.
    // A28 — writes visible at flush, read-side (2026-09-15): measured at 16,155 B
    // against `next` (+305 B); the signals core delta, see the core floor note.
    // A pending reporter recovering without its flight landing wakes its parked
    // transaction (fuzzer #3446 P1, spec O3, 2026-09-16): measured at 16,201 B
    // (+1 over the cap); +100 B minified in the signals floor (24,478 -> 24,578).
    // Hold-consistency batch 2 (#3479, 2026-09-15): measured at 16,343 B; the signals
    // core delta, see the core floor note.
    // A projection's leaf companions die with it; latest() of a dead leaf creates
    // none (spec O5, 2026-09-16): 16,481 B (+31 over the cap); +104 B minified in
    // owner.ts (core floor), the shadow retirement lives in verdict.ts.
    // Released leaves leave the companion set (#3503, 2026-09-16): rebased over
    // the O5 fix, measured at 16,493 B against `next`'s 16,481 (+12 brotli for
    // `_companionChildren?.delete(n)` in unlinkFirewallChild). The 16.50 KB cap
    // is unchanged; core floor and isPending/latest scenarios are unchanged.
    // Hydration claim-path trim (#3513, 2026-09-17): measured at 16,517 B against
    // current `next`'s 16,495 (+22). The fixed-shape `_snapshotValue` cleanup
    // replaces `delete` with assignment; the pure core floor shrinks by 1 B.
    // Shared read predicates (DESIGN-CONSOLIDATION move 3b step 1, 2026-09-17):
    // readerSeesCommitted / visibleOverride / one hasActiveOverride. Minified
    // signals: core +13 B, +createStore -38 B, full bundle -72 B; brotli on the
    // pure-signals fixtures -4 / -29 / -5 B. This scenario's esbuild bundle
    // measured at 16,509 B rebased over #3507, against `next`'s 16,517 (-8 B).
    // Move 3b, one implementation per rule (#3523, 2026-09-17), rebased over
    // #3518/#3522: readerSeesCommitted / visibleOverride (step 1, merged as
    // #3515), the store's node reads through it (step 2), recordStaleReplay
    // (step 3), A29 at the store's untracked paths (step 4), S7, one ownership
    // relation ownsHold (6b) and serve() — Rule 1's one slow selection (6c).
    // Core minified: +31 (replay helper) +1 (enterStagedRead null node) +44
    // (ownsHold, not inlined) +88 (serve wrapper/parameter/guard) = +164 B. +55 B store (S7, an optimistic override survives its key becoming
    // unobserved), +123 / +130 B store (S4 / S5 fixes at the backing and the
    // untracked node paths).
    // Five store/signal divergences fixed (posture-store-parity S4, S5, S7, S8;
    // S6 ruled and deferred); every paired matrix state row-identical.
    // Measured at 16,610 B (+60 over the rebased cap).
    // A write is a proposal (A34, #3494 / #3519 review, 2026-09-17): 16,645 B against
    // `next`'s 16,574 (+71 B). Core-retained: `batchJoins` (a held node's
    // mainline write records the join and schedules; drained inside flush's
    // try, the fast sync path defers to it), the adoption loop's no-proposal
    // drop (signals and writable memos, through commitPendingNode), a
    // kept-tail pending mark re-deriving its subscriber (A30), and
    // reporterBlocksSource following `_pendingSources` one hop.
    // The descriptor trap subscribes to the key's presence node and witnesses
    // isPending()/affects() as `in` does (structural oracle, 2026-09-17):
    // +3 B brotli over the cap, measured at 16,703 B.
    // Born held exempts boundaries (#3540, 2026-09-18): 16,759 B against
    // `next`'s 16,707 (+52 B) — the core floor's +46 B (see its note); 0 B in
    // the store.
    // `on` re-arms at the flush's finalize (#3540, 2026-09-21): 16,811 B,
    // +11 B over the cap — the scheduler's `pendingRearms` set, `queueRearm`,
    // the finalize drain and the simple-sync-flush gate (+58 B minified in
    // the signals core).
    // rc.10: on follows the frame (#3540): 16,793 B against `next`'s 16,811
    // (-18 B) — the core floor's drain move (see its note); the rest is the
    // prop mangler handing out different short names. 0 B in the store.
    // LOADING_ON_OUTSIDE_HOLD same-source only (#3584, 2026-09-22): 16.85 ->
    // 16.90 KB, measured at 16,866 B against `next`'s 16,805 (+61 B). The
    // after-the-fact DEV sweep and the `_swapUnseen` field are gone (−9 B
    // prod in boundaries.ts, 0 B in the scheduler); boundaries are not
    // retained here and this scenario's minified bundle is the same byte
    // count as `next`'s — the delta is the prop mangler handing out
    // different short names package-wide once two `_` props left the class,
    // and the brotli layout that follows. 0 B in the store.
    // ssrElement/merge at the writer floor (#3562, 2026-09-22): rebased over
    // #3584, measured at 16,891 B against `next`'s 16,866 (+25 B; 9 B under
    // the cap, which is unchanged): merge()'s presized source arrays and the
    // `$RECORD` classification of proxy sources in store/utils.ts (a view
    // answers its record, the store's symbol fast path answers undefined; the
    // `$SOURCES` / `$OMIT` / `$VIEW` probes are gone). No core source change;
    // the core floor is 0 B, and isPending/latest's +31 B, the every-store-
    // family app's +32 B and CSR observe's +11 B are the prop mangler's
    // short-name assignment and the brotli layout that follows.
    // Lazy memo relink + dead-owner freeze (#3555, 2026-09-22): 16.90 ->
    // 16.95 KB, measured at 16,903 B against `next`'s 16,891 (+12 B):
    // linkChild on reawaken, the freeze branch in prepareComputed, and
    // disposeChildren's post-disposal sibling read (+63 B minified in the
    // signals core, see the core floor note); the rest is mangler/brotli
    // layout. 0 B in the store.
    // Draft valid until superseded or disposed (#3585, proj R37,
    // 2026-09-22): 16,921 B against `next`'s 16,908 (+13 B; 29 B under the
    // cap, which is unchanged). Core: `schedule()` records the microtask it
    // withholds under projectionWriteActive and `scheduleWithheld` re-arms
    // it (+83 B minified in the scheduler). Store: the per-run token on the
    // family, `isDisposed(owner)` in the draft gate, and the after-write
    // arming closure, paid for by folding the three mutating draft traps
    // onto one bracket and dropping the run-returned gate on the arming
    // (the derive body only runs outside a flush at creation, and a
    // top-level sync projection stranded the scheduler behind it): -23 B
    // minified in projection.js. The core floor does not retain
    // `scheduleWithheld` (+8 B, layout).
    // A held derivation is not a proposal (#3612, 2026-09-23): 16.95 -> 17.10
    // KB, measured at 17,060 B against `next`'s 16,927 (+133 B). Core: the
    // `heldDerivation` / `rederiveHeld` pair behind `setMemo` (+150 B
    // minified, see the core floor note). Store: `derivedStoreWrite` wraps
    // the derived setter — `notifyWrites` records a leaf whose `_firewall` is
    // the setter's node and is held by another transaction, and the wrap's
    // `finally` re-derives on a hit, masks otherwise (the pre-existing
    // mask-after ordering). The mask is asked per leaf so the discriminator
    // does not live in `setSignal`, which async landings also call.
    // Stage 8 Phase A live transport (#3653, 2026-09-25): 17.10 -> 17.15
    // KB, measured at 17,135 B against `next`'s 17,037 (+98 B; 35 B over
    // the cap). The signals core's `captureWriteSnapshot` arm behind
    // `setSignal` (+120 B minified, see the core floor note). The store
    // engine is byte-identical; the +66 B over the core floor's own delta
    // is brotli layout over the larger bundle.
    // A lane frame is the run's (#3662, 2026-09-26): 17.15 -> 17.22 KB,
    // measured at 17,185 B against `next`'s 17,096 (+89 B). Core-retained ripple of the
    // lane-frame sites — see the core floor note.
    // Optimistic draft visibility (#3665, 2026-09-26): 17.22 -> 17.27 KB,
    // measured at 17,260 B; `next` was already at 17,273 (53 B over the
    // cap — #3668 (+39 B) and #3669 (+89 B) were each measured against a
    // `next` without the other). This change is -13 B: the get trap's draft
    // arm swaps one predicate, visibleDescriptor and snapshotWalk gain the
    // draft twin visibleKeys already had (+~90 B minified); brotli layout.
    // Optimistic untracked reads honour #3331 supersession (F3/F5, 2026-09-26):
    // 17.27 -> 17.34 KB, measured at 17,326 B against `next`'s 17,260 (+66 B).
    // `readerOverride` (supersession-aware override pick) and its four call
    // sites — the `length` view arm, the `has` trap, visibleKeys/visibleDescriptor,
    // optimisticView — plus the F3 `draftSeesOverrides` gate on the length view.
    // All in the store module; core floor 0 B.
    // Index-mode mapArray publishes the optimistic frame (F1, #3682,
    // 2026-09-27): 17.34 -> 17.33 KB, measured at 17,312 B against `next`
    // (d0ad11cb5)'s 17,330 (-18 B; 0 B minified — this scenario retains none
    // of the change). The signals prop-mangler assigns names per file from
    // one shared cache, so the new `_laneSlots` field and `landOnOverride`'s
    // extra reads reorder names across map.js and scheduler.js; brotli
    // layout only (+19 B against the pre-#3684 `next`, -18 B here).
    // Bundler switch, esbuild -> Rolldown 1.2.11 (2026-09-26): 17260 -> 16504 B
    // on the same artifacts (next @ cad2ce724); cap re-based to 16.51 KB, measured
    // rounded up to the next 0.01 kB. Deltas across this line are not comparable.
    // Rebased onto `next` @ ee49b3eee (2026-09-28): 16504 -> 16584 B (+80 B) — the
    // three signals fixes that landed since the switch was measured (#3678 F3/F5,
    // #3684 F6, #3682 F1; the esbuild notes above record them), now Rolldown-measured;
    // cap 16.59 KB, measured rounded up to the next 0.01 kB.
    // Wide overlay folds that change the key set rebuild the backing (#3689,
    // 2026-09-28): 16.59 -> 16.71 KB, measured at 16,707 B against `next` @
    // 61a33af5a's 16,584 (+123 B). `overlayRebuilds` (the per-fold cost-model
    // decision: deletes or >16 adds below the 1024-key gate), `wideClone`
    // (dictionary-mode copy for the rebuild), materializePB's plain-data arm
    // and return value, the two commit-site branches, and the `kc` count-down
    // on committed deletes. A 400-key keyed record churning 100 keys per
    // commit goes from 4.7 ms to 0.22 ms per step. All in the store module;
    // core floor 0 B.
    // Store key-precision at the held-fold gate (#3688, 2026-09-28): cap
    // unchanged at 16.71 KB, measured at 16,708 B against `next` @
    // b10c8249d's 16,707 (+1 B; +118 B minified). `readSource` takes the key
    // and `pendingBackingVisible` consults `wk` (the trap's write/delete
    // record for the batch), so a get/has/descriptor read of a key the fold
    // never touched is served committed with no transaction entry — a memo
    // reading `store.stable` beside an unrelated signal no longer holds that
    // signal's write with someone else's action. Container-wide reads
    // (ownKeys, $TRACK, deep) still hold. On the store read path, paid by
    // every store user; core floor 0 B.
    // Size-Exception (#3706, 2026-09-29): 16.71 -> 16.85 KB, measured at
    // 16,848 B against `next` @ 7f9bd7a6d's 16,708 (+140 B; +578 B minified).
    // The adoption hold is key-scoped like the fold hold (#3688): adoptPB
    // records the adopted object, the keys it changed against the held view
    // are computed once, on the first held read (`heldKeys`, diffed against
    // that object so re-pointed children compare as one slot and a mainline
    // write during the hold is not counted: own on both, never an accessor,
    // same enumerability, slot equality; a swapped or non-plain prototype, a
    // chained backing or an optimistic family hold the whole container), and
    // `readSource` and getNode's born-holding path answer with one set
    // lookup — a memo reading `cards[0].id` beside an independent signal no
    // longer holds that signal's write with the transaction that adopted the
    // array. The per-read compare variant measured +327 B minified (+59 B
    // here); recorded keys were chosen for the single `has(key)` rule shared
    // with `wk` and for covering enumerability and inherited accessors.
    // Accepted by the maintainer. On the store read path, paid by every
    // store user; core floor 0 B.
    // Lowered (#3774, 2026-10-04): 16.85 -> 14.53 KB, measured at 14.52 KB by CI
    // at 22c3d3e14 — the hold model (L2): the signals core rebuilt from its
    // rulings. Lowering is the ratchet; raise only with a Size-Exception.
    // Size-Exception (fuzz Batch A, #3801, 2026-10-05): 14.53 -> 14.56 KB,
    // measured at 14,546 B by CI against `next` @ b0bad0267's 14,504
    // (+42 B; 16 B over the cap; +56 B minified) — fuzz Batch A
    // F3/F4/F9/F10-11/F13 (+56 B minified batch on the core floor: landing
    // re-judge +11, blockedBy errored tail +16, verdict settle +16, born-held
    // lane re-stage +13, verdict pull +1). Cap set at measured + 10 B rounded
    // up to 0.01 KB. Accepted by the maintainer (2026-10-05). The cap is
    // frozen again at 14.56 KB.
    // Ratchet (2026-10-06, seed, next @ fff1615ee, Size run 37443080193): cap
    // unchanged at 14.56 KB, recorded minified 44,396 B (first record);
    // CI-measured at 14,540 B (44,396 B minified). Lower only: cap at measured
    // + 10 B rounded up to 0.01 KB; recorded minified never raised.
    // Size-Exception (first-pass lane seating, #3869 — #3835/#3851,
    // 2026-10-07): 14.56 KB -> 14.62 KB, measured at 14,606 B by CI (Size run
    // 37642512669) against `next` @ 53ef0e69e's 14,603 (+3 B; 46 B over the
    // cap; +32 B minified, 44,407 -> 44,439; recorded 44,396 -> 44,439) — the
    // signals core: a first pass seated in its creator's guess lane, the
    // verdict-lane filter, lane work over a pending flight entering (#3843), a
    // verdict lane's mount born held for a staged read, and verdict-lane
    // stagedReaders. Cap set at measured + 10 B rounded up to 0.01 KB.
    // Accepted by the maintainer 2026-10-07.
    // Size-Exception (a new async memo created over a hold lands its first
    // answer into it, #3800, 2026-10-07): 14.62 KB -> 14.68 KB, measured at
    // 14,667 B by CI (Size run 37684843282) against `next` @ dafad1db3's 14,603
    // (+64 B; 47 B over the cap; +145 B minified, 44,437 -> 44,582; recorded
    // 44,439 -> 44,582) — the signals core: a pending first pass records the
    // transaction it was born into (`_bornIn`), and its first landing stages
    // into it while it is live (`liveTx`, `holdNode`). Cap set at measured + 10
    // B rounded up to 0.01 KB. Accepted by the maintainer 2026-10-07 on the
    // condition hello world stays under 10 KB.
    // Size-Exception (an optimistic view reads a property its inner store
    // removed as undefined, #3883, 2026-10-07): 14.68 KB -> 14.70 KB, measured
    // at 14,687 B by CI (Size run 37704068417) against `next` @ 3086f1b77's
    // 14,671 (+16 B; 7 B over the cap; +40 B minified, 44,597 -> 44,637;
    // recorded 44,582 -> 44,637) — the store `get` trap: an absent key on a
    // chained target reads through to the inner store (`serveDataKey`). Cap
    // set at measured + 10 B rounded up to 0.01 KB. Accepted by the maintainer
    // 2026-10-07: store scenarios only, hello world unchanged.
    // #3884 (2026-10-08): measured at 14,707 B brotli / 44,669 B minified by CI
    // (Size run 37873447222). Cap set to that brotli size, rounded up to 0.01 KB.
    // Size-Exception (a row first read under a held adoption is paired with
    // its old row, #3712, 2026-10-12): 14.71 KB -> 14.89 KB, measured locally
    // at 14,879 B against `next` @ 49a765cc's 14,702 (+177 B; +584 B minified,
    // 44,692 -> 45,276) — `adoptChild` and the shared `sameRow` predicate on
    // the held read path, the per-frame raw sets that keep a swapped raw its
    // own row, and the derived store's family recording its row key. The
    // hold's unit goes from the key to the leaf; the end of the
    // container -> key -> leaf series. Cap set at measured + 10 B rounded up
    // to 0.01 KB. Accepted by the maintainer 2026-10-12.
    // Size-Exception (a Show branch mounted by a held write reads its own
    // transaction, #4010, 2026-10-13): 14.89 -> 14.94 KB, measured at 14,927 B
    // against `next` @ be845cb9's 14,879 (+48 B; 37 B over the cap; +89 B
    // minified) — the signals core: `holdFrame` tags a held frame's members
    // (CONFIG_HELD_FRAME) so `recompute`, `frameRead` and `stagedScreen` serve
    // them their transaction instead of the committed screen. Cap set at
    // measured + 10 B rounded up to 0.01 KB. Accepted by the maintainer
    // 2026-10-13.
    // Size-Exception (createDeferred, D-40, 2026-10-15): 14.94 -> 15.00 KB,
    // measured at 14,989 B with `next` @ b2c6e4ba merged in (45,365 ->
    // 45,395 B minified). #4067's +17 B store share (the D11 check in
    // `recompute`, the REACTIVE_REASK mask, the projection `fam` hook) plus
    // #4073's seedless derived stores, each inside the 20 B allowance
    // alone, together pass it. Cap set at measured + 10 B rounded up to
    // 0.01 KB. Accepted by the maintainer (2026-10-14).
    // Size-Exception (a held error waits for its frame, D-41, #4085, 2026-10-15):
    // 15.00 -> 15.16 KB, measured locally at 15146 B against `next` @
    // 4a1ed17's 14993 (+153 B; +442 B minified, 45401 ->
    // 45843) — the signals core: an error a held node finds is staged like a
    // value and published at its frame's commit, a shown error stays the
    // display through its retry, `latest` throws a staged error. Cap set at
    // measured + 10 B rounded up to 0.01 KB. Accepted by the maintainer
    // 2026-10-15 (golf first, then raise by what is left).
    // Ratchet (2026-10-15): 15.16 KB -> 14.79 KB, recorded minified 45,843 ->
    // 44,832 B; measured locally (linux) at 14,774 B (44,832 B minified). Lower
    // only: cap at measured + 10 B rounded up to 0.01 KB; recorded minified
    // never raised.
    // store delete key-count fix (#4132, 2026-10-17): 14.79 -> 14.82 KB, measured at 14,802 B brotli / 44,865 B minified (+12 B brotli over the cap, +33 B minified over the recorded size): deleteProperty decrements `kc` for a draft's own key, so a keyed store that deletes keys no longer drifts into overlay rebuilds. Correctness; local measurement, CI re-bases.
    // Re-recorded on next @ fb6006eb (2026-10-19, accepted by the maintainer): recorded minified 44,865 -> 44,924 B, measured locally (linux) at 14,798 B brotli. #4156 grew this scenario without re-recording it, so next sat past the 20 B minified allowance and brotli noise failed unrelated PRs. Cap unchanged.
    // Unread key beside a held sibling publishes at flush (#4146, 2026-10-19, over next @ 2aa9e86a): 14.82 -> 14.83 KB, measured in CI at 14,812 B brotli / 44,930 B minified (+48 B minified over this PR's base): a mainline write to a held container creates that key's leaf instead of writing into the held staging, so whether the write is held no longer depends on a live reader (R1). Correctness; only runs when the container is held. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Unread key beside a held sibling publishes at flush (#4146), re-measured after merging next @ 8c75f82f (2026-10-19): 14.82 -> 14.85 KB, measured locally (linux) at 14,837 B brotli / 44,972 B minified (+48 B minified over next).
    // Lazy memo read through a rebuilt child memo (#4142, 2026-10-19, over next @ a9b9f9e4, accepted by the maintainer): 14.85 -> 14.90 KB, recorded minified 44,972 -> 45,089 B, measured locally (linux) at 14,882 B brotli / 45,089 B minified (+117 B minified over the recorded size): a disposal during a pending pass defers releasing lazy memos until the pass ends, so a memo the rebuilt child reads again is not released and re-run. Correctness; CI re-bases.
    // Every comparator call guarded, default comparators on a fast path (#4111, 2026-10-20, over next @ 6371b910): 14.90 KB -> 14.94 KB, recorded minified 45,089 -> 45,115 B (+26 B), measured in CI at 14,927 B brotli. `isSame` is the one guarded comparator call (a NotReady read is a change, any other throw goes to the node's boundary, A3), with `isEqual` on a fast path so the propagation benches keep next's speed. Size-Exception accepted by the maintainer (2026-10-19). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // Writable memo write clears its error without a torn read (#4110, 2026-10-20, over next @ 7014aca4, accepted by the maintainer): 14.94 -> 14.95 KB, recorded minified 45,115 -> 45,175 B, measured locally (linux) at 14,932 B brotli / 45,175 B minified (+60 B minified over the recorded size), which includes #4163's +9 B merged without re-recording: a write to an errored writable memo recovers it at commit and keeps the error shown until then, and clears an error a pass staged under the same hold. Correctness; matches CI's numbers.
    // Verdict-mount lane provenance for nested first passes (#4166, 2026-10-20, over next @ 5a4b2e85): cap 14.95 KB unchanged, recorded minified 45,175 -> 45,145 B (-30 B), measured in CI at 14,914 B brotli. A module-local laneRoot carries the mount's lane through nested first passes, gated on the lane engine, so bundles without it shrink. Size-Exception accepted by the maintainer (2026-10-20). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // Throwing cleanups no longer abort teardown (#4213, 2026-10-21, over next @ a2a5b6f8): 14.95 KB -> 15.01 KB, recorded minified 45,145 -> 45,286 B (+141 B), measured in CI at 14,997 B brotli. Every onCleanup and effect cleanup runs when one throws; the first error is rethrown by a root's dispose() or at the end of the flush. Size-Exception accepted by the maintainer (2026-10-21). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // Keyed optimistic guess folds a correction (D-34, #4210, 2026-10-21, accepted by the maintainer 2026-10-22, re-measured over next @ db8241ce): 15.01 -> 15.04 KB, recorded minified 45,286 -> 45,330 B (+44 B), measured locally (linux) at 15,030 B brotli: a key born under a container guess that a correction folded under is held in that correction's hold; the fold itself lives in store/optimistic.ts behind the lane's `_laneRebase` hook. Correctness. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // A projection unchained from a store proxy tells its readers (#4361, 2026-10-28, over next @ ffe0c1c5): cap 15.04 KB unchanged, recorded minified 45,330 B unchanged, measured locally (linux) at 14,935 B brotli / 43,998 B minified (+14 B minified over next). A keyed projection whose derive returned another store's proxy, then a plain array, reconciled the array against the live proxy, which already read the source's next frame, so no leaf or container heard the change and the frame stalled; a live chained base now writes every node (node equality judges each) and its container. Correctness.
    // Derived-store leaf served its staging while the derive has never committed (#4355, 2026-10-28, over next @ 6b7e34a5): cap 15.04 KB unchanged, recorded minified 45,330 B unchanged, measured locally (linux) at 14,916 B brotli / 43,902 B minified (+19 B over next). A verdict reader (a memo over a derive that reads `latest()`) was served a never-landed derived store's seed for one pass; the store's `nodeValue` now serves the leaf's staging while the family's derive is uninitialized (+19 B minified, store engine only). Correctness.
    // A derived store's landing wakes a reader parked on its error (async-gen campaign 1, E3 store twin, 2026-10-28, over next @ 6b792a95): cap 15.04 KB unchanged, recorded minified 45,330 B unchanged, measured locally (linux) at 14,939 B brotli / 43,922 B minified (+6 B over next). A render effect that met a derived store's error in the derive's pull observes the derive only; when the derive recovered through `latest()` into a new flight, its landing pass began from a cleared status and woke no one. `settleFamily` (a landing after the family's wake) now also notifies the derive's own subscribers (store engine only). Correctness.
    // A derived store's first landing is loading, not pending (async-gen campaign 1, E3 store twin, 2026-10-28, over next @ 6b792a95, after the landing wake): cap 15.04 KB unchanged, recorded minified 45,330 B unchanged, measured locally (linux) at 14,925 B brotli / 43,941 B minified (+19 B over the wake, +25 B over next). A leaf born staged at a never-committed derive's landing answered `isPending` true for one pass; `nodeValue` now links such a leaf and serves its staging with no verdict, as for a memo born staged (F-9, D-30), and the get trap's absent-key path no longer reads the node before `nodeValue` does. Correctness.
    // A frame node re-run outside its hold re-derives the readers of the staging it replaces (#4378, 2026-10-28, over next @ b68942ca): cap unchanged, recorded minified 45,330 B unchanged, measured locally (linux) at 14,927 B brotli / 43,932 B minified (+16 B minified over next). A held boundary output, and the boundary trees and outputs above it, re-run outside the hold published the committed fallback back unchanged, so their readers kept the hold's stale run of the content and the landing applied it: an empty hole. The re-derive sits in recompute's mainline-publish arm, the one place every frame node drops a staging. Correctness.
    // Batch re-record (2026-10-29, over next @ 3b7ea81c): 15.04 -> 15.06 KB, recorded minified 45,330 -> 44,164 B (-1166 B), measured in CI at 15,045 B brotli. Growth is the 2026-10-29 bug-fix batch (#4401, #4397, #4383, #4393, #4406); the maintainer asked for one re-record on next after it (2026-10-29). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // Ratchet (2026-10-29, next @ 5d57e12, after the 2026-10-29 afternoon batch
    // (#4418, #4414)): 15.06 KB -> 14.96 KB, recorded minified 44,164 -> 43,874
    // B; CI-measured at 14,950 B (43,874 B minified). Lower only: cap at
    // measured + 10 B rounded up to 0.01 KB; recorded minified never raised.
    // Ratchet (2026-10-30, next @ 32163a9, size job 123956613767): 14.96 KB ->
    // 14.89 KB, recorded minified 43,874 -> 43,875 B; CI-measured at 14,875 B
    // (43,875 B minified). Lower only: cap at measured + 10 B rounded up to
    // 0.01 KB; recorded minified never raised.
    // A tick whose writes net to the committed value pends no errored re-run (D-8, async-gen rerun on 5e68925c) (2026-10-30, over next @ 7135a77a): 14.89 -> 14.95 KB, recorded minified 43,875 -> 43,888 B (+13 B), measured locally (linux) at 14,932 B brotli. A signal read whose staging equals its committed value is not a read of the frame's future (`read`): +13 B minified, the rest brotli layout. Correctness. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Batch re-record after the 2026-10-30 merges (#4454, #4457, #4461; over next @ 563b6b0): 14.95 KB -> 14.97 KB, recorded minified 43,888 -> 43,924 B (+36 B), measured locally (linux) at 14,951 B brotli. Growth is #4454's `stagedScreen` held-node check (+20 B minified in core.js) and #4457's same-error skip in `errorFamily`; together they put next over this cap. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Batch re-record (2026-10-30, over next @ b5077ea: #4499, #4500, #4493, #4488, #4498): 14.97 KB -> 14.99 KB, recorded minified 43,924 -> 43,956 B (+32 B), measured at 14,979 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-10-31, over next @ 6bde511: #4511 after #4514): cap unchanged at 14.99 KB, recorded minified 43,956 -> 43,980 B (+24 B), measured at 14,969 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-10-31, over next @ ab3e844: #4519, #4523, #4450, #4522 after #4521): cap unchanged at 14.99 KB, recorded minified 43,980 -> 43,999 B (+19 B), measured at 14,924 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-01, over next @ 689347f, size job 124769765997 on #4563's head, whose non-test code is next's; batch #4546, #4563, test-only #4571): 14.99 KB -> 15.01 KB, recorded minified 43,999 -> 43,858 B (-141 B), measured at 14,997 B brotli. Minified shrank; the brotli over the old cap is mangle layout. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-01, over next @ 77be406, size job 124886513372: #4582, #4583, #4586, #4572, #4567, #4585, #4581): cap unchanged at 15.01 KB, recorded minified 43,858 -> 43,860 B (+2 B), measured at 14,982 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-02, over next @ a56b10b, size job 125156290178: #4596, #4601, #4602, #4603, #4608): cap unchanged at 15.01 KB, recorded minified 43,860 -> 43,875 B (+15 B), measured at 14,996 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-02, over next @ f8080f3, size job 125582643125: #4620, #4621, #4604, #4630): 15.01 KB -> 15.03 KB, recorded minified 43,875 -> 43,742 B (-133 B), measured at 15,011 B brotli. #4620 and #4621 were accepted by the maintainer; #4604 and #4630 are size-neutral on the gated rows. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-03, over next @ 885b99b, size job 125684994005: #4633, #4634, #4637): cap unchanged at 15.03 KB, recorded minified 43,742 -> 43,811 B (+69 B), measured at 15,012 B brotli. #4633, #4634 and #4637 were accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-04, over next @ e704cfc, measured locally: #4674, #4676): 15.03 KB -> 15.10 KB, recorded minified 43,811 -> 43,868 B (+57 B), measured at 15,089 B brotli. The growth of #4674 and #4676 was accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // 2026-11-07: the producer clause (M1 lanes + S-51..S-57, S-46's plain row,
    // #4689): measured 15,114 B / 43,914 B minified; the cap raised in
    // its PR with the growth accepted (the rulings' cost on this chunk).
    // 2026-11-26 (re-record on main @ 5420b4a, after the 11-24 fix batch and 2.0.4): measured 15,147 B brotli / 43,972 B minified (was over its cap with the minified allowance nearly spent). Cap at measured + 10 B; recorded minified reset to the measure.
    limit: "15.16 KB",
    // 2026-11-19 (re-record over main @ 7e7938b): recorded minified 43,914 -> 43,939 B (+25 B: #5044, #5005 held-key leaves on a user's adoption), measured 15,103 B brotli in CI; the cap is unchanged. Recorded minified = measured.
    // 2026-11-19 (#5055: markRaw accepts a class, +6 B minified on store bundles; CI size head job 135428351139 on 8d9bf2b, over main @ 7f86b2d): recorded minified 43,939 -> 43,964 B, measured 15,128 B brotli; cap unchanged. Recorded minified = measured.
    capMinified: 43972,
    alias
  },
  {
    name: "signals: + isPending/latest",
    path: "../../packages/signals/dist/prod/index.js",
    import: "{ createSignal, createMemo, createEffect, createRoot, flush, isPending, latest }",
    // loadingValue (commit #0): 8.75 -> 9 KB, measured at 8.84 KB — the same
    // core-floor bytes (see above); the verdict layer itself only gained a
    // comment (the window is verdict-quiet by design, no code).
    //
    // 2.0.0-rc: 9 -> 9.2 KB, measured at 9.01 — the same core bytes as the
    // core-floor note (flatten + #3006) plus the #3009 demotion, which lives
    // in the optimistic module this scenario retains via latest().
    //
    // Missed-wake fix (#3037): 9.2 -> 9.3 KB, measured at 9.24. ~45 B on
    // always-retained paths: the insertSubs latch (gen-current, non-tail
    // link writes on RECOMPUTING subs), recompute's capture + reschedule
    // tail, and the updateIfNecessary reentrancy guard (nested mapArray
    // rows reading the outer store mid-derive re-entered recompute and
    // corrupted dep bookkeeping). None shakeable — all sit on the core
    // notification/recompute loop.
    //
    // Stage-3 batch (pre-release ratchet): 9.3 -> 9.85 KB, measured at
    // 9.67 — the core-floor batch (see that note) plus the #3042 latest()
    // companion mid-transition backfill, which lives in the optimistic
    // module this scenario retains via latest().
    //
    // rc.5 signals drift (2026-08-30): 9.85 -> 9.9 KB, measured at 9.87.
    // The #3108 truth-author authoritative-read fix (88fa9d64) lives in the
    // optimistic module this scenario retains via latest(), and the
    // refresh() quiescence promise (51ffcb9a) leaves marks on the settle
    // walk. Drift, not a regression.
    //
    // #3104/#3122 correctness batch (2026-08-31): 9.9 -> 9.94 KB, measured
    // at 9.932. The latest()/collectPending probe-suspension symmetry
    // (#3104) lives in the verdict layer this scenario exists to measure;
    // the rest is the #3122 teardown core bytes.
    //
    // #3164/#3166 batch (2026-08-31): 9.94 -> 9.99 KB, measured at 9.98.
    // The core-floor fold arm (see that note), asyncWrite's authoritative-
    // observer wake (#3164 signal path: a landing staged under an active
    // override must wake until()'s predicate or it deadlocks), and the
    // mid-flight latest(isPending()) probe fix (#3166) in the verdict
    // layer this scenario retains.
    //
    // Fold relocation pass (2026-09-01): 9.99 -> 9.98 KB, measured at 9.97
    // — the core-floor relocation (see that note).
    //
    // Patch-channel removal (2026-09-02): 10.10 -> 10.04 KB, measured at
    // 10.01. The channel is deleted from next — regions own value delivery,
    // the unified-For design owns structure — reclaiming the optimistic emission seams retained via latest().
    //
    // Store correctness batch (2026-09-04): 10.04 -> 10.05 KB, measured at
    // 10.043 on Linux CI (10.03 macOS) — this scenario pays only the #3262
    // handleAsync try/catch and the #3265 re-ask line (see the createStore
    // note for the batch and the measured no-win golf pass).
    //
    // Uninitialized cross-lane suspension (#3276/#3277): 10.05 -> 10.08 KB,
    // measured at 10.058 macOS. The check rides laneSuspends in the
    // optimistic module — which THIS scenario retains via latest()'s
    // optimisticComputed shadow — rather than core read()'s throw path:
    // the original inline placement cost 27-66 B across five scenarios
    // (createStore, both floors, family, CSR); relocated, every other
    // scenario is unchanged and only this one pays ~8 B.
    //
    // Lane hold on observation (#3289): 10.08 -> 10.13 KB, measured at
    // 10.080 macOS (baseline 10.040). laneHeld — a lane is held only by
    // async a render effect observed (the transaction's reporter map), the
    // same INV-3 rule transactions use — lives in the lanes module this
    // scenario retains via latest(); the core floor and createStore are
    // byte-identical. ~40 B for the predicate and its two call sites.
    //
    // Dead companion refresh removed (follow-up): 10.13 -> 10.10 KB,
    // measured at 10.062 macOS. laneAsyncPending/laneAsyncSettled refreshed
    // the lane source's isPending companion on every derived pending/settle,
    // but computePendingState never read _pendingAsync — the source's own
    // write, commit and settlement paths already refresh it. -18 B.
    // Contested-effect re-derivation (#3322, 2026-09-09): 10.10 -> 10.17 KB,
    // measured at 10.14. Core scheduler cost; see the core-floor note.
    // Effect ownership on finalize re-entry (#3319, 2026-09-09): 10.17 KB -> 10.27 KB,
    // measured at 10.237. Core scheduler cost; see the core-floor note.
    // Firewall child chain doubly linked (#3351, 2026-09-10): 10.27 -> 10.32 KB,
    // measured at 10.272. Core cost; see the core-floor note.
    //
    // Lane authority (#3335, #3334, #3330, #3331, A15 re-rule; ported from
    // #3347 onto `next` @ 4935c7dd, 2026-09-11): 10.25 -> 10.67 KB, measured
    // at 10667 B against `next`'s 10253 (+414 B). The core seams (see the
    // core floor note)
    // plus the engine they dispatch to, which this scenario retains:
    // override supersession with action provenance (`supersedeOverride`,
    // `supersededRead`, the same-value stamp renewal), the authoritative
    // store landing (`landOnOverride`), the per-node merged-lane hold
    // (`laneHeld` over `waitingTransition`), `laneLive`, and the
    // lane-routed settle entering the waiting transaction.
    //
    // Conditional pending recovery (#3371, 2026-09-11): a memo that drops
    // a pending source and recovers to an unchanged value retires that
    // source from the dependents it orphaned (settlePendingSource takes a
    // `source`; retryReaches is core-retained as the alternate-path
    // guard). +191 B minified in the in-package floor (22,457 -> 22,648);
    // measured here at 10713 B against the 10.70 KB cap.
    // Second write while an async chain is in flight (#3373–#3376,
    // 2026-09-12): 10.75 -> 10.82 KB, measured at 10784 B against `next`'s
    // 10713 (+71 — the core seams, see the core floor note).
    // Boundary reset ends the hold (#3375 ruling, 2026-09-12): 10.82 -> 10.85 KB,
    // measured at 10820 B against 10784 (+36); see the core floor note.
    // #3372/#3377 (2026-09-12): 10.85 -> 10.90 KB, measured at 10857 B against 10820
    // (+37); see the core floor note.
    // #3426/#3427/#3407 (2026-09-14): 10.90 -> 11.05 KB, measured at 11018 B
    // against `next`'s 10897 (+121 — the core seams plus `endOptimism` in the
    // optimistic module this scenario loads); see the core floor note.
    // Overlapping flights (#3443, #3444; 2026-09-14, on top of #3442): 11.05 ->
    // 11.10 KB, measured at 11066 B — pending propagation onto a held memo enters
    // its transaction, and a lane-dirtied zombie runs instead of being
    // cancelled (+54 B minified in the in-package floor); see the core floor note.
    // Born held (2026-09-14): 11.05 -> 11.25 KB, measured at 11196 B against
    // 11050 (+146 — the core seams plus the verdict pulls' `_verdictPull`
    // brackets and supersededRead's entry); rebased over #3443/#3444: 11213 B
    // against `next`'s 11084 (+129); see the core floor note.
    // Body-end visibility + latest() seed (#3455, 2026-09-15): 11.25 -> 11.30 KB,
    // measured at 11267 B against `next`'s 11213 (+54) — `supersededRead`
    // resolves the override owner and enters for a committed truth too, the
    // verdict's body-end A18 (d) branch, and `uninitializedSource`'s owner
    // walk; all in the verdict/optimistic modules this scenario retains
    // (core floor 8820 -> 8832, +createStore 15743 -> 15780, both in cap).
    // A28 — writes visible at flush, read-side (2026-09-15): measured at 11,639 B
    // against `next` (+339 B); the signals core delta, see the core floor note.
    // Hold-consistency batch 2 (#3479, 2026-09-15): measured at 11,793 B; the signals
    // core delta, see the core floor note.
    // Lanes stage (#3479 review, 2026-09-15): measured at 11,959 B (+166 B). A lane
    // pass publishes a memo's speculative result into the override slot
    // (`laneOverride`), and the override lifecycle learns the derived kind:
    // promote-on-revert, skipped by the body-end supersession and the
    // authoritative-blockage census, merged through and suspended on in lanes,
    // pending flowing through it in status. Retained here by `latest()`.
    // A projection's leaf companions die with it; latest() of a dead leaf creates
    // none (spec O5, 2026-09-16): 12,074 B (+24 over the cap); +104 B minified in
    // owner.ts (core floor), the shadow retirement lives in verdict.ts.
    // One `unflushed` for signal and store (spec O4, 2026-09-16): 12,124 B (+24 over
    // the cap); CONFIG_ADOPTED_UNFLUSHED set at adoption, cleared by the carrying
    // flush; +56 B minified in the signals floor (25,193 -> 25,249).
    // Move 3b, one implementation per rule (#3523, 2026-09-17), rebased over
    // #3518/#3522: readerSeesCommitted / visibleOverride (step 1, merged as
    // #3515), the store's node reads through it (step 2), recordStaleReplay
    // (step 3), A29 at the store's untracked paths (step 4), S7, one ownership
    // relation ownsHold (6b) and serve() — Rule 1's one slow selection (6c).
    // Core minified: +31 (replay helper) +1 (enterStagedRead null node) +44
    // (ownsHold, not inlined) +88 (serve wrapper/parameter/guard) = +164 B.
    // Five store/signal divergences fixed (posture-store-parity S4, S5, S7, S8;
    // S6 ruled and deferred); every paired matrix state row-identical.
    // Measured at 12,188 B (+38 over the rebased cap).
    // A write is a proposal (A34, #3494 / #3519 review, 2026-09-17): 12,285 B against
    // `next`'s 12,188 (+97 B). Core-retained: `batchJoins` (a held node's
    // mainline write records the join and schedules; drained inside flush's
    // try, the fast sync path defers to it), the adoption loop's no-proposal
    // drop (signals and writable memos, through commitPendingNode), a
    // kept-tail pending mark re-deriving its subscriber (A30), and
    // reporterBlocksSource following `_pendingSources` one hop.
    // Born held exempts boundaries (#3540, 2026-09-18): 12,367 B against
    // `next`'s 12,253 (+114 B). The core floor's +46 B (see its note), and
    // the verdict layer pays for `spectating` at serve's staged-only arm
    // beside its own `_verdictPull` gate in enterStagedRead (the two gates
    // are now tested together in one predicate).
    // rc.10: on follows the frame (#3540): 12,370 B against `next`'s 12,391
    // (-21 B) — the core floor's drain move (see its note); the rest is the
    // prop mangler handing out different short names.
    // A pending fallback's boundary is judged before the verdict (#3540,
    // 2026-09-22): 12.40 -> 12.45 KB, measured at 12,431 B against `next`'s
    // 12,393 (+38 B), rebased over #3577 — the flush's pre-verdict
    // `checkBoundaryChildren(this, true)` walk and heap re-run (core;
    // boundaries are not retained here).
    // Lazy memo relink + dead-owner freeze (#3555, 2026-09-22): 12.45 ->
    // 12.50 KB, measured at 12,479 B against `next`'s 12,428 (+51 B):
    // linkChild on reawaken, the freeze branch in prepareComputed, and
    // disposeChildren's post-disposal sibling read (+63 B minified in the
    // signals core, see the core floor note); the verdict layer is
    // untouched, so the +41 B over the core floor's own delta is
    // mangler/brotli layout over the larger bundle.
    // A held derivation is not a proposal (#3612, 2026-09-23): 12.50 -> 12.55
    // KB, measured at 12,534 B against `next`'s 12,459 (+75 B): the signals
    // core's `heldDerivation` / `rederiveHeld` behind `setMemo` and the
    // mask-preserving post-pull wipe in updateIfNecessary (+150 B minified,
    // see the core floor note); the rest is mangler/brotli layout.
    // Stage 8 Phase A live transport (#3653, 2026-09-25): 12.55 -> 12.58
    // KB, measured at 12,569 B against `next`'s 12,539 (+30 B; 19 B over
    // the cap). The signals core's `captureWriteSnapshot` arm behind
    // `setSignal` (+120 B minified, see the core floor note). Nothing else
    // retained here changed.
    // A lane frame is the run's (#3662, 2026-09-26): 12.58 -> 12.69 KB,
    // measured at 12,673 B against `next`'s 12,571 (+102 B). Core-retained ripple of the
    // lane-frame sites — see the core floor note.
    // Index-mode mapArray publishes the optimistic frame (F1, #3682,
    // 2026-09-27): 12.69 -> 12.72 KB, measured at 12,712 B against `next`
    // (d0ad11cb5)'s 12,654 (+58 B; +144 B minified): `landOnOverride`'s slot
    // arm — a lane pass's write to a `mapArray` slot published as the slot's
    // derived override, a plain pass's write over one landed, the plain write
    // otherwise. Core floor 0 B (no new hook slot; the arm rides
    // `_landOnOverride`). `mapArray` is not retained here.
    // Bundler switch, esbuild -> Rolldown 1.2.11 (2026-09-26): 12673 -> 12119 B
    // on the same artifacts (next @ cad2ce724); cap re-based to 12.12 KB, measured
    // rounded up to the next 0.01 kB. Deltas across this line are not comparable.
    // Rebased onto `next` @ ee49b3eee (2026-09-28): 12119 -> 12154 B (+35 B) — the
    // three signals fixes that landed since the switch was measured (#3678 F3/F5,
    // #3684 F6, #3682 F1; the esbuild notes above record them), now Rolldown-measured;
    // cap 12.16 KB, measured rounded up to the next 0.01 kB.
    // Memo lane passes park a lane frame (#3698, 2026-09-28): cap unchanged at
    // 12.16 KB, measured at 12,160 B against `next` @ f1b07761f's 12,154 (+6 B;
    // -3 B minified). `recompute`'s parking gate drops its effect-only term
    // (`isEffect && lane` -> `lane`), so a lane pass over a memo parks a lane
    // frame like an effect's and a `Show` over an optimistic value no longer
    // holds an unrelated sync write for the action's lifetime. The change
    // removes tokens; the brotli move is layout over the shifted stream. Core
    // floor 0 B (9,508 B unchanged, -3 B minified). Exactly at the cap.
    // Size-Exception (#3733, 2026-10-01): 12.16 -> 12.18 KB, measured at
    // 12,171 B against `next` @ 309b08730's 12,160 (+11 B; +52 B minified).
    // Same frame-scoped mask as the core floor note. Accepted by the
    // maintainer.
    // Rule B (#3733, 2026-10-01): 12.18 -> 12.16 KB, measured at 12,148 B
    // against `next` @ 3ed381009's 12,171 (-23 B; -80..-82 B minified). Derived
    // writes apply first, then derivations re-run: the frame-scoped mask
    // above is gone (no heap refusal, no `_manualWriteTime`, no
    // `deleteFromHeap` in the setter). Reverts the #3740 raise.
    // Lowered (#3774, 2026-10-04): 12.16 -> 9.45 KB, measured at 9.44 KB by CI
    // at 22c3d3e14 — the hold model (L2): the signals core rebuilt from its
    // rulings. Lowering is the ratchet; raise only with a Size-Exception.
    // Size-Exception (fuzzer F7/F12 fixes, 2026-10-05): 9.45 -> 9.47 KB,
    // measured at 9,456 B against `next` @ 6f77b1bde's 9,446 (+10 B; 6 B
    // over the cap) — fuzzer F7/F12 fixes, +33 B minified in signals
    // (holdFrame lane gate +16, observeFlight first-observer hold +17);
    // brotli layout. Cap set at measured + 10 B rounded up to 0.01 KB.
    // Accepted by the maintainer (2026-10-05). The cap is frozen again at
    // 9.47 KB.
    // Size-Exception (fuzz Batch A, #3801, 2026-10-05): 9.47 -> 9.49 KB,
    // measured at 9,476 B by CI against `next` @ b0bad0267's 9,456
    // (+20 B; 6 B over the cap; +57 B minified) — fuzz Batch A
    // F3/F4/F9/F10-11/F13 (+56 B minified batch on the core floor: landing
    // re-judge +11, blockedBy errored tail +16, verdict settle +16, born-held
    // lane re-stage +13, verdict pull +1). Cap set at measured + 10 B rounded
    // up to 0.01 KB. Accepted by the maintainer (2026-10-05). The cap is
    // frozen again at 9.49 KB.
    // Ratchet (2026-10-06, seed, next @ fff1615ee, Size run 37443080193): cap
    // unchanged at 9.49 KB, recorded minified 26,828 B (first record);
    // CI-measured at 9,513 B (26,828 B minified). Lower only: cap at measured +
    // 10 B rounded up to 0.01 KB; recorded minified never raised.
    // Size-Exception (L2 fuzz regressions under existing rules, #3853,
    // 2026-10-07): 9.49 -> 9.58 KB, measured at 9,561 B by CI (Size run
    // 37596666473) against `next` @ 721eb0676's 9,521 (+40 B; 71 B over the
    // cap; +120 B minified, 26,842 -> 26,962; recorded 26,828 -> 26,962) —
    // the pending-seat check in laneStage's leaf branch (+83), the
    // observeFlight guard for a flight committed beneath published inputs
    // (+21), the landing's pending-derivation mark (+9) and the correction's
    // drop of parked runs (+7). Cap set at measured + 10 B rounded up to
    // 0.01 KB. Accepted by the maintainer 2026-10-07.
    // Size-Exception (a new async memo created over a hold lands its first
    // answer into it, #3800, 2026-10-07): 9.58 KB -> 9.65 KB, measured at 9,634
    // B by CI (Size run 37684843282) against `next` @ dafad1db3's 9,570 (+64 B;
    // 54 B over the cap; +135 B minified, 27,020 -> 27,155; recorded 26,962 ->
    // 27,155) — the signals core: a pending first pass records the transaction
    // it was born into (`_bornIn`), and its first landing stages into it while
    // it is live (`liveTx`, `holdNode`). Cap set at measured + 10 B rounded up
    // to 0.01 KB. Accepted by the maintainer 2026-10-07 on the condition hello
    // world stays under 10 KB.
    // #3892 (2026-10-08): measured at 9,672 B brotli / 27,234 B minified by CI
    // (Size run 37873440136). Cap set to that brotli size, rounded up to 0.01 KB.
    // #3898 stacks on this; its combined size is remeasured before merge.
    // #3898 stacked on next (2026-10-08): measured at 9,727 B brotli / 27,398 B minified
    // by CI (Size run 37877131816). Cap set to that brotli size, rounded up to 0.01 KB.
    // Size-Exception (a Show branch mounted by a held write reads its own
    // transaction, #4010, 2026-10-13): 9.73 -> 9.77 KB, measured at 9,753 B
    // against `next` @ be845cb9's 9,706 (+47 B; 23 B over the cap; +121 B
    // minified) — the signals core: `holdFrame` tags a held frame's members
    // (CONFIG_HELD_FRAME) so `recompute`, `frameRead` and `stagedScreen` serve
    // them their transaction instead of the committed screen. Cap set at
    // measured + 10 B rounded up to 0.01 KB. Accepted by the maintainer
    // 2026-10-13.
    // Size-Exception (createDeferred, D-40, #4067, 2026-10-14): 9.77 -> 9.79 KB
    // (27,447 -> 27,480 B minified), measured at 9,773 B against `next`
    // @ 0109a56 — +14 B minified: the D11 check in `recompute`'s held-node
    // arm (a held deferred re-pass joins nothing, 12 B) and the
    // `REACTIVE_REASK` mask (2 B); `next` already sat 18-19 B over the
    // recorded minified. Cap set at measured + 10 B rounded up to 0.01 KB.
    // Accepted by the maintainer 2026-10-14.
    // Size-Exception (a held error waits for its frame, D-41, #4085, 2026-10-15):
    // 9.79 -> 9.98 KB, measured locally at 9968 B against `next` @
    // 4a1ed17's 9781 (+187 B; +507 B minified, 27480 ->
    // 27987) — the signals core: an error a held node finds is staged like a
    // value and published at its frame's commit, a shown error stays the
    // display through its retry, `latest` throws a staged error. Cap set at
    // measured + 10 B rounded up to 0.01 KB. Accepted by the maintainer
    // 2026-10-15 (golf first, then raise by what is left).
    // Ratchet (2026-10-15): 9.98 KB -> 9.96 KB, recorded minified 27,987 ->
    // 28,005 B; measured locally (linux) at 9,943 B (28,005 B minified). Lower
    // only: cap at measured + 10 B rounded up to 0.01 KB; recorded minified
    // never raised.
    // A held error reaches a derivation of `latest` (#4129, #4106) plus the
    // store delete key count (#4132) and root owners' flags slot (#4136),
    // 2026-10-18, measured on next @ 5c8ec966: 9.96 -> 9.98 KB, measured
    // locally at 9,963 B brotli / 28,064 B minified (+59 B minified: 51 B from
    // #4129's `laneRead`/`verdictValue`/`stageError`, which passed alone under
    // the brotli cap, and 4 B from each of the other two). Cap at measured +
    // 10 B rounded up to 0.01 KB. Accepted by the maintainer (2026-10-17).
    // Lane frame member cancels its lane dirty (#4137, 2026-10-19, over next @ 2aa9e86a): 9.98 -> 10.03 KB, measured in CI at 10,019 B brotli / 28,197 B minified (+124 B minified over this PR's base): GlobalQueue._update drops a lane-dirty zombie whose parking owner is lane work instead of re-running it, so a <Show> branch its own lane withdrew no longer reads a stale condition. Correctness; gated on laneStageHook (core floor unchanged). Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Re-recorded on next @ fb6006eb (2026-10-19, accepted by the maintainer): recorded minified 28,197 -> 28,247 B, measured locally (linux) at 10,023 B brotli. #4156 grew this scenario without re-recording it, so next sat past the 20 B minified allowance and brotli noise failed unrelated PRs. Cap unchanged.
    // Lazy memo read through a rebuilt child memo (#4142, 2026-10-19, over next @ a9b9f9e4, accepted by the maintainer): 10.03 -> 10.12 KB, recorded minified 28,247 -> 28,356 B, measured locally (linux) at 10,103 B brotli / 28,356 B minified (+109 B minified over the recorded size): a disposal during a pending pass defers releasing lazy memos until the pass ends, so a memo the rebuilt child reads again is not released and re-run. Correctness; CI re-bases.
    // Every comparator call guarded, default comparators on a fast path (#4111, 2026-10-20, over next @ 6371b910): 10.12 KB -> 10.14 KB, recorded minified 28,356 -> 28,383 B (+27 B), measured in CI at 10,121 B brotli. `isSame` is the one guarded comparator call (a NotReady read is a change, any other throw goes to the node's boundary, A3), with `isEqual` on a fast path so the propagation benches keep next's speed. Size-Exception accepted by the maintainer (2026-10-19). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // Writable memo write clears its error without a torn read (#4110, 2026-10-20, over next @ 7014aca4, accepted by the maintainer): 10.14 -> 10.16 KB, recorded minified 28,383 -> 28,443 B, measured locally (linux) at 10,144 B brotli / 28,443 B minified (+60 B minified over the recorded size), which includes #4163's +9 B merged without re-recording: a write to an errored writable memo recovers it at commit and keeps the error shown until then, and clears an error a pass staged under the same hold. Correctness; matches CI's numbers.
    // Verdict-mount lane provenance for nested first passes (#4166, 2026-10-20, over next @ 5a4b2e85): 10.16 KB -> 10.19 KB, recorded minified 28,443 -> 28,463 B (+20 B), measured in CI at 10,173 B brotli. A module-local laneRoot carries the mount's lane through nested first passes, gated on the lane engine, so bundles without it shrink. Size-Exception accepted by the maintainer (2026-10-20). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // Throwing cleanups no longer abort teardown (#4213, 2026-10-21, over next @ a2a5b6f8): 10.19 KB -> 10.25 KB, recorded minified 28,463 -> 28,625 B (+162 B), measured in CI at 10,236 B brotli. Every onCleanup and effect cleanup runs when one throws; the first error is rethrown by a root's dispose() or at the end of the flush. Size-Exception accepted by the maintainer (2026-10-21). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // Keyed optimistic guess folds a correction (D-34, #4210, 2026-10-21, accepted by the maintainer 2026-10-22, re-measured over next @ db8241ce): 10.25 -> 10.30 KB, recorded minified 28,625 -> 28,735 B (+110 B, golfed from +142 B at the maintainer's request), measured locally (linux) at 10,281 B brotli: `laneWrite` hands a current truth on a guess to the store's `_laneRebase` hook (one hook for the re-base and the fold), and a folded lane carries the store's reader of it (`Transaction.folded`), which `laneRead`, `latest()` (`verdictValue`) and a folded lane's list pass in `read()` use. The floors carry none of it. Correctness. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // latest() tears ahead of an optimistic lane whatever the JSX grouping (#4304 / #4284, 2026-10-26, over next @ 2f7dc84c, accepted by the maintainer): 10.30 -> 10.38 KB, recorded minified 28,735 -> 28,817 B (+131 B minified over this PR's base), measured in CI at 10,368 B brotli. A render effect that read a verdict and entered a guess lane the seam had not judged is re-run from the mainline seat when that lane holds (`laneSeams`'s `entered` list), so its `latest()` shows the guess beside the held screen in one effect as in split ones. Correctness; the floors carry none of it. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // An isPending() probe wakes a dormant memo outside its window (#4366, 2026-10-28, over next @ 5f60713a): cap 10.38 KB unchanged, recorded minified 28,817 -> 28,680 B (+4 B minified over next), measured locally (linux) at 10,380 B brotli. A lazy or dormant memo (an unowned memo left with no reader) woken by a read inside `isPending`/`latest` recomputed inside the probe's window, so it derived from its sources' committed values; the wake now runs outside it, as a pull does (A31). Correctness. Recorded minified = measured; CI re-bases.
    // A frame node re-run outside its hold re-derives the readers of the staging it replaces (#4378, 2026-10-28, over next @ b68942ca): cap unchanged, recorded minified 28,680 -> 28,693 B, measured locally (linux) at 10,384 B brotli / 28,693 B minified (+15 B minified over next). A held boundary output, and the boundary trees and outputs above it, re-run outside the hold published the committed fallback back unchanged, so their readers kept the hold's stale run of the content and the landing applied it: an empty hole. The re-derive sits in recompute's mainline-publish arm, the one place every frame node drops a staging. Correctness.
    // Batch re-record (2026-10-29, over next @ 3b7ea81c): 10.38 -> 11.03 KB, recorded minified 29,086 -> 30,373 B (+1287 B), measured in CI at 11,019 B brotli. Growth is the 2026-10-29 bug-fix batch (#4401, #4397, #4383, #4393, #4406); the maintainer asked for one re-record on next after it (2026-10-29). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // Verdict and lane upkeep folds out of builds without those engines (2026-10-29, over next @ 9545058d): 11.03 -> 11.05 KB, recorded minified 30,373 -> 30,407 B (+34 B), measured in CI at 11,036 B brotli. The engines' hook guards: the floors drop 285 B minified (hello world 10,059 -> 9,967 B brotli, back under the 10 KB stop), a build with the verdict engine carries the guards. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Ratchet (2026-10-30, next @ 32163a9, size job 123956613767): 11.05 KB ->
    // 11.04 KB, recorded minified 30,407 -> 30,408 B; CI-measured at 11,026 B
    // (30,408 B minified). Lower only: cap at measured + 10 B rounded up to
    // 0.01 KB; recorded minified never raised.
    // A held memo's parked reader re-derives at the seam (#4439, 2026-10-30, over next @ b249ad96): 11.04 KB -> 11.07 KB, recorded minified 30,408 -> 30,492 B (+84 B), measured locally (linux) at 11,057 B brotli. `laneSeams` also re-derives a reader whose pass read a held node, so `isPending` of a memo parked behind a held one turns true. Correctness. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // A probe beside `latest()` outside any Loading no longer loops on a refetch (F-6, D-23; 2026-10-30, over next @ 7135a77a): 11.07 KB -> 11.10 KB, recorded minified 30,492 -> 30,569 B (+77 B), measured locally (linux) at 11,085 B brotli. `pendingVerdict` remembers the transaction a `latest` read of an unheld flight opened, and a probe in it joins the verdict lane without asking to re-run at its landing (the re-run re-opened it every flush). Correctness. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Batch re-record (2026-10-30, over next @ 563b6b0): cap unchanged, recorded minified 30,569 -> 30,596 B (+27 B), measured locally (linux) at 11,092 B brotli. Growth is the 2026-10-30 merges (#4454, #4457, #4461). Recorded minified = measured.
    // D-28's verdict-seat reset compares holds, not lane objects: a seated leaf reading a merged transaction's verdict lane stays the hold's verdict reader (`laneRead`) (#4427, #4455, 2026-10-30, over next @ cddaa76): 11.10 KB -> 11.12 KB, recorded minified 30,596 -> 30,641 B (+45 B), measured locally (linux) at 11,109 B brotli. Correctness. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // A staged error reaches the memos and derived stores that derive from it (#4456, 2026-10-30, re-measured over next @ b773146): 11.12 KB -> 11.17 KB, recorded minified 30,641 -> 30,771 B (+130 B), measured locally (linux) at 11,153 B brotli. The settle walk marks a derivation of a staged error with it, and a derived store's family hears it (D-41), with the verdict engine alone. Correctness; Size-Exception in #4456. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // A verdict reader born into a hold joins it at its re-pass (#4471, #4467, 2026-10-30, re-measured over next @ 749b0d7): cap unchanged at 11.17 KB, recorded minified 30,771 -> 30,800 B (+29 B), measured locally (linux) at 11,166 B brotli. Correctness (D-25, D-13); Size-Exception in #4471 for the floor. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // A derived store with no live leaf skips its flight's observe (#4479, 2026-10-30, re-measured over next @ 663ecb0): 11.17 KB -> 11.19 KB, recorded minified 30,800 -> 30,822 B (+22 B), measured locally (linux) at 11,177 B brotli. Correctness (F-3, D-11); Size-Exception in #4479 for the floor. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // A lane's held reader never makes the flush join the lane (D-37, #4440, 2026-10-30, over next @ d0fc2851): cap unchanged at 11.19 KB, recorded minified 30,822 -> 30,840 B (+18 B), measured locally (linux) at 11,185 B brotli. joinFuture returns on a lane's transaction, gated on the lane engine (bundles without lanes pay 0 B). Correctness. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Batch re-record (2026-10-30, over next @ 643a7a7: #4473, #4475, #4478, #4459): 11.19 KB -> 11.29 KB, recorded minified 30,840 -> 31,101 B (+261 B), measured at 11,271 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-10-30, over next @ b5077ea: #4499, #4500, #4493, #4488, #4498): 11.29 KB -> 11.35 KB, recorded minified 31,101 -> 31,245 B (+144 B), measured at 11,338 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-10-30, over next @ 71a6a75: #4512, #4506, #4509): cap unchanged at 11.35 KB, recorded minified 31,245 -> 31,260 B (+15 B), measured at 11,345 B brotli. Re-recorded once after the batch, per the batch process.
    // #4510 (a committed memo keeps its posture over a pending verdict read; #4408, D-25), measured over next @ 6bde511 with #4510 merged in: 11.35 KB -> 11.40 KB, recorded minified 31,260 -> 31,328 B (+68 B), measured at 11,382 B brotli. Growth accepted by the maintainer (2026-10-31).
    // Batch re-record (2026-11-01, over next @ 62745f6 with #4535 merged in, size job 124750323866; batch #4547, #4554, #4558, #4555, #4560, #4535): 11.40 KB -> 11.42 KB, recorded minified 31,328 -> 31,298 B (-30 B), measured at 11,407 B brotli. Minified shrank (#4560's savings); the brotli over the old cap is #4558's accepted growth plus mangle layout. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-01, over next @ 689347f, size job 124769765997 on #4563's head, whose non-test code is next's; batch #4546, #4563, test-only #4571): cap unchanged at 11.42 KB, recorded minified 31,298 -> 31,301 B (+3 B), measured at 11,416 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-01, over next @ 8a8e950: #4564, whose growth on the optimistic-engine rows the maintainer accepted 2026-11-01 07:10, "Accept with cut"): 11.42 KB -> 11.44 KB, recorded minified 31,301 -> 31,327 B (+26 B), measured at 11,422 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-01, over next @ 77be406, size job 124886513372: #4582, #4583, #4586, #4572, #4567, #4585, #4581): 11.44 KB -> 11.47 KB, recorded minified 31,327 -> 31,371 B (+44 B), measured at 11,457 B brotli. #4582 and #4581 (both accepted by the maintainer), #4585 (accepted). Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-02, over next @ a56b10b, size job 125156290178: #4596, #4601, #4602, #4603, #4608): cap unchanged at 11.47 KB, recorded minified 31,371 -> 31,386 B (+15 B), measured at 11,452 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-02, over next @ 7ea8706, size job 125205107698: #4614, #4615): 11.47 KB -> 11.48 KB, recorded minified 31,386 -> 31,394 B (+8 B), measured at 11,467 B brotli. The growth of #4614 and #4615 was accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-02, over next @ 592a43b, size job 125384016098: #4623): 11.48 KB -> 11.73 KB, recorded minified 31,394 -> 32,178 B (+784 B), measured at 11,714 B brotli. #4623's growth was accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-02, over next @ 343f007, size job 125476580572: #4625): 11.73 KB -> 11.87 KB, recorded minified 32,178 -> 32,645 B (+467 B), measured at 11,859 B brotli. #4625's growth was accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-03, over next @ 885b99b, size job 125684994005: #4633, #4634, #4637): 11.87 KB -> 11.91 KB, recorded minified 32,645 -> 32,725 B (+80 B), measured at 11,897 B brotli. #4633, #4634 and #4637 were accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-03, over next @ 6e569c7, size job 125766182293: #4639, #4641): 11.91 KB -> 11.92 KB, recorded minified 32,725 -> 32,772 B (+47 B), measured at 11,903 B brotli. #4639 and #4641 were accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-03, over next @ 061b013, size job 126059550469: #4656, #4658, #4663): 11.92 KB -> 11.99 KB, recorded minified 32,772 -> 32,951 B (+179 B), measured at 11,973 B brotli. The growth of #4656, #4658 and #4663 was accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-03, over next @ ab5b5cb, measured locally: #4667, #4669): 11.99 KB -> 12.07 KB, recorded minified 32,951 -> 33,081 B (+130 B), measured at 12,055 B brotli. The growth of #4667 and #4669 was accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Re-record (2026-11-05, over next @ 5208944, measured locally: #4682, #4677): 12.07 KB -> 12.25 KB, recorded minified 33,081 -> 33,615 B (+534 B: #4682 +7 B, #4677 +527 B), measured at 12,239 B brotli. Re-recorded in the fix's own change rather than in a batch, at the maintainer's request.
    // 2026-11-07: the producer clause (M1 lanes + S-51..S-57, S-46's plain row,
    // #4689): measured 12,692 B / 35,289 B minified; the cap raised in
    // its PR with the growth accepted (the rulings' cost on this chunk).
    // 2026-11-08: S-58 (the gate with any hop count): born-held mounts collected into a
    // lane-module list, scanned incrementally — measured 12,749 B / 35,492 B minified.
    // Batch re-record (2026-11-08, over next @ 2789ca9, measured locally: #4714, #4711, #4717, #4719, #4720): cap unchanged at 12.76 KB, recorded minified 35,492 -> 35,495 B (+3 B), measured at 12,748 B brotli. Re-recorded once after the batch, per the batch process.
    // 2026-11-08 (#4723, over next @ 701cbb3): S-58′ — a mount a probing pass opened is born held whatever its own pass reads ahead (the arm tests the stamp first in `frameRead` and `read`'s pending arm; the lane guard kept on it, D-37), and S-58″/‴ — the same mount under a guess lane waits on the lane's flight instead of being served the screen (lanes.ts `laneRead`): 12.76 -> 12.77 KB, measured 12,766 B / 35,587 B minified (+18 B brotli, +92 B minified over the batch record). 0 B on the core floor.
    // 2026-11-09 (#4726, over next @ db3d13d, measured locally, matching the PR's size job): a zombie does not retry an errored source (#4405's one-hop livelock, +11 B) and the S-46 mount stamp passes through a boundary in the mount (S-58, +33 B, lane engine only): 12.77 KB -> 12.79 KB, recorded minified 35,587 -> 35,631 B (+44 B), measured at 12,777 B brotli. Growth accepted by the maintainer.
    // 2026-11-09 (#4732, ports #4705, over next @ 5eaaf93, size job on 99197e4): an error seen through latest() shows ahead as a held value would (D-41, ruled 2026-11-09), lane engine only: 12.79 KB -> 12.81 KB, recorded minified 35,631 -> 35,699 B, measured at 12,793 B brotli. 0 B without the lane engine. Growth accepted by the maintainer.
    // 2026-11-10 (the guess layer split, over next @ 083a0bd78, size job 42782123117): the arms only a written guess reaches — `optimisticWrite`, `applyGuesses`, `take`, `supersede`, `laneCorrections`, `laneOutcome`, a write landing on a guess, a revert landing's give-back — move from lanes.ts to guesses.ts, installed with `createOptimistic`/`createOptimisticStore` (lanes.ts `installGuessLayer`, scheduler.ts `installGuessHooks`); the sub-hold core every lane needs stays in lanes.ts. This chunk no longer carries the layer: 12.81 KB -> 12.27 KB, recorded minified 35,699 -> 34,128 B, measured at 12,255 B brotli. Pay-for-use: the §8.6 split (b3926358b) ported onto today's lanes.ts; rules untouched, 50k × 3 seeds diffed against next's recording, no screen moves.
    // 2026-11-12 (#4777, over next @ dc33de680, measured locally): a restart gives back the hold its pass adopted and every hold the pass merged in since (dropFlushTx undoes the merges in reverse), Ryan accepted the bytes 2026-11-12: 12.27 KB -> 12.31 KB, recorded minified 34128 -> 34109 B, measured at 12306 B brotli / 34109 B minified.
    // 2026-11-12 (#4777 merged with next @ 0895916, #4792's reader posture included; size job on 461b6be): the two accepted growths stacked: 12.31 KB -> 12.39 KB, recorded minified 34109 -> 34364 B, measured at 12388 B brotli / 34364 B minified. Both accepted by the maintainer.
    // Batch re-record (2026-11-12, over next @ bc423eb, size job 131510061057, after #4816): 12.39 KB -> 12.54 KB, recorded minified 34,364 -> 34,737 B (+373 B), measured at 12,529 B brotli. #4816 (#4806: a display-ahead mount is born held for fragment, text and function children; S-46, D-25 narrowed 2026-11-12) after its shrink pass; growth accepted by the maintainer (2026-11-12).
    // 2026-11-12 (#4826, over next @ 4de85c2b8, size job 131576088944): 12.54 KB -> 12.78 KB, recorded minified 34,737 -> 35,388 B (+651 B), measured at 12,770 B brotli. A pass that asks reads ahead on the screen as a sync pass does (S-51 re-ruled 2026-11-12, #4778): the asker guard is out; the hold waits on the frame flight the seam parked, a second write supersedes it, and memos over a re-derived verdict memo adopt it (verdict.ts `r5`, `park`, `reask`, `adoptParked`) — behind the verdict engine's hooks, so only bundles with isPending/latest carry it (core floor -20 B minified, every-store -561 B). Growth accepted by the maintainer 2026-11-12. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // 2026-11-13 (#4827, #4824 and #4825: two guesses on one optimistic store around another action's refresh; over next @ 5755ddd, size job 131653758345 on 9e71e43): 12.78 KB -> 12.85 KB, recorded minified 35,388 -> 35,576 B (+188 B), measured at 12,834 B brotli. A dropped hold staging re-notifies its readers in a guess lane (#4825), a render effect pending on another hold's re-asks is seated (#4824), and a memo a guess lane's re-run creates reads its parent's flight as the screen (the compiled `{c ? a : b}` row). Lane engine only; growth accepted by the maintainer (2026-11-13).
    // 2026-11-13 (#4831: a render effect born in a held lane's frame (a `<For>` row's binding) gets its first run on the committed world when a correction ends the lane and drops its parked runs; over next @ ccb438d, size job 131986272150 on 9e8fceb): 12.85 KB -> 12.86 KB, recorded minified 35,576 -> 35,599 B (+23 B), measured at 12,845 B brotli. Lane engine only; growth accepted by the maintainer (2026-11-13).
    // 2026-11-14 (#4842, #4840: a reader of a shown, unheld lane's own flight is not re-queued at every reveal; over next @ 8a6de0f, size job 132241640190 on 795d0bc): 12.86 KB -> 12.87 KB, recorded minified 35,599 -> 35,617 B (+18 B), measured at 12,852 B brotli. Lane engine only; growth accepted by the maintainer (2026-11-14).
    // 2026-11-14 (#4850, #4848: when adjustHeight raises a node, liftOwned lifts the computations it owns (through roots) above it, so a binding under a raised branch no longer runs before the branch closes; over next @ ddf8281, size job 132361468878 on 57776c4): 12.87 KB -> 12.91 KB, recorded minified 35,617 -> 35,722 B (+105 B), measured at 12,899 B brotli. +102 B minified in every signals bundle. The first version's per-insert owner walk cost 5-7% on CodSpeed; this one benches like next. Growth accepted by the maintainer (2026-11-14).
    // 2026-11-14 (#4865, #4861 and #4863: a memo born in a shown lane's pass re-derives on the truth when the lane's correction voids its staging; over next @ b4647d5, size check job 132568667279 on de2e25c): 12.91 KB -> 12.94 KB, recorded minified 35,722 -> 35,787 B (+65 B: +54 B this fix, the rest carried on next), measured at 12,927 B brotli. Lane engine only; growth accepted by the maintainer (2026-11-14). Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // 2026-11-14 (#4866, #4862: lane work served a flight's committed value keeps that flight's pending when its pass succeeds, so the boundary waiting on it keeps its fallback; over next @ 9e02d02 (after #4865), size check job 132577191614 on 5c38c67): 12.94 KB -> 12.95 KB, recorded minified 35,787 -> 35,831 B (+44 B: this fix), measured at 12,938 B brotli. Lane engine only (the arm is behind the lane hook, 0 B on core floors); growth accepted by the maintainer (2026-11-14). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // 2026-11-15 (#4893, #4889: a lane's leaf reads a member pending only on refresh() re-asks as the screen (D-34 ¶3, F-11); over next @ 4195272 (after #4892, #4894, #4895), measured locally (local matched CI's size check to the byte on this branch)): 12.95 KB -> 12.96 KB, recorded minified 35,831 -> 35,843 B (+12 B: this fix plus growth carried on next), measured at 12,942 B brotli. Lane engine only; growth accepted by the maintainer (2026-11-15). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // 2026-11-16 (#4908, Milo's lean.test.ts repros: sync glitches S0-S4, netted ticks, held user effects, T1/E1/K1; over next @ 221b5f9, measured locally with the native compiler, which matched CI's size check to the byte on this branch): 12.96 KB -> 13.34 KB, recorded minified 35,843 -> 37,062 B (+1219 B), measured at 13,325 B brotli. Most of it is the verdict engine's K1 revert (D-8) and asked-question tail (A19 exc. 2), behind the verdict hooks: bundles without isPending/latest fold it away. The flush-time D-8 check (CodSpeed fix: the per-write one had cost setSignal its inlining) is part of it. Growth accepted by the maintainer (2026-11-16). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // 2026-11-16 (#4908 perf follow-up: the T1 commit drop moved to a cold helper so the commit loop keeps commitPendingNode inlined, CodSpeed update1to1; measured locally, matching CI): cap unchanged at 13.34 KB, recorded minified 37,062 -> 37,095 B (+33 B), measured at 13,338 B brotli. Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // Batch re-record (2026-11-17, over main @ 3b544ea, measured locally with the native compiler, matching CI's size check to the byte on #4980's base: #4976, #4978): 13.34 KB -> 13.38 KB, recorded minified 37,095 -> 37,135 B (+40 B), measured at 13,369 B brotli. #4976 (#4966: a first read behind isPending() is not held as a mount) and #4978 (#4969: reasks() walks a pending-source cycle once), lane/verdict engine only; both merged on the maintainer's go with their growth accepted (2026-11-17). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // Re-record (2026-11-17, over main @ d0967849a, measured locally with the native compiler, matching CI's size check to the byte): 13.38 KB -> 13.39 KB, recorded minified 37,135 -> 37,175 B (+40 B), measured at 13,375 B brotli. #4979 (#4971: a corrected lane's void staging re-notifies the readers that showed it), lane engine only; growth accepted by the maintainer (2026-11-17). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // 2026-11-18 (#4999, #5004: a held Loading `on`'s top-level children show a later guess beside a For (D-33, F-1); lane engine and boundary output only, gated on the lane hook so non-lane bundles pay 0 B; CI Size run 44247054761, over main @ ac2f97c): cap 13.39 -> 13.40 KB, recorded minified 37,175 -> 37,253 B, measured at 13,389 B brotli.
    // 2026-11-19 (#5085, carries #5075 for #5073: a mount pending only on its own lane's reveal no longer blocks that lane (S-30); lanes.ts heldMountUnder, lane bundles only; CI size head job 135764846606, over main @ bab8a53): 13.40 KB -> 13.43 KB, recorded minified 37,253 -> 37,323 B, measured at 13,411 B brotli. Growth accepted by the maintainer (2026-11-19: "we can raise caps"). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // Re-record after optimism batch 1 (2026-12-15: #5352, #5213, #5421, #5193, #5364, and #5422 carrying #5272 and #5333; CI size head job 152482524015 on 6e32771, over main @ 19c38aa; the maintainer agreed to the re-record 2026-12-15): cap 13.43 -> 13.53 KB, recorded minified 37,323 -> 37,655 B, measured 13,518 B brotli.
    // 2026-12-18 (#5467: a held lane's correction re-enqueues only derivations, not a plain signal it holds; lanes.ts dissolveLane, +5 B minified over main @ 80303fe; CI size job 155275605473): cap 13.53 -> 13.55 KB, recorded minified 37,655 -> 37,734 B, measured 13,536 B brotli. Main had already used the minified allowance (37,729 B) since the 12-15 re-record.
    // 2026-12-19 (#5255: a guess's new question re-runs the readers that probed it inside isPending (S-44, F-9, D-23); verdict.ts link stamp + async.ts guess branch, verdict bundles only, +34 B minified; growth accepted by the maintainer 2026-12-19, PR #5478): cap 13.55 -> 13.57 KB, recorded minified 37,734 -> 37,754 B, measured 13,558 B brotli.
    // 2026-12-19 (#5292: the lane hooks install with the first lane or isPending/latest read, not at import; lanes.ts armLanes, verdict bundles only; growth accepted by the maintainer 2026-12-19, PR #5479): cap 13.57 -> 13.59 KB, recorded minified 37,754 -> 37,776 B, measured 13,574 B brotli.
    // 2026-12-20 (#5484, #5485: a lane pass no longer keeps waiting on a frame it stopped asking for (S-57), and a mount another hold's pass creates stays with that hold when it reads a guess (F-7, F-1); lanes.ts laneStage + enterLane, lane bundles only, +145 B minified; growth accepted by the maintainer 2026-12-20, PR #5486): cap 13.59 -> 13.63 KB, recorded minified 37,776 -> 37,920 B, measured 13,619 B brotli.
    // 2026-12-20 (#5490: a lane pass pending only on a refresh() re-ask no longer makes its lane wait on the frame (S-57, D-34 ¶3); lanes.ts laneWait, lane bundles only, +15 B minified over main @ f61fcd2, CI size job 156203592167, PR #5491): cap 13.63 -> 13.65 KB, recorded minified 37,920 -> 37,939 B, measured 13,632 B brotli.
    // 2026-12-21 (#5509: a memo created inside a guess's render effect reads another hold's flight as that effect does, so a compiled `a() ? x : y` prop no longer leaves a guess-mounted element without its attributes (D-25); core.ts frameRead, lane bundles only, +21 B minified over main @ 5387ef4, CI size job 156638400608; growth accepted by the maintainer 2026-12-21, PR #5510): cap 13.65 -> 13.67 KB, recorded minified 37,939 -> 37,990 B, measured 13,652 B brotli.
    // 2026-12-22 (#5092: a branch a read-ahead latest() opens waits with the hold when it mounted pending content, and only latest()'s own readers show ahead (D-25, S-46); lanes.ts laneStage + verdict.ts keepReaders, isPending/latest bundles only, +223 B minified over main @ 4a36957, CI size job 157701447992; growth accepted by the maintainer 2026-12-22, PR #5552): cap 13.67 -> 13.73 KB, recorded minified 37,990 -> 38,241 B, measured 13,718 B brotli.
    // 2026-12-24 (#5588, #5578, #5577 and three audit leftovers, one record for the batch: a read-ahead reader does not keep a fallback (D-25), a guess shows beside another hold's request (F-6), a mount keeps its hold under a guess (F-7); boundaries.ts +22 B, lanes.ts/guesses.ts/scheduler.ts lane bundles only; measured locally on the four merged together over main @ 16fa309, minified corrected by CI's constant +0 B on this scenario; growth accepted by the maintainer 2026-12-24, PRs #5591, #5593, #5596, #5597): cap 13.73 -> 13.81 KB, recorded minified 38,241 -> 38,442 B, measured 13,791 B brotli.
    // 2026-12-25 (batch for #5547, #5118, #5608, #5610, #5614 and two linked guesses in one action (#5657-#5660, #5615, #5611): most of it is the re-ask check that refresh() loads (#5659) and the hydration snapshot read (#5615); measured locally on all six merged together over main @ f3aaac803, +20 B brotli, +35 B minified; growth accepted by the maintainer 2026-12-25): cap 13.81 -> 13.84 KB, recorded minified 38,442 -> 38,471 B, measured 13,821 B brotli.
    // 2026-12-26 (#5685: readers of isPending() settle beside an async memo over latest() and in a loading mount (D-25, F-7); verdict.ts observeFlight/leave + lanes.ts seam, isPending/latest bundles only, +20 B brotli, +38 B minified over main @ 46286ec03, CI size job 160564724465; growth accepted by the maintainer 2026-12-26, PR #5686): cap 13.84 -> 13.87 KB, recorded minified 38,471 -> 38,504 B, measured 13,858 B brotli.
    // 2026-12-28 (fixes for 30 regressions since 2.0.6 beside guesses, latest(), isPending() and refresh() (#5743-#5757, #5760, #5761, #5765-#5772, #5776, #5785, #5786, #5791, #5792); measured locally over main @ 6276fca9f): cap 13.87 -> 14.01 KB, recorded minified 38,504 -> 38,822 B, measured 13,995 B brotli.
    // 2026-12-28 (#5796: a switch made in an action no longer waits behind an isPending gate (F-1, D-25); scheduler.ts unheld/reruns, isPending/latest bundles only, +53 B brotli, +95 B minified over main @ aa9ad1e4b, CI size job of 887a612a8; growth accepted by the maintainer 2026-12-28, PR #5797): cap 14.01 -> 14.08 KB, recorded minified 38,822 -> 38,933 B, measured 14,062 B brotli.
    limit: "14.08 KB",
    // latest() read inline and through a memo show the same screen (#4284 through a memo; a plain write beside an async memo), 2026-10-29, over next @ 7ebd4a32: recorded minified 28,693 -> 29,086 B (+343 B minified over next), measured locally (linux) at 10,565 B brotli (+135 B over next). A render effect a verdict memo's change re-runs reads as its verdict reader for that pass (`laneDirty`), a pass that read a staging before the frame had a transaction re-derives once as a verdict reader only if the frame parks, `latest()` of a first load in flight in a verdict lane is loading (also through an identity memo, a derived store and `isPending`), a lane's dissolution leaves such a load and the nodes pending on it uninitialized instead of committing `undefined`, a verdict lane born at a seam is judged at it, a pass born in a staged reader stays the frame's on a verdict-memo read (C4, #4010), a plain write beside `latest()` computes once (the seam re-derives a pre-transaction staged reader only if the frame parks), a verdict reader's plain read of a staging in a transaction only a `latest()` opened is the frame's read, so a memo of `latest()` computes once too (D-22; not a pass with no value yet, D-6), and an error stays the display while the memo it came through re-asks, a Loading fallback behind it included (D-39, async-gen 91501 #1831). recompute's CONFIG_VERDICT clear now sits behind the lane engine: -21 B minified on every floor. Correctness; the maintainer: "only flag me if brotli goes more than 20kb" (2026-10-29). Cap unchanged; recorded minified = measured.
    capMinified: 38933,
    alias
  },
  {
    name: "signals: + until/refresh (truth readers, no optimism)",
    path: "../../packages/signals/dist/prod/index.js",
    import: "{ createSignal, createMemo, createEffect, createRoot, flush, until, refresh }",
    // The truth readers must not retain the lane engine: until()/refresh()
    // read lane nodes only through `laneRead`, which exists once something
    // installs lanes (createOptimistic, verdicts). Before core/truth.ts split
    // the truth helpers out of lanes.ts, this bundle carried all of lanes.js
    // (+4.8 KB minified / +1.6 KB brotli over the core floor). Measured at
    // 8.056 KB, minified 22195.
    // Ratchet up (2026-10-15, merged with next @ b8617ecd): 8.07 -> 8.11 KB
    // (22,195 -> 22,255 B minified), measured at 8,095 B. createDeferred
    // (#4067) grew the signals core this bundle shares (+60 B minified); no
    // lane code came back. Cap set at measured + 10 B rounded up to 0.01 KB.
    // Accepted by the maintainer (2026-10-15, "Ratchet up").
    // Size-Exception (a held error waits for its frame, D-41, #4085, 2026-10-15):
    // 8.11 -> 8.29 KB, measured locally at 8279 B against `next` @
    // 4a1ed17's 8095 (+184 B; +461 B minified, 22255 ->
    // 22716) — the signals core: an error a held node finds is staged like a
    // value and published at its frame's commit, a shown error stays the
    // display through its retry, `latest` throws a staged error. Cap set at
    // measured + 10 B rounded up to 0.01 KB. Accepted by the maintainer
    // 2026-10-15 (golf first, then raise by what is left).
    // Ratchet (2026-10-15): 8.29 KB -> 7.86 KB, recorded minified 22,716 ->
    // 21,584 B; measured locally (linux) at 7,850 B (21,584 B minified). Lower
    // only: cap at measured + 10 B rounded up to 0.01 KB; recorded minified
    // never raised.
    // Stale staged error cleared on re-run (#4109, 2026-10-19, over next @ fda29a4c): 7.86 KB -> 7.88 KB, measured in CI at 7,863 B brotli / 21,639 B minified (+38 B minified over next): a re-run pass drops an earlier pass's staged error before it computes, so a recompute that no longer throws does not publish the old one. Correctness; Size-Exception accepted by the maintainer (2026-10-19). Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Lazy memo read through a rebuilt child memo (#4142, 2026-10-19, over next @ a9b9f9e4, accepted by the maintainer): 7.88 -> 7.95 KB, recorded minified 21,639 -> 21,745 B, measured locally (linux) at 7,937 B brotli / 21,745 B minified (+106 B minified over the recorded size): a disposal during a pending pass defers releasing lazy memos until the pass ends, so a memo the rebuilt child reads again is not released and re-run. Correctness; CI re-bases.
    // Every comparator call guarded, default comparators on a fast path (#4111, 2026-10-20, over next @ 6371b910): 7.95 KB -> 7.96 KB, recorded minified 21,745 -> 21,773 B (+28 B), measured in CI at 7,941 B brotli. `isSame` is the one guarded comparator call (a NotReady read is a change, any other throw goes to the node's boundary, A3), with `isEqual` on a fast path so the propagation benches keep next's speed. Size-Exception accepted by the maintainer (2026-10-19). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // Writable memo write clears its error without a torn read (#4110, 2026-10-20, over next @ 7014aca4, accepted by the maintainer): 7.96 -> 7.98 KB, recorded minified 21,773 -> 21,832 B, measured locally (linux) at 7,969 B brotli / 21,832 B minified (+59 B minified over the recorded size), which includes #4163's +9 B merged without re-recording: a write to an errored writable memo recovers it at commit and keeps the error shown until then, and clears an error a pass staged under the same hold. Correctness; matches CI's numbers.
    // Verdict-mount lane provenance for nested first passes (#4166, 2026-10-20, over next @ 5a4b2e85): cap 7.98 KB unchanged, recorded minified 21,832 -> 21,802 B (-30 B), measured in CI at 7,960 B brotli. A module-local laneRoot carries the mount's lane through nested first passes, gated on the lane engine, so bundles without it shrink. Size-Exception accepted by the maintainer (2026-10-20). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // Throwing cleanups no longer abort teardown (#4213, 2026-10-21, over next @ a2a5b6f8): 7.98 KB -> 8.05 KB, recorded minified 21,802 -> 21,946 B (+144 B), measured in CI at 8,036 B brotli. Every onCleanup and effect cleanup runs when one throws; the first error is rethrown by a root's dispose() or at the end of the flush. Size-Exception accepted by the maintainer (2026-10-21). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // A frame node re-run outside its hold re-derives the readers of the staging it replaces (#4378, 2026-10-28, over next @ b68942ca): cap unchanged, recorded minified 21,946 B unchanged, measured locally (linux) at 8,044 B brotli / 21,792 B minified (+16 B minified over next). A held boundary output, and the boundary trees and outputs above it, re-run outside the hold published the committed fallback back unchanged, so their readers kept the hold's stale run of the content and the landing applied it: an empty hole. The re-derive sits in recompute's mainline-publish arm, the one place every frame node drops a staging. Correctness.
    // Batch re-record (2026-10-29, over next @ 3b7ea81c): 8.05 -> 8.16 KB, recorded minified 21,946 -> 22,004 B (+58 B), measured in CI at 8,142 B brotli. Growth is the 2026-10-29 bug-fix batch (#4401, #4397, #4383, #4393, #4406); the maintainer asked for one re-record on next after it (2026-10-29). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // Ratchet (2026-10-29, next @ 5d57e12, after the 2026-10-29 afternoon batch
    // (#4418, #4414)): 8.16 KB -> 8.06 KB, recorded minified 22,004 -> 21,718
    // B; CI-measured at 8,049 B (21,718 B minified). Lower only: cap at
    // measured + 10 B rounded up to 0.01 KB; recorded minified never raised.
    // Ratchet (2026-10-30, next @ 32163a9, size job 123956613767): cap
    // unchanged at 8.06 KB, recorded minified 21,718 -> 21,719 B; CI-measured at 8,041 B
    // (21,719 B minified). Lower only: cap at measured + 10 B rounded up to
    // 0.01 KB; recorded minified never raised.
    // Batch re-record (2026-10-30, over next @ 563b6b0): cap unchanged, recorded minified 21,719 -> 21,732 B (+13 B), measured locally (linux) at 8,043 B brotli. Growth is the 2026-10-30 merges (#4454, #4457, #4461). Recorded minified = measured.
    // 2026-11-07: the producer clause (M1 lanes + S-51..S-57, S-46's plain row,
    // #4689): measured 8,107 B / 21,776 B minified; the cap raised in
    // its PR with the growth accepted (the rulings' cost on this chunk).
    // 2026-11-14 (#4850, #4848: when adjustHeight raises a node, liftOwned lifts the computations it owns (through roots) above it, so a binding under a raised branch no longer runs before the branch closes; over next @ ddf8281, size job 132361468878 on 57776c4): 8.12 KB -> 8.15 KB, recorded minified 21,776 -> 21,847 B (+71 B), measured at 8,131 B brotli. +102 B minified in every signals bundle. The first version's per-insert owner walk cost 5-7% on CodSpeed; this one benches like next. Growth accepted by the maintainer (2026-11-14).
    // 2026-11-16 (#4908, Milo's lean.test.ts repros: sync glitches S0-S4, netted ticks, held user effects, T1/E1/K1; over next @ 221b5f9, measured locally with the native compiler, which matched CI's size check to the byte on this branch): 8.15 KB -> 8.23 KB, recorded minified 21,847 -> 21,983 B (+136 B), measured at 8,218 B brotli. Growth accepted by the maintainer (2026-11-16). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // 2026-11-16 (#4908 perf follow-up: the T1 commit drop moved to a cold helper so the commit loop keeps commitPendingNode inlined, CodSpeed update1to1; measured locally, matching CI): cap unchanged at 8.23 KB, recorded minified 21,983 -> 22,015 B (+32 B), measured at 8,212 B brotli. Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // 2026-11-26 (re-record on main @ 50a4bfd, CI size job 139854329831 on #5218 (71c1e57), whose tree is main @ 50a4bfd; growth from #4906 (thin store engine), #5209 (prod effect cleanup check) and #5218 (re-park drops a disposed source)): 8.23 KB -> 8.25 KB, recorded minified 22,015 -> 22,047 B, measured at 8,235 B brotli. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured. Accepted by the maintainer (2026-11-26).
    // 2026-11-27 (re-record on main @ f7b6b9c, CI size job 140452073488 on #5241 (94568d1), whose tree is main @ f7b6b9c plus a test-only change; growth from #5221, #5225, #5228, #5235 and #5236 (all merged 2026-11-27)): 8.25 KB -> 8.27 KB, recorded minified 22,047 -> 22,082 B, measured at 8,256 B brotli. Accepted by the maintainer (merges approved 2026-11-27). Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Re-record after optimism batch 1 (2026-12-15: #5352, #5213, #5421, #5193, #5364, and #5422 carrying #5272 and #5333; CI size head job 152482524015 on 6e32771, over main @ 19c38aa; the maintainer agreed to the re-record 2026-12-15): cap 8.27 -> 8.30 KB, recorded minified 22,082 -> 22,153 B, measured 8,283 B brotli.
    // 2026-12-18 (#5461 for #5459: dispose() parks an owner its parent's running pass removes, until that pass commits; offset in the floor by creatorPass() and dropping GlobalQueue._dispose, so hello world stays under 10,000 B; CI size check job 155041181250 on 6d0d9ee, over main @ 3750297; the maintainer chose always-in-dispose with offsets, 2026-12-18): 8.30 KB -> 8.32 KB, recorded minified 22,153 -> 22,257 B, measured 8,304 B brotli. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // 2026-12-25 (batch for #5547, #5118, #5608, #5610, #5614 and two linked guesses in one action (#5657-#5660, #5615, #5611): most of it is the re-ask check that refresh() loads (#5659) and the hydration snapshot read (#5615); measured locally on all six merged together over main @ f3aaac803, +113 B brotli, +232 B minified; growth accepted by the maintainer 2026-12-25): cap 8.32 -> 8.44 KB, recorded minified 22,257 -> 22,442 B, measured 8,423 B brotli.
    limit: "8.44 KB",
    capMinified: 22442
  },
  {
    name: "app: render + one signal (the simple-app floor)",
    // Missed-wake fix (#3037): the pinned 10 KB floor gives way to a P0
    // correctness hole — writes landing beneath a subscriber's own recompute
    // were silently swallowed (heap refuses RECOMPUTING nodes), leaving
    // projections permanently stale. Measured at 10.06 after a dedupe pass
    // (insertSubs loop `_sub` hoist); the remaining ~58 B is the latch, the
    // recompute reschedule tail, and the reentrancy guard — see the
    // isPending/latest note.
    //
    // Stage-3 batch (pre-release ratchet): 10.1 -> 10.55 KB, measured at
    // 10.34. Entirely the signals-core bytes from the core-floor note —
    // the app growth across all four app scenarios tracks the signals
    // scenarios byte-for-byte (the linked dom-expressions runtime updates
    // contributed ~nothing to the client bundles).
    //
    // Upstream drift ratchet (2026-08-27): the shared effect notifier's
    // always-retained core bytes ate the last headroom (measured 10.56).
    // +50 B of cap, not a feature.
    //
    // next merge (2026-08-28): 10.6 -> 10.65 KB, measured at 10.61 — the
    // branch's insert seam plus next's post-cap drift summing in the same
    // floor.
    //
    // rc.5 signals drift (2026-08-30): 10.65 -> 10.7 KB, measured at 10.66.
    // The refresh() quiescence promise's settle-walk bytes (51ffcb9a) are
    // core-retained, so every app floor pays them. Drift, not a regression.
    //
    // #3164 fold ruling (2026-08-31): 10.7 -> 10.73 KB, measured at 10.72
    // — the signals core-floor arm + asyncWrite wake (see those notes).
    //
    // Fold relocation pass (2026-09-01): 10.73 -> 10.72 KB, measured at
    // 10.71 — the core-floor relocation (see that note).
    //
    // In-place class mutation fix (#3188): 10.80 -> 10.84 KB, measured at
    // 10.834. className() retains the last applied object/array snapshot so
    // shared-reference reruns can diff mutations without deleting external
    // classes.
    path: "minimal-app.js",
    //
    // Patch-channel removal (2026-09-02): 10.86 -> 10.73 KB, measured at
    // 10.70. The channel is deleted from next — regions own value delivery,
    // the unified-For design owns structure — reclaiming the core-retained emission seams.
    // Preload identity canonicalization, rebased onto next (2026-09-02):
    // 10.73 -> 10.74 KB, measured at 10.731 against next's 10.700 with only
    // dist/web.js swapped. Not retained code: the tree-shaken bundle is
    // byte-identical and web.js contributes the same 7106 minified bytes on
    // both sides. head.ts gains two top-level helpers this bundle never
    // reaches (asciiLowerCase, qualifierValue), which shifts esbuild's
    // identifier allocation over the same-length output — brotli layout
    // drift, 31 B. Ratcheted to the next 0.01 kB per this file's rule.
    // Tracked-effect wakes ride the heap (#3291, 2026-09-06): 10.74 -> 10.78
    // KB, measured at 10.751 macOS (+21 B; brotli drift — the minified core
    // shrank, see the createStore note). Linux CI has measured ~23 B above
    // macOS on this scenario, hence the extra 0.02 kB.
    // Contested-effect re-derivation (#3322, 2026-09-09): 10.78 -> 10.85 KB,
    // measured at 10.82. Core scheduler cost; see the core-floor note.
    // Effect ownership on finalize re-entry (#3319, 2026-09-09): 10.85 KB -> 10.92 KB,
    // measured at 10.883. Core scheduler cost; see the core-floor note.
    // Incremental heap marking (#3350, 2026-09-10): 10.92 -> 10.96 KB,
    // measured at 10.924 against next's 10.895. A one-call swap in
    // insertIntoHeap (`heap._marked = false` -> `markNode(n)`, dropping the
    // DIRTY test markNode already performs); createStore and isPending
    // scenarios both shrank on the same build, so the +29 B here is brotli
    // layout drift, not retained code.
    //
    // Lane authority (#3335, #3334, #3330, #3331, A15 re-rule; ported from
    // #3347 onto `next` @ 4935c7dd, 2026-09-11): 10.92 -> 11.12 KB, measured
    // at 11121 B against `next`'s 10924 (+197 B) — the core seams (see the
    // core floor note)
    // and, where the app retains lanes, the engine they dispatch to.
    // Second write while an async chain is in flight (#3373–#3376,
    // 2026-09-12): 11.15 -> 11.25 KB, measured at 11212 B against `next`'s
    // 11145 (+67 — the core seams, see the core floor note).
    // Boundary reset ends the hold (#3375 ruling, 2026-09-12): 11.25 -> 11.30 KB,
    // measured at 11243 B against 11212 (+31); see the core floor note.
    // #3372/#3377 (2026-09-12): 11.30 -> 11.35 KB, measured at 11295 B against 11243
    // (+52); see the core floor note.
    // #3426/#3427/#3407 (2026-09-14): 11.35 -> 11.40 KB, measured at 11368 B
    // against `next`'s 11322 (+46); see the core floor note.
    // Held-input rules (#3408, #3410; 2026-09-14, on top of #3434): 11.40 ->
    // 11.45 KB, measured at 11417 B against `next`'s 11368 (+49) — `enterStagedRead` on read()'s value
    // selections and the deferred dependency trim; see the core floor note.
    // Born held (A29 creation-time form, #3451; 2026-09-15): 11.45 -> 11.65 KB,
    // measured at 11566 B against `next`'s 11407 (+159); the signals-core
    // bytes from the core floor note, nothing app-side.
    // A28 — writes visible at flush, read-side (2026-09-15): measured at 11,829 B
    // against `next` (+179 B); the signals core delta, see the core floor note.
    // Hold-consistency batch 2 (#3479, 2026-09-15): measured at 11,974 B; the signals
    // core delta, see the core floor note.
    // Lanes stage (#3479 review, 2026-09-16): 12.05 -> 12.15 KB, measured at
    // 12,075 B rebased over #3488 (its +100 B minified reporter wake, in cap on
    // `next` by 1 B, plus this PR's +139 B core-retained arms — see the
    // treeshake ceiling note); the signals core delta, nothing app-side.
    // One `unflushed` for signal and store (spec O4, 2026-09-16): 12,200 B (+50 over
    // the cap); CONFIG_ADOPTED_UNFLUSHED set at adoption, cleared by the carrying
    // flush; +56 B minified in the signals floor (25,193 -> 25,249).
    // Move 3b, one implementation per rule (#3523, 2026-09-17), rebased over
    // #3518/#3522: readerSeesCommitted / visibleOverride (step 1, merged as
    // #3515), the store's node reads through it (step 2), recordStaleReplay
    // (step 3), A29 at the store's untracked paths (step 4), S7, one ownership
    // relation ownsHold (6b) and serve() — Rule 1's one slow selection (6c).
    // Core minified: +31 (replay helper) +1 (enterStagedRead null node) +44
    // (ownsHold, not inlined) +88 (serve wrapper/parameter/guard) = +164 B.
    // Five store/signal divergences fixed (posture-store-parity S4, S5, S7, S8;
    // S6 ruled and deferred); every paired matrix state row-identical.
    // Measured at 12,274 B (+24 over the rebased cap).
    // A write is a proposal (A34, #3494 / #3519 review, 2026-09-17): 12,351 B against
    // `next`'s 12,274 (+77 B). Core-retained: `batchJoins` (a held node's
    // mainline write records the join and schedules; drained inside flush's
    // try, the fast sync path defers to it), the adoption loop's no-proposal
    // drop (signals and writable memos, through commitPendingNode), a
    // kept-tail pending mark re-deriving its subscriber (A30), and
    // reporterBlocksSource following `_pendingSources` one hop.
    // Hybrid handoff rule 4 (#3498, 2026-09-18): 12.40 -> 12.45 KB, measured at
    // 12,385 B against `next`'s 12,360 (+25 B). Layout drift only: this bundle
    // retains none of the hybrid store branch (verified — the minified output
    // is the same 34,727 B and differs only in which short names the minifier
    // hands out); ratcheted so the 15 B of remaining headroom does not flake
    // on Linux. 0 B in the signals floor.
    // `on` re-arms at the flush's finalize (#3540, 2026-09-21): 12,472 B,
    // +22 B over the cap — the scheduler's `pendingRearms` drain sits on the
    // flush path every app retains (see the `+ createStore` note).
    // rc.10: on follows the frame (#3540): 12,473 B against `next`'s 12,472
    // (+1 B) — the core floor's drain move; within the cap.
    // Lazy memo relink + dead-owner freeze (#3555, 2026-09-22): 12.50 ->
    // 12.55 KB, measured at 12,510 B against `next`'s 12,489 (+21 B):
    // linkChild on reawaken, the freeze branch in prepareComputed, and
    // disposeChildren's post-disposal sibling read (+63 B minified in the
    // signals core, see the core floor note); the rest is mangler/brotli
    // layout. 0 B in solid and web.
    // A node disposed during its own pass stays disposed, the pass void
    // (#3621, 2026-09-23): 12.55 -> 12.60 KB, measured at 12,552 B against
    // `next`'s 12,522 (+30 B; +2 over the cap). The signals core's +72 B
    // minified (see the core floor note): recompute's `finally` mask carries
    // REACTIVE_DISPOSED and the pass returns on it — `clearDeps`, the flight
    // retire, the lane restore. 0 B in solid and web.
    // Observability surface prune (2026-09-24): 12.60 -> 12.61 KB, measured
    // at 12,603 B against `records-channel`'s 12,581 (+22 B; +3 over the
    // cap). Layout drift only: the minified output is the same 35,497 B and
    // differs only in which short names the mangler hands out — the prod
    // export sets changed (`ownerPath`/`diagnosticGuideUrl` off `solid-js`,
    // `setConsoleFooter` on `@solidjs/signals`), all of it tree-shaken here.
    // An independent gzip -9 of the two bundles: 13,868 vs 13,866. 0 B retained.
    // Stage 8 Phase A live transport (#3653, 2026-09-25): 12.61 -> 12.67
    // KB, measured at 12,655 B against `next`'s 12,592 (+63 B; 45 B over
    // the cap). Per-module metafile: the signals core is the ONLY module
    // that moved (+120 B minified, `captureWriteSnapshot` behind
    // `setSignal`, see the core floor note); the 153 B of solid.js and the
    // whole of web.js retained here are byte-identical. The per-scope
    // takeover in solid's hydration wrappers is not reached from `render`.
    // A lane frame is the run's (#3662, 2026-09-26): 12.67 -> 12.78 KB,
    // measured at 12,725 B against `next`'s 12,619 (+106 B). Core-retained ripple of the
    // lane-frame sites — see the core floor note.
    // Bundler switch, esbuild -> Rolldown 1.2.11 (2026-09-26): 12744 -> 12039 B
    // on the same artifacts (next @ cad2ce724); cap re-based to 12.04 KB, measured
    // rounded up to the next 0.01 kB. Deltas across this line are not comparable.
    // Rebased onto `next` @ ee49b3eee (2026-09-28): 12039 -> 12047 B (+8 B) — the
    // three signals fixes that landed since the switch was measured (#3678 F3/F5,
    // #3684 F6, #3682 F1; the esbuild notes above record them), now Rolldown-measured;
    // cap 12.05 KB, measured rounded up to the next 0.01 kB.
    // Memo lane passes park a lane frame (#3698, 2026-09-28): cap unchanged at
    // 12.05 KB, measured at 12,011 B against `next` @ f1b07761f's 12,047 (-36 B;
    // -3 B minified). The same parking-gate change as the `+ isPending/latest`
    // note; brotli layout turns the -3 B minified into a saving here. Not
    // lowered (frozen caps only fall on a deliberate ratchet).
    // Size-Exception (settle fast path, 2026-10-04): 9.81 -> 9.83 KB, measured
    // at 9,812 B against `next` @ 924d909d9's 9,801 (+11 B; 2 B over the cap;
    // +5 B minified). The seam's effect-queue merge is skipped on the plain
    // flush — nothing parked, no lane reveal, no landing — and the per-flush
    // list resets run only on a non-empty list: ~100 ns less fixed cost per
    // flush (one signal + one render effect + flush: 240 -> 133 ns; a 20k-key
    // store commit: 844 -> 748 ns). Brotli layout: the same +5 B minified
    // measures -16 B on `+ createStore`, 0 B on the CSR app, +28 B on
    // `+ every store primitive family` and +17/+21 B on the two pages (both
    // within their caps); 44 equivalent encodings measured, none under every
    // cap at once, this one the smallest minified. Accepted by the
    // maintainer (2026-10-04). The cap is frozen again at 9.83 KB
    // (measured + 10 B).
    // Size-Exception (fuzz Batch A, #3801, 2026-10-05): 9.83 -> 9.86 KB,
    // measured at 9,848 B by CI against `next` @ b0bad0267's 9,811
    // (+37 B; 18 B over the cap; +56 B minified) — fuzz Batch A
    // F3/F4/F9/F10-11/F13 (+56 B minified batch on the core floor: landing
    // re-judge +11, blockedBy errored tail +16, verdict settle +16, born-held
    // lane re-stage +13, verdict pull +1). Cap set at measured + 10 B rounded
    // up to 0.01 KB. Accepted by the maintainer (2026-10-05). The cap is
    // frozen again at 9.86 KB.
    // Ratchet (2026-10-06, seed, next @ fff1615ee, Size run 37443080193): cap
    // unchanged at 9.86 KB, recorded minified 27,687 B (first record);
    // CI-measured at 9,856 B (27,687 B minified). Lower only: cap at measured +
    // 10 B rounded up to 0.01 KB; recorded minified never raised.
    // Size-Exception (first-pass lane seating, #3869 — #3835/#3851,
    // 2026-10-07): 9.86 KB -> 9.88 KB (floor-caps.json), measured at 9,867 B
    // by CI (Size run 37642512669) against `next` @ 53ef0e69e's 9,884 (-17 B;
    // 7 B over the cap; +33 B minified, 27,698 -> 27,731; recorded 27,687 ->
    // 27,731) — the signals core: a first pass seated in its creator's guess
    // lane, the verdict-lane filter, lane work over a pending flight entering
    // (#3843), a verdict lane's mount born held for a staged read, and
    // verdict-lane stagedReaders. Cap set at measured + 10 B rounded up to
    // 0.01 KB. Accepted by the maintainer 2026-10-07. The cap is frozen again
    // at 9.88 KB.
    // Size-Exception (a new async memo created over a hold lands its first
    // answer into it, #3800, 2026-10-07): 9.88 KB -> 9.93 KB (floor-caps.json),
    // measured at 9,914 B by CI (Size run 37684843282) against `next` @
    // dafad1db3's 9,878 (+36 B; 34 B over the cap; +142 B minified, 27,730 ->
    // 27,872; recorded 27,731 -> 27,872) — the signals core: a pending first
    // pass records the transaction it was born into (`_bornIn`), and its first
    // landing stages into it while it is live (`liveTx`, `holdNode`). Cap set
    // at measured + 10 B rounded up to 0.01 KB. Accepted by the maintainer
    // 2026-10-07 on the condition hello world stays under 10 KB. The cap is
    // frozen again at 9.93 KB.
    // Size-Exception (#3884, 2026-10-08): 9.93 -> 9.94 KB, measured at 9,936 B
    // brotli / 27,895 B minified by CI (Size run 37873447222). Cap set to that
    // brotli size, rounded up to 0.01 KB. Hello world stays under 10 KB.
    // #3928 (2026-10-09): the select-value retry, including multiple, measured
    // 9,938 B / 27,891 B on the pre-merge branch and does not move this floor
    // past #3884's 9.94 KB.
    // Size-Exception (a Show branch mounted by a held write reads its own
    // transaction, #4010, 2026-10-13): 9.94 KB -> 9.98 KB (floor-caps.json),
    // measured at 9,966 B against `next` @ be845cb9's 9,919 (+47 B; 26 B over
    // the cap; +89 B minified; recorded 27,895 -> 27,945) — the signals core:
    // `holdFrame` tags a held frame's members (CONFIG_HELD_FRAME) so
    // `recompute`, `frameRead` and `stagedScreen` serve them their transaction
    // instead of the committed screen. Cap set at measured + 10 B rounded up to
    // 0.01 KB. Accepted by the maintainer 2026-10-13; it stays under 10 KB. The
    // cap is frozen again at 9.98 KB.
    // Size-Exception (createDeferred, D-40, #4067, 2026-10-14): 9.98 -> 10.01 KB (floor-caps.json)
    // (27,945 -> 27,977 B minified), measured at 9,995 B against `next`
    // @ 0109a56 — +14 B minified: the D11 check in `recompute`'s held-node
    // arm (a held deferred re-pass joins nothing, 12 B) and the
    // `REACTIVE_REASK` mask (2 B); `next` already sat 18-19 B over the
    // recorded minified. Cap set at measured + 10 B rounded up to 0.01 KB.
    // Accepted by the maintainer 2026-10-14. Hello world stays
    // under 10 KB at 9,995 B. The cap is frozen again at 10.01 KB.
    // Size-Exception (a held error waits for its frame, D-41, #4085, 2026-10-15):
    // 10.01 -> 10.17 KB, measured locally at 10155 B against `next` @
    // 4a1ed17's 9994 (+161 B; +437 B minified, 27977 ->
    // 28414) — the signals core: an error a held node finds is staged like a
    // value and published at its frame's commit, a shown error stays the
    // display through its retry, `latest` throws a staged error. Cap set at
    // measured + 10 B rounded up to 0.01 KB. Accepted by the maintainer
    // 2026-10-15 (golf first, then raise by what is left).
    // Ratchet (2026-10-15): 10.17 KB -> 9.56 KB, recorded minified 28,414 ->
    // 26,664 B; measured locally (linux) at 9,549 B (26,664 B minified). Lower
    // only: cap at measured + 10 B rounded up to 0.01 KB; recorded minified
    // never raised.
    // Stale staged error cleared on re-run (#4109, 2026-10-19, over next @ fda29a4c): 9.56 KB -> 9.59 KB, measured in CI at 9,576 B brotli / 26,715 B minified (+38 B minified over next): a re-run pass drops an earlier pass's staged error before it computes, so a recompute that no longer throws does not publish the old one. Correctness; Size-Exception accepted by the maintainer (2026-10-19). Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Lazy memo read through a rebuilt child memo (#4142, 2026-10-19, over next @ a9b9f9e4, accepted by the maintainer): 9.59 -> 9.66 KB, recorded minified 26,715 -> 26,824 B, measured locally (linux) at 9,644 B brotli / 26,824 B minified (+109 B minified over the recorded size): a disposal during a pending pass defers releasing lazy memos until the pass ends, so a memo the rebuilt child reads again is not released and re-run. Correctness; CI re-bases.
    // Every comparator call guarded, default comparators on a fast path (#4111, 2026-10-20, over next @ 6371b910): 9.66 KB -> 9.67 KB, recorded minified 26,824 -> 26,852 B (+28 B), measured in CI at 9,651 B brotli. `isSame` is the one guarded comparator call (a NotReady read is a change, any other throw goes to the node's boundary, A3), with `isEqual` on a fast path so the propagation benches keep next's speed. Size-Exception accepted by the maintainer (2026-10-19). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // Writable memo write clears its error without a torn read (#4110, 2026-10-20, over next @ 7014aca4, accepted by the maintainer): 9.67 -> 9.70 KB, recorded minified 26,852 -> 26,911 B, measured locally (linux) at 9,681 B brotli / 26,911 B minified (+59 B minified over the recorded size), which includes #4163's +9 B merged without re-recording: a write to an errored writable memo recovers it at commit and keeps the error shown until then, and clears an error a pass staged under the same hold. Correctness; matches CI's numbers.
    // Verdict-mount lane provenance for nested first passes (#4166, 2026-10-20, over next @ 5a4b2e85): cap 9.70 KB unchanged, recorded minified 26,911 -> 26,881 B (-30 B), measured in CI at 9,681 B brotli. A module-local laneRoot carries the mount's lane through nested first passes, gated on the lane engine, so bundles without it shrink. Size-Exception accepted by the maintainer (2026-10-20). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // Throwing cleanups no longer abort teardown (#4213, 2026-10-21, over next @ a2a5b6f8): 9.70 KB -> 9.75 KB, recorded minified 26,881 -> 27,029 B (+148 B), measured in CI at 9,738 B brotli. Every onCleanup and effect cleanup runs when one throws; the first error is rethrown by a root's dispose() or at the end of the flush. Size-Exception accepted by the maintainer (2026-10-21). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // A frame node re-run outside its hold re-derives the readers of the staging it replaces (#4378, 2026-10-28, over next @ b68942ca): cap unchanged, recorded minified 27,029 B unchanged, measured locally (linux) at 9,771 B brotli / 26,819 B minified (+16 B minified over next). A held boundary output, and the boundary trees and outputs above it, re-run outside the hold published the committed fallback back unchanged, so their readers kept the hold's stale run of the content and the landing applied it: an empty hole. The re-derive sits in recompute's mainline-publish arm, the one place every frame node drops a staging. Correctness.
    // Batch re-record (2026-10-29, over next @ 3b7ea81c): 9.75 -> 9.88 KB, recorded minified 27,029 -> 27,023 B (-6 B), measured in CI at 9,867 B brotli. Growth is the 2026-10-29 bug-fix batch (#4401, #4397, #4383, #4393, #4406); the maintainer asked for one re-record on next after it (2026-10-29). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // Ratchet (2026-10-29, next @ 5d57e12, after the 2026-10-29 afternoon batch
    // (#4418, #4414)): 9.88 KB -> 9.79 KB, recorded minified 27,023 -> 26,738
    // B; CI-measured at 9,780 B (26,738 B minified). Lower only: cap at
    // measured + 10 B rounded up to 0.01 KB; recorded minified never raised.
    // Ratchet (2026-10-30, next @ 32163a9, size job 123956613767): 9.79 KB ->
    // 9.78 KB, recorded minified 26,738 -> 26,739 B; CI-measured at 9,769 B
    // (26,739 B minified). Lower only: cap at measured + 10 B rounded up to
    // 0.01 KB; recorded minified never raised.
    // Batch re-record (2026-10-30, over next @ 71a6a75: #4512, #4506, #4509): 9.78 KB -> 9.80 KB, recorded minified 26,739 -> 26,754 B (+15 B), measured at 9,781 B brotli. Re-recorded once after the batch, per the batch process.
    // 2026-11-09 (#4727, over next @ ebd6283, size job 129310970054): a root ternary under a guess (#3835 shape, +29 B minified, lane engine only) and an Errored fallback's isPending ternary after a reset (+8 B everywhere): 9.80 KB -> 9.81 KB (floor-caps.json, Size-Exception), recorded minified 26,754 B unchanged, measured in CI at 9,808 B brotli / 26,578 B minified. Growth accepted by the maintainer (2026-11-09); cap held at 9.81 KB rather than measured + 10 B.
    // 2026-11-16 (#4908, Milo's lean.test.ts repros: sync glitches S0-S4, netted ticks, held user effects, T1/E1/K1; over next @ 221b5f9, measured locally with the native compiler, which matched CI's size check to the byte on this branch): 9.81 KB -> 9.85 KB, recorded minified unchanged at 26,754 B (measured 26,427 B), measured at 9,835 B brotli. Frozen floor (floor-caps.json, Size-Exception in the PR body). Growth accepted by the maintainer (2026-11-16). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    limit: floorCaps["app: render + one signal (the simple-app floor)"],
    capMinified: floorMinified["app: render + one signal (the simple-app floor)"],
    alias
  },
  {
    name: "app: hydrating (no stores) with Show/For/Loading/Errored/lazy",
    // The csr-app surface entered through hydrate(). Must NOT carry the
    // store engine (store/reconcile/projection/optimistic): store hydration
    // is reached through generic adapters parameterized by the core
    // primitive, so enableHydration() itself retains none of it — the
    // engine rides the wrapper the app imports to use stores. Before that
    // seam this fixture measured 22.60 KB (engine retained just by calling
    // hydrate()); 15.83 KB measured after, ceiling at the ~2% headroom
    // convention.
    //
    // loadingValue (commit #0): 16.15 -> 16.35 KB, measured at 16.04. ~210 B
    // brotli: the signals-core loading window (~110 B, see the core-floor
    // note) plus the hydration guards that hold commit #0 through the claim
    // walk — the clean-thenable unwrap guard in readHydratedValue, the
    // deferred first yield in normalizeIterator, and the hasLoadingWindow
    // probe they key on. All sit on the shared signal-hydration body that
    // every hydrating app retains.
    //
    // 2.0.0-rc: 16.35 -> 16.7 KB, measured at 16.35 (exactly at the old
    // cap). The core-floor bytes (flatten 66accfb8 + #3006 + #3009) plus
    // ~10 B from lazy()'s { export } option (#3011: the exportName pick in
    // load/hydration-lookup).
    //
    // Stage-3 batch (pre-release ratchet): 16.7 -> 17.25 KB, measured at
    // 16.92 — the signals-core bytes (see the core-floor note).
    //
    // useHead prelude relocation (#3081): 17.25 -> 17.4 KB, measured at
    // 17.31. ~120 B brotli in hydrate() itself — the head-prelude
    // normalization runs before any claiming, so it sits on the one entry
    // point every hydrating app retains and cannot shake. Golfing measured
    // ~1 B; the bytes are the fix's real cost.
    path: "hydrating-app.js",
    // Upstream drift ratchet (2026-08-27): shared effect notifier (+core)
    // and #3057 invoke's client surface since the 17.25 cap (measured
    // 17.38). Drift, not a stage-2 feature.
    //
    // next merge (2026-08-28): 17.45 -> 17.55 KB, measured at 17.48 — the
    // useHead prelude relocation (#3081, ~120 B in hydrate(), see its note)
    // arriving from next on top of the drift-ratcheted floor.
    //
    // #3164 fold ruling (2026-08-31): 17.55 -> 17.6 KB, measured at 17.59
    // — the signals core-floor arm + asyncWrite wake (see those notes).
    //
    // Fold relocation pass (2026-09-01): 17.6 -> 17.56 KB, measured at
    // 17.54 — this bundle's import graph retained the scheduler-resident
    // ledger; the relocation lets it shake.
    //
    // In-place class mutation fix (#3188): 17.67 -> 17.68 KB, measured at
    // 17.673. Hydration seeds the applied-class snapshot without mutating
    // the claimed DOM so the first live in-place change still diffs.
    //
    // Responsive image preloads (2026-09-01): 17.56 -> 17.59 KB, measured at
    // 17.570 (+29 B). The one document scenario that pays: it retains
    // `lazy`, so the whole asset-registration path is reachable and it picks
    // up the source-set branch in mountHeadResource. csr-app moved the other
    // way on brotli layout (see its note); the identity commit before this
    // one was byte-neutral in every document bundle.
    //
    // Patch-channel removal (2026-09-02): 17.72 -> 17.61 KB, measured at
    // 17.58. The channel is deleted from next — regions own value delivery,
    // the unified-For design owns structure — reclaiming the insert $ll seam and core emission bytes.
    // Contested-effect re-derivation (#3322, 2026-09-09): 17.61 -> 17.68 KB,
    // measured at 17.613. Core scheduler cost; see the core-floor note.
    //
    // Halt -> reportError + document-root preload abandon (#3338, 2026-09-10):
    // 17.68 -> 17.72 KB, measured at 17.69 (+50 B over the pre-#3338 17.64).
    // ~20 B is haltReactivity handing the cause to `reportError` so a
    // creation-time throw that ancestors fold to status (the manifest-miss
    // lazy() failure) still reaches window.onerror / telemetry instead of
    // console-only; ~20 B is hydrate() refusing the client-render fallback
    // at a document root (`nodeType === 9` -> report the preload failure and
    // stop). All diagnostic prose is dev-gated; prod ships terse strings.
    //
    // mapArray SMALL-MOVE fast path (#3227, rebased 2026-09-10): 17.72 KB ->
    // 18.34 KB, measured at 18.29 on the rebased tree (+600 B over 17.69).
    // Scan + commit as two functions (a replace compiles only the scan)
    // plus a 65-compare pre-probe in updateKeyedMap; identity-keyed mode
    // only. Lands in every scenario that bundles <For>.
    //
    // Lane authority (#3335, #3334, #3330, #3331, A15 re-rule; ported from
    // #3347 onto `next` @ 4935c7dd, 2026-09-11): 18.30 -> 18.53 KB, measured
    // at 18529 B against `next`'s 18295 (+234 B) — the core seams (see the
    // core floor note)
    // and, where the app retains lanes, the engine they dispatch to.
    //
    // Conditional pending recovery (#3371, 2026-09-11): a memo that drops
    // a pending source and recovers to an unchanged value retires that
    // source from the dependents it orphaned (settlePendingSource takes a
    // `source`; retryReaches is core-retained as the alternate-path
    // guard). +191 B minified in the in-package floor (22,457 -> 22,648);
    // measured here at 18622 B against the 18.56 KB cap.
    // Second write while an async chain is in flight (#3373–#3376,
    // 2026-09-12): 18.65 -> 18.70 KB, measured at 18678 B against `next`'s
    // 18622 (+56 — the core seams plus the collecting boundary recording
    // every source its effect is pending on, `CollectionQueue.notify`).
    // Boundary reset ends the hold (#3375 ruling, 2026-09-12): 18.70 -> 18.75 KB,
    // measured at 18721 B against 18678 (+43); see the core floor note.
    // #3372/#3377 (2026-09-12): 18.75 -> 18.80 KB, measured at 18749 B against 18721
    // (+28); see the core floor note.
    // #3426/#3427/#3407 (2026-09-14): 18.80 -> 18.85 KB, measured at 18811 B
    // against `next`'s 18780 (+31); see the core floor note.
    // Effect arm of A30 (#3438, 2026-09-14): 18.85 -> 18.90 KB, measured at
    // 18880 B against `next`'s 18816 (+64 brotli on +35 B minified); see the
    // core floor note.
    // Memo lane posture (#3442, 2026-09-14): no bump, measured at 18854 B on
    // the rebase over #3438 (+12 B minified; brotli noise absorbs it).
    // Born held (A29 creation-time form, #3451; 2026-09-15): 18.90 -> 19.10 KB,
    // measured at 19023 B against `next`'s 18899 (+124); the signals-core
    // bytes from the core floor note, nothing app-side.
    // A28 — writes visible at flush, read-side (2026-09-15): measured at 19,367 B
    // against `next` (+267 B); the signals core delta, see the core floor note.
    // Hold-consistency batch 2 (#3479, 2026-09-15): measured at 19,534 B; the signals
    // core delta, see the core floor note.
    // Lanes stage (#3479 review, 2026-09-16): 19.60 -> 19.70 KB, measured at
    // 19,606 B (+72 brotli on ~+40 B minified: recompute's derived-override
    // posture branch, fuzzer latest-1 #2481). Brotli noise: the same bytes
    // read -6 on the core floor and +16 on isPending/latest.
    // Client error hook (2026-09-16): 19.70 -> 19.80 KB, measured at 19,782 B rebased
    // over #3479–#3488. This scenario renders <Errored>, so it carries the hook
    // module (core/error-hooks.ts: the ambient registration, once-per-error,
    // the owner-label walk), retained by `createErrorBoundary`'s report —
    // ~+200 B; pay-for-use, the price of a boundary that can tell a monitor
    // what it caught. Scenarios without a boundary did not move (`render`'s
    // write of `onError` onto the root owner is the only prod-floor cost).
    // `_parent` reserved from property mangling (2026-09-16): 19.80 -> 19.85 KB,
    // measured at 19,825 B. It is the second cross-package owner field beside
    // `_name`: solid-js walks it on signals' owners (hydration's snapshot
    // root — which the prod build was mis-marking while it was mangled) and
    // the core walks it on solid-js's server owners (`ownerPath`,
    // `OBSERVE.exclude`). ~+40 B across the prod scenarios; the observe ones
    // moved by gzip noise or shrank.
    // Hydration claim-path trim (#3513, 2026-09-17): measured at 19,931 B against
    // current `next`'s 19,849 (+82). One indexed childNodes claim pass replaces
    // iterator-copy + compaction; frame ancestry is queried once per root.
    // Hydration writes land as client renders (#3504, 2026-09-17): 19.95 -> 20.05 KB,
    // measured at 20,044 B rebased over #3513 (+113 B). solid-js's createRoot
    // gains the hydration slot indirection the other primitives have plus a
    // hydrating body that marks the snapshot root; a resume window records its
    // boundary owner and `sharedConfig.isClaiming` walks `_parent` to it;
    // @solidjs/web's isHydrating consults it. 0 B in the signals floor.
    // Shared read predicates (DESIGN-CONSOLIDATION move 3b step 1, 2026-09-17):
    // readerSeesCommitted / visibleOverride / one hasActiveOverride. Minified
    // signals: core +13 B, +createStore -38 B, full bundle -72 B; brotli on the
    // pure-signals fixtures -4 / -29 / -5 B. This scenario's esbuild bundle
    // measured at 20,054 B rebased over #3507, against `next`'s 20,044 (+10 B).
    // Error hook: where thrown, apart from where met (2026-09-17): measured
    // at 20,098 B rebased over #3515, against `next`'s 20,054 (+44 B).
    // `reportClientError` takes the thrower the status wrapper already names
    // and fills `boundaryPath` beside `ownerPath`; this scenario renders
    // <Errored>, so it carries the hook module.
    // Move 3b, one implementation per rule (#3523, 2026-09-17), rebased over
    // #3518/#3522: readerSeesCommitted / visibleOverride (step 1, merged as
    // #3515), the store's node reads through it (step 2), recordStaleReplay
    // (step 3), A29 at the store's untracked paths (step 4), S7, one ownership
    // relation ownsHold (6b) and serve() — Rule 1's one slow selection (6c).
    // Core minified: +31 (replay helper) +1 (enterStagedRead null node) +44
    // (ownsHold, not inlined) +88 (serve wrapper/parameter/guard) = +164 B.
    // Five store/signal divergences fixed (posture-store-parity S4, S5, S7, S8;
    // S6 ruled and deferred); every paired matrix state row-identical.
    // Measured at 20,148 B (+48 over the rebased cap).
    // A write is a proposal (A34, #3494 / #3519 review, 2026-09-17): 20,208 B against
    // `next`'s 20,148 (+60 B). Core-retained: `batchJoins` (a held node's
    // mainline write records the join and schedules; drained inside flush's
    // try, the fast sync path defers to it), the adoption loop's no-proposal
    // drop (signals and writable memos, through commitPendingNode), a
    // kept-tail pending mark re-deriving its subscriber (A30), and
    // reporterBlocksSource following `_pendingSources` one hop.
    // Shallow store leaves stay raw (#3498, 2026-09-18): 20,260 B against
    // `next`'s 20,208 (+52 B). The hydration replay shadow copies only the
    // root for a shallow store instead of JSON-cloning the tree
    // (createShadowDraft's `shallow` branch); it sits on the shared store
    // hydration adapter this bundle retains without the store engine.
    // Hybrid handoff waits for the server answer (#3498, 2026-09-18): 20.3 ->
    // 20.5 KB, measured at 20,431 B against `next`'s 20.23 KB (+~200 B). The
    // hybrid store branch of hydrateStoreLikeFn: a pending serialized answer
    // is handed to the engine as a two-step stream (adoptedAnswerStream) whose
    // second pull — the engine's own continuation after the landing commits —
    // flips the handoff, so the client takeover no longer supersedes the
    // server flight; a `live` latch scopes the first-yield discard to that
    // one handoff run and lets a rejected answer stand until refresh(); an
    // `adopted` latch and a live-guarded flip make a dependency change before
    // the landing take over (rule 4, +42 B). Same shared store hydration
    // adapter as the entry above, retained here without the store engine.
    // Born held exempts boundaries; `on` is a key (#3540, 2026-09-18): 20,521 B
    // against `next`'s 20,431 (+90 B). Core: the same +46 B as the core floor
    // note; boundaries: the same key computed / output-pass reset / born-held
    // source retention as the CSR note.
    // rc.10: on follows the frame (#3540): 20,663 B against `next`'s 20,542
    // (+121 B). Core: the drain move (core floor note); boundaries: the same
    // `_rearm` / `_swap(lane)` / lane-aware on-node / `_settled` as the CSR
    // note. Solid: `<Errored on>` and its hydration-wrapper threading are
    // gone. 0 B in web.
    // A pending fallback's boundary is judged before the verdict (#3540,
    // 2026-09-22): 20.70 -> 20.75 KB, measured at 20,731 B against `next`'s
    // 20,679 (+52 B), rebased over #3577. Core: the pre-verdict boundary walk
    // (core floor note). Boundaries: `_judgeHeld` (the output-pending gate
    // over `_checkSources`) and the `_output` back-reference it reads; the
    // DEV rule's two-state test is shaken.
    // Chrome performance tracks (2026-09-22): 20.70 -> 20.75 KB, measured at
    // 20,672 B against `next`'s 20,663 (+9 B) with the minified bundle
    // structurally identical — same byte count, and an identifier-normalised
    // diff of the two is empty. The delta is esbuild's mangled-name
    // assignment shifting under brotli, not code: every source-name site is
    // folded (spread labels ride `spreadName` instead of call arguments, the
    // boundary names gate the call or set `_name` after it, createStore's
    // name branch is an `__OBSERVE__` block). Verify with the same
    // normalised diff before attributing a future move here to the tier.
    // Quiet hybrid handoff (#3574, 2026-09-22): 20.75 -> 20.80 KB, measured
    // at 20,781 B against `next`'s 20,737 (+44 B), rebased over #3595 and the
    // performance tracks. Solid only: the shared store hydration adapter's
    // `wrapFirstYield` step 0 + `quietAnswer` (see the store-family note).
    // Memo/signal hybrid handoff waits for the landing (memo-shaped #3574,
    // 2026-09-22): 20.80 -> 20.85 KB, measured at 20,843 B against `next`'s
    // 20,781 (+62 B). Solid only: hydrateSignalLike's hybrid branch grows
    // the store's landing-gated adoption (adoptedAnswerStream, rule-4
    // supersession, rule-3 authority transfer) in place of the
    // withHydrationGate creation flip; the quiet run reuses wrapFirstYield
    // with the adopted value as its `quiet` parameter (+1 optional
    // parameter, shared with the store adapter). 0 B in signals or web.
    // Style-gated fragment resume (#3600, 2026-09-23): 20.85 -> 20.95 KB,
    // measured at 20,919 B against `next`'s 20,883 (+36 B). Two parts.
    // Inherited: `next` at ed60f054a already measures 20,883 (33 B over
    // this cap) — #3606's `runDisposal` detach-before-run in the signals
    // core landed over #3605's 20,843 without a bump (its PR CI ran on the
    // pre-#3605 base). This PR: +36 B, solid only — the fragment ledger
    // holds a boundary's resume until a `$dfs`-parked swap lands
    // (`fragmentParked`, `whenRevealed`; `fragmentPending` reuses the parked
    // test). 0 B in web: `waitAsset`'s `{ transparent: true }` and the
    // hydrating skip in `gateHeadResource` are not in this fixture.
    // Null owner takes the transparent path; hybrid latches for non-stream
    // shapes (#3609, 2026-09-23): no bump, measured at 21,088 B against
    // `next`'s 21,056 (+32 B) rebased over #3615. Solid only — the
    // `noHydrationId()` guards (commit 1) and hydrateSignalLike dropping
    // its creation-time gate flip on non-iterable hybrid shapes (commit 2);
    // see the with-stores note for the breakdown. Brotli layout: the same
    // source measured 20,907 against the pre-#3615 `next`'s 20,919 (-12 B).
    // Errored builds a thunk fallback inside its own scope (#3620 follow-up,
    // 2026-09-23): 20.95 -> 21.00 KB, measured at 20,981 B against `next`'s
    // 20,907 (+74 B) with the minified bundle 10 B SMALLER (61,324 vs
    // 61,334): the one code change is a token removal — `Errored`'s fallback
    // call drops its `&& f.length` guard (solid only, client and server
    // dists) — and an identifier-normalised diff of the two bundles is that
    // single statement. The delta is esbuild's mangled-name assignment
    // shifting under brotli (as in the performance-tracks note above); the
    // same source measures -37 B on the with-stores app and -31 B on CSR.
    // A held derivation is not a proposal (#3612, 2026-09-23): 21.00 -> 21.10
    // KB, measured at 21,055 B against `next`'s 20,986 (+69 B). The signals
    // core's `heldDerivation` / `rederiveHeld` behind `setMemo` (+150 B
    // minified, see the core floor note). 0 B in solid and web.
    // Stage 8 Phase A live transport (#3653, 2026-09-25): 21.10 -> 21.32
    // KB, measured at 21,308 B against `next`'s 21,067 (+241 B; 208 B over
    // the cap). +710 B minified, two modules: solid.js +590 (14,133 ->
    // 14,723) and the signals core +120 (see the core floor note). The
    // solid bytes are the hydration wrappers' per-scope live takeover
    // (`readSerializedOrCompute` → `takeOver`): the one page-wide
    // `liveGate` becomes a gate per open snapshot scope (`openScopes`,
    // `liveGates`, `nodeGate`, `liveScopeOf`; `openLiveScope` /
    // `releaseLiveScope` beside `markSnapshotScope` / `releaseSnapshotScope`
    // at the root pass and each boundary's resume window), the takeover run
    // stamps a live answer with the adopted value (`LIVE_RESUME_FROM`), and
    // `subFetch`'s trace pulls only an iterator that is its own iterable
    // (`it === result`, #3647). Retained by `hydrate` whether or not the app
    // has a live source — the wrappers are one module. web.js 0 B (its
    // changes are server-side: `shareAsyncIterable` seats, frame slot
    // taps, `Loading` `on` ids).
    // A lane frame is the run's (#3662, 2026-09-26): 21.32 -> 21.43 KB,
    // measured at 21,418 B against `next`'s 21,305 (+113 B). Core-retained ripple of the
    // lane-frame sites — see the core floor note.
    // Bundler switch, esbuild -> Rolldown 1.2.11 (2026-09-26): 21416 -> 19606 B
    // on the same artifacts (next @ cad2ce724); cap re-based to 19.61 KB, measured
    // rounded up to the next 0.01 kB. Deltas across this line are not comparable.
    // Rebased onto `next` @ ee49b3eee (2026-09-28): 19606 -> 19623 B (+17 B) — the
    // three signals fixes that landed since the switch was measured (#3678 F3/F5,
    // #3684 F6, #3682 F1; the esbuild notes above record them), now Rolldown-measured;
    // cap 19.63 KB, measured rounded up to the next 0.01 kB.
    // Size-Exception (#3675, 2026-09-28): 19.63 -> 19.68 KB, measured at
    // 19,673 B against `next` @ fe1eb684f's 19,623 (+50 B; +38 B minified) —
    // `lazy()` renders the loaded component through `createComponent` instead
    // of a bare `untrack(() => Comp(props))`, so its body carries a component
    // label and STRICT_READ_UNTRACKED fires for its direct reads. The minified
    // cost is the call plus `props || {}`, paid once by every scenario that
    // bundles `lazy()`. Accepted by the maintainer ("micro perf on lazy isn't
    // critical, it's the special case"). The cap is frozen again at 19.68 KB.
    // Size-Exception (#3698, 2026-09-28): 19.68 -> 19.69 KB, measured at
    // 19,687 B against `next` @ f1b07761f's 19,673 (+14 B; 7 B over the cap;
    // -3 B minified) — a memo's lane pass parks a lane frame like an effect's
    // (`recompute`'s parking gate `isEffect && lane` -> `lane`), so a `Show`
    // over an optimistic value no longer holds an unrelated sync write for
    // the action's lifetime. The change removes tokens; the brotli growth is
    // layout over the shifted stream (the base server-components page
    // measures -54 B on the same -3 B). Accepted by the maintainer. The cap
    // is frozen again at 19.69 KB.
    // Size-Exception (#3733, 2026-10-01): 19.69 -> 19.73 KB, measured at
    // 19,727 B against `next` @ 309b08730's 19,663 (+64 B; +52 B minified).
    // Same frame-scoped mask as the core floor note; brotli layout over
    // the larger bundle. Accepted by the maintainer. The cap is frozen again
    // at 19.73 KB.
    // Rule B (#3733, 2026-10-01): 19.73 -> 19.69 KB, measured at 19,667 B
    // against `next` @ 3ed381009's 19,727 (-60 B; -80..-82 B minified). Derived
    // writes apply first, then derivations re-run: the frame-scoped mask
    // above is gone (no heap refusal, no `_manualWriteTime`, no
    // `deleteFromHeap` in the setter). Reverts the #3740 raise. The cap is
    // frozen again at 19.69 KB.
    // Size-Exception (settle fast path, 2026-10-04): 17.64 -> 17.66 KB,
    // measured at 17,650 B against `next` @ 924d909d9's 17,632 (+18 B; 10 B
    // over the cap; +4 B minified). The same seam change as the simple-app
    // floor note; brotli layout over the larger bundle. Accepted by the
    // maintainer (2026-10-04). The cap is frozen again at 17.66 KB
    // (measured + 10 B).
    // Size-Exception (fuzz Batch A, #3801, 2026-10-05): 17.66 -> 17.71 KB,
    // measured at 17,695 B by CI against `next` @ b0bad0267's 17,648
    // (+47 B; 35 B over the cap; +56 B minified) — fuzz Batch A
    // F3/F4/F9/F10-11/F13 (+56 B minified batch on the core floor: landing
    // re-judge +11, blockedBy errored tail +16, verdict settle +16, born-held
    // lane re-stage +13, verdict pull +1). Cap set at measured + 10 B rounded
    // up to 0.01 KB. Accepted by the maintainer (2026-10-05). The cap is
    // frozen again at 17.71 KB.
    // Ratchet (2026-10-06, seed, next @ fff1615ee, Size run 37443080193): cap
    // unchanged at 17.71 KB, recorded minified 52,567 B (first record);
    // CI-measured at 17,672 B (52,567 B minified). Lower only: cap at measured
    // + 10 B rounded up to 0.01 KB; recorded minified never raised.
    // Size-Exception (frames A0 correctness pass, 2026-10-06): 17.71 -> 17.73 KB
    // (floor-caps.json), measured at 17,728 B against `next` @ 49a8dca84's
    // 17,672 (+56 B; 18 B over the cap; +59 B minified, 52,567 -> 52,626) —
    // the C3 hold (frames-rulings 3.1, ruled: hydration-done counts the
    // frames client's holds): `sharedConfig.holdBoundary` in solid-js, one
    // assignment wrapping initBoundaryResume + checkHydrationComplete. Cap set
    // at the 0.01 KB step at or below measured + 10 B; recorded minified
    // 52,626 B. Accepted by the maintainer (2026-10-06, "pay the cost for
    // correctness"). The cap is frozen again at 17.73 KB.
    // Size-Exception (frames A0 correctness pass, part 2, #3849, 2026-10-07):
    // 17.73 -> 17.85 KB (floor-caps.json), measured at 17,840 B by CI (Size
    // run 37666601776) against `next` @ 3c7631a0e's 17,713 (+127 B; 110 B over
    // the cap; +168 B minified, 52,673 -> 52,841; recorded 52,626 -> 52,841) —
    // `sharedConfig.hydrateWindow` in solid-js (A2b, frames-rulings 3.2 "Cost
    // as landed": the claim window's scope capture for post-done claim
    // fidelity) and the fragment ownership predicate `_$HY.fa` read by
    // `fragmentPolicy` (A5′, rulings 3.3 claimant by rendering). Cap set at
    // measured + 10 B rounded up to 0.01 KB. Accepted by the maintainer
    // (2026-10-06, "I will follow recommendations here"; A5′ within the budget
    // he set). The cap is frozen again at 17.85 KB.
    // Size-Exception (a new async memo created over a hold lands its first
    // answer into it, #3800, 2026-10-07): 17.85 KB -> 17.91 KB
    // (floor-caps.json), measured at 17,892 B by CI (Size run 37684843282)
    // against `next` @ dafad1db3's 17,840 (+52 B; 42 B over the cap; +136 B
    // minified, 52,841 -> 52,977; recorded 52,841 -> 52,977) — the signals
    // core: a pending first pass records the transaction it was born into
    // (`_bornIn`), and its first landing stages into it while it is live
    // (`liveTx`, `holdNode`). Cap set at measured + 10 B rounded up to 0.01 KB.
    // Accepted by the maintainer 2026-10-07 on the condition hello world stays
    // under 10 KB. The cap is frozen again at 17.91 KB.
    // Size-Exception (#3884, 2026-10-08): 17.91 -> 17.93 KB, measured at 17,922 B
    // brotli / 52,998 B minified by CI (Size run 37873447222). Cap set to that
    // brotli size, rounded up to 0.01 KB.
    // Size-Exception (a re-armed boundary owns content another hold staged,
    // D-14/D-16/U-9, #4059, 2026-10-14): 17.93 -> 18.09 KB, CI measured
    // 18,074 B against `next` @ c818604's 17,887 (+187 B; 144 B over the
    // cap; +417 B minified) — the signals boundaries: `arm` records what an
    // earlier hold staged under a re-armed boundary (`heldUnder`), `_fresh`
    // keeps a pass under it the boundary's, and the seam folds a re-arm
    // whose own flush joins that hold back into it. Cap set at measured +
    // 10 B rounded up to 0.01 KB. Accepted by the maintainer 2026-10-14
    // (floor-caps.json; the floors unchanged, 0 B minified).
    // Size-Exception (createDeferred, D-40, 2026-10-15; floor-caps.json):
    // 18.09 -> 18.11 KB, measured at 18,092 B (53,350 -> 53,386 B minified)
    // with `next` @ eb4e0192 merged in. #4067's core share (the D11 check
    // in `recompute`, the REACTIVE_REASK mask) plus #4075's still-streaming
    // branch, each inside the 20 B allowance alone, together pass it.
    // Cap set at measured + 10 B rounded up to 0.01 KB. Accepted by the
    // maintainer (2026-10-14).
    // Size-Exception (a held error waits for its frame, D-41, #4085, 2026-10-15):
    // 18.11 -> 18.29 KB, measured locally at 18280 B against `next` @
    // 4a1ed17's 18091 (+189 B; +445 B minified, 53386 ->
    // 53831) — the signals core: an error a held node finds is staged like a
    // value and published at its frame's commit, a shown error stays the
    // display through its retry, `latest` throws a staged error. Cap set at
    // measured + 10 B rounded up to 0.01 KB. Accepted by the maintainer
    // 2026-10-15 (golf first, then raise by what is left).
    // Ratchet (2026-10-15): 18.29 KB -> 17.87 KB, recorded minified 53,831 ->
    // 52,593 B; measured locally (linux) at 17,855 B (52,593 B minified). Lower
    // only: cap at measured + 10 B rounded up to 0.01 KB; recorded minified
    // never raised.
    // Stale staged error cleared on re-run (#4109, 2026-10-19, over next @ fda29a4c): 18.19 KB -> 18.24 KB, measured in CI at 18,226 B brotli / 53,291 B minified (+42 B minified over next): a re-run pass drops an earlier pass's staged error before it computes, so a recompute that no longer throws does not publish the old one. Correctness; Size-Exception accepted by the maintainer (2026-10-19). Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Lazy memo read through a rebuilt child memo (#4142, 2026-10-19, over next @ a9b9f9e4, accepted by the maintainer): 18.24 -> 18.29 KB, recorded minified 53,291 -> 53,401 B, measured locally (linux) at 18,275 B brotli / 53,401 B minified (+110 B minified over the recorded size): a disposal during a pending pass defers releasing lazy memos until the pass ends, so a memo the rebuilt child reads again is not released and re-run. Correctness; CI re-bases.
    // Every comparator call guarded, default comparators on a fast path (#4111, 2026-10-20, over next @ 6371b910): 18.29 KB -> 18.32 KB, recorded minified 53,401 -> 53,428 B (+27 B), measured in CI at 18,308 B brotli. `isSame` is the one guarded comparator call (a NotReady read is a change, any other throw goes to the node's boundary, A3), with `isEqual` on a fast path so the propagation benches keep next's speed. Size-Exception accepted by the maintainer (2026-10-19). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // Writable memo write clears its error without a torn read (#4110, 2026-10-20, over next @ 7014aca4, accepted by the maintainer): 18.32 KB (unchanged), recorded minified 53,428 -> 53,488 B, measured locally (linux) at 18,309 B brotli / 53,488 B minified (+60 B minified over the recorded size), which includes #4163's +9 B merged without re-recording: a write to an errored writable memo recovers it at commit and keeps the error shown until then, and clears an error a pass staged under the same hold. Correctness; matches CI's numbers.
    // Verdict-mount lane provenance for nested first passes (#4166, 2026-10-20, over next @ 5a4b2e85): 18.32 KB -> 18.36 KB, recorded minified 53,488 -> 53,454 B (-34 B), measured in CI at 18,342 B brotli. A module-local laneRoot carries the mount's lane through nested first passes, gated on the lane engine, so bundles without it shrink. Size-Exception accepted by the maintainer (2026-10-20). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // Throwing cleanups no longer abort teardown (#4213, 2026-10-21, over next @ a2a5b6f8): 18.36 KB -> 18.38 KB, recorded minified 53,454 -> 53,598 B (+144 B), measured in CI at 18,368 B brotli. Every onCleanup and effect cleanup runs when one throws; the first error is rethrown by a root's dispose() or at the end of the flush. Size-Exception accepted by the maintainer (2026-10-21). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // Off-screen fallback disposed in the pass that picks content (#4282 / #4268, 2026-10-26, over next @ fbd375d1): 18.38 KB -> 18.49 KB, recorded minified 53,598 -> 53,620 B (+22 B; +24 B over next), (floor-caps.json) measured in CI at 18,480 B brotli. A re-armed Loading disposes a fallback its committed output does not show in that pass, so the fallback's pending render effects stop holding the frame. Size-Exception accepted by the maintainer (2026-10-26). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // A frame node re-run outside its hold re-derives the readers of the staging it replaces (#4378, 2026-10-28, over next @ b68942ca): cap unchanged, recorded minified 53,620 B unchanged, measured locally (linux) at 18,631 B brotli / 53,373 B minified (+16 B minified over next). A held boundary output, and the boundary trees and outputs above it, re-run outside the hold published the committed fallback back unchanged, so their readers kept the hold's stale run of the content and the landing applied it: an empty hole. The re-derive sits in recompute's mainline-publish arm, the one place every frame node drops a staging. Correctness.
    // Batch re-record (2026-10-29, over next @ 3b7ea81c): 18.49 -> 18.80 KB, recorded minified 53,620 -> 53,726 B (+106 B), measured in CI at 18,790 B brotli. Growth is the 2026-10-29 bug-fix batch (#4401, #4397, #4383, #4393, #4406); the maintainer asked for one re-record on next after it (2026-10-29). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // Ratchet (2026-10-29, next @ 5d57e12, after the 2026-10-29 afternoon batch
    // (#4418, #4414)): 18.80 KB -> 18.72 KB, recorded minified 53,726 -> 53,566
    // B; CI-measured at 18,701 B (53,566 B minified). Lower only: cap at
    // measured + 10 B rounded up to 0.01 KB; recorded minified never raised.
    // Batch re-record (2026-10-30, next @ 32163a9, size job 123956613767): 18.72 KB -> 18.74 KB, recorded minified 53,566 -> 53,585 B, measured in CI at 18,726 B brotli. Growth is the 2026-10-30 merges (#4424, #4436, #4416, #4442); #4416's truncation sweep is the +19 B minified on the hydrating scenarios. Cap at measured + 10 B rounded up to 0.01 KB where over; recorded minified = measured.
    // #4428 fallback memo lazy (+7 B over next, which sits +15 over this record): cap unchanged at 18.74 KB; minified 53,585 -> 53,607 (+22), brotli 18,752 (Size-Exception)
    // Batch re-record (2026-10-31, over next @ 6bde511: #4511 after #4514): 18.74 KB -> 18.80 KB, recorded minified 53,607 -> 53,611 B (+4 B), measured at 18,783 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-10-31, over next @ 3a73a36: #4529, #4533, #4494, #4534, #4532): cap unchanged at 18.80 KB, recorded minified 53,611 -> 53,617 B (+6 B), measured locally (linux) at 18,755 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-02, over next @ a56b10b, size job 125156290178: #4596, #4601, #4602, #4603, #4608): 18.80 KB -> 18.84 KB, recorded minified 53,617 -> 53,487 B (-130 B), measured at 18,826 B brotli. A frozen floor, Size-Exception in this PR's body; #4608 (+33 B minified, accepted by the maintainer). Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-02, over next @ 97e1826, size job 125171473550: #4611): 18.84 KB -> 18.93 KB, recorded minified 53,487 -> 53,632 B (+145 B), measured at 18,911 B brotli. A frozen floor, Size-Exception in this PR's body; #4611 (accepted by the maintainer). #4611's growth was accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-02, over next @ f8080f3, size job 125582643125: #4620, #4621, #4604, #4630): cap unchanged at 18.93 KB, recorded minified 53,632 -> 53,671 B (+39 B), measured at 18,882 B brotli. A frozen floor, Size-Exception in this PR's body. #4620 and #4621 were accepted by the maintainer; #4604 and #4630 are size-neutral on the gated rows. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-03, over next @ 885b99b, size job 125684994005: #4633, #4634, #4637): 18.93 KB -> 18.94 KB, recorded minified 53,671 -> 53,832 B (+161 B), measured at 18,930 B brotli. A frozen floor, Size-Exception in this PR's body. #4633, #4634 and #4637 were accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-03, over next @ 6e569c7, size job 125766182293: #4639, #4641): 18.94 KB -> 18.97 KB, recorded minified 53,832 -> 53,906 B (+74 B), measured at 18,956 B brotli. A frozen floor, Size-Exception in this PR's body. #4639 and #4641 were accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-03, over next @ ccfc7ea, size job 125848841075: #4653, #4655, #4657, #4659): 18.97 KB -> 19.05 KB, recorded minified 53,906 -> 54,092 B (+186 B), measured at 19,037 B brotli. A frozen floor, Size-Exception in this PR's body. The growth of #4653, #4655 and #4659 was accepted by the maintainer; #4657 and #4654 are size-neutral on the gated rows. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-10, over next @ b3731b0, size job 129684675089: #4734, #4735): 19.05 KB -> 19.11 KB, recorded minified 54,092 -> 54,141 B (+49 B), measured at 19,098 B brotli. A frozen floor, Size-Exception in this PR's body. #4734 (+29 B minified wherever mapArray is bundled) and #4735 (+46 B minified wherever the web runtime is bundled) were accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // 2026-11-16 (#4908 perf follow-up: the T1 commit drop moved to a cold helper so the commit loop keeps commitPendingNode inlined, CodSpeed update1to1; measured locally, matching CI): 19.11 KB -> 19.13 KB, recorded minified unchanged at 54,141 B, measured at 19,112 B brotli. Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // 2026-11-18 (#5011, #5017 from #5013: a delegated container's capture listener clears the event-owner mark so a re-dispatched Event runs its handlers again; +89 B minified on every bundle with delegation; CI Size run 44281451857, over main @ e57fc3f): frozen floor 19.13 KB -> 19.14 KB, recorded minified 54,141 B unchanged, measured at 19,126 B brotli. Frozen floor in floor-caps.json, Size-Exception in the PR body. Growth accepted by the maintainer (2026-11-18: "We shouldn't block a good pr on size").
    // Nested Errored release (#5269, 2026-12-02, over main @ a88836f, measured locally with the CI gate): 19.14 KB -> 19.22 KB, recorded minified 54,141 -> 54,093 B (+57 B minified over base, the parent walk in `keeps()`), measured at 19,203 B brotli. A frozen floor, Size-Exception in this PR. Accepted by the maintainer (2026-12-02, "Fine raise cap"; three trims measured, none smaller). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // Hydration completion and resume fixes (#5320 from #5310/#5312, 2026-12-04, over main @ 5a729a9 after #5319, CI Size run 47317857105): 19.22 KB -> 19.25 KB, recorded minified 54,093 -> 54,269 B, measured at 19,233 B brotli. A pending sibling <Loading> boundary keeps its server elements when another resumes first (+146 B minified), and a root waiting on its module preload holds hydration open (GH5, +83 B). Accepted by the maintainer 2026-12-04. A frozen floor, Size-Exception in this PR's body. Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // Re-record after the 2026-12-10 merge batch (2026-12-12, main @ 9c6d07c, CI Size run 48944319545; the maintainer agreed to one re-record): frozen floor (floor-caps.json) 19.25 -> 19.30 KB, recorded minified 54,269 -> 54,228 B, measured 19,287 B brotli: the batch's layout shifts moved brotli up 37 B while minified fell 41 B. Size-Exception in the PR.
    // #5448 (2026-12-17: the ssrSource "client" hydration gate signal is created unowned so it takes no deferred-hydration signal identity; +12 B minified; CI size head job 154661160484 on 87aeb74, over main @ 447c46b): frozen floor 19.30 -> 19.32 KB, recorded minified 54,228 -> 54,313 B (main had already crept 73 B past it), measured 19,302 B brotli. Size-Exception in the PR body. Accepted by the maintainer (2026-12-17, "Merge when green").
    // 2026-12-18 (#5461 for #5459: dispose() parks an owner its parent's running pass removes, until that pass commits; offset in the floor by creatorPass() and dropping GlobalQueue._dispose, so hello world stays under 10,000 B; CI size check job 155041181250 on 6d0d9ee, over main @ 3750297; the maintainer chose always-in-dispose with offsets, 2026-12-18): frozen floor (floor-caps.json) 19.32 KB -> 19.37 KB, recorded minified 54,313 -> 54,462 B, measured 19,357 B brotli. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // 2026-12-19 (#5162: a first load under an open action waits for the commit while a render effect outside its boundary still shows the frame before the write (F-1, F-4); boundaries.ts shownOutside, carries #5227; Loading bundles only; growth accepted by the maintainer 2026-12-19, PR #5477): cap 19.37 -> 19.53 KB, recorded minified 54,462 -> 54,811 B, measured 19,513 B brotli.
    // 2026-12-25 (batch for #5547, #5118, #5608, #5610, #5614 and two linked guesses in one action (#5657-#5660, #5615, #5611): most of it is the re-ask check that refresh() loads (#5659) and the hydration snapshot read (#5615); measured locally on all six merged together over main @ f3aaac803, +43 B brotli, +64 B minified; growth accepted by the maintainer 2026-12-25): cap 19.53 -> 19.58 KB, recorded minified 54,811 -> 54,899 B, measured 19,568 B brotli.
    limit: floorCaps["app: hydrating (no stores) with Show/For/Loading/Errored/lazy"],
    capMinified: floorMinified["app: hydrating (no stores) with Show/For/Loading/Errored/lazy"],
    alias
  },
  {
    name: "app: hydrating + every store primitive family",
    // The companion WITH-stores scenario: pays for the engine + hydration
    // adapters by importing the primitives, keeping today's hydration
    // behavior with zero action required. 22.62 KB measured at the seam
    // landing (byte parity with the pre-seam 22.68); ~2% headroom.
    //
    // loadingValue (commit #0): 23.05 -> 23.3 KB, measured at 22.83 — the
    // same ~210 B as the no-store scenario (core window + hydration guards)
    // plus the store-replay seed parking in hydrateStoreFromAsyncIterable.
    //
    // 2.0.0-rc: 23.3 -> 23.65 KB, measured at 23.19 — the same batch as the
    // no-store scenario (flatten + #3006 + #3009 + lazy export), restoring
    // the ~2% headroom convention.
    //
    // Store rewrite: ratcheted 23.65 -> 23.3 KB, measured at 22.84 (this
    // scenario imports every store family, so it keeps the optimistic
    // channel and pays the injection seam; the −470 B is the legacy
    // deletion net of the rewrite). ~2% headroom.
    //
    // Stage-3 batch (pre-release ratchet): 23.3 -> 24.65 KB, measured at
    // 24.19 — the signals-core bytes plus the store-side #3044/written-keys
    // work (see the createStore note; this scenario retains all of it).
    //
    // Projection transition isolation (#3074/#3075): 24.65 -> 24.75 KB,
    // measured at 24.65 exactly — the held-view mask + latest() pull (see
    // the createStore note; this scenario retains all of it).
    //
    // Shared effect status notifier (ba6c0b6f): 24.75 -> 24.9 KB, measured
    // at 24.80. The statusNotifierOf seam is always-retained core; it buys
    // -127 B/node heap and -15% effect creation (the per-effect NodeExtension
    // allocation it removes). The other floors absorbed it within headroom.
    //
    // Stage-2 patch channel: 24.9 -> 25.9 KB (measured 25.23 pre-#3074,
    // pre-notifier) — the createStore write-path seams (~490 B, see that
    // note) plus this scenario's optimistic/projection family emission seams
    // and the web runtime's ~100 B insert hook. The driver + emitters
    // themselves are pay-for-use and absent here (no compiled patch output
    // imports them).
    //
    // Fold scheduling (#3089, merged from next): 25.9 -> 26 KB — the same
    // bytes as the createStore note (this scenario retains all of it).
    //
    // rc.5 signals drift (2026-08-30): 26 -> 26.1 KB, measured at 26.07.
    // The #3108 truth-author fix (88fa9d64, optimistic module) plus the
    // refresh() quiescence promise (51ffcb9a, settle walk) — this scenario
    // retains every store family, so it pays both. Drift, not a regression.
    //
    // Transaction-lifecycle fixes (2026-08-31): 26.1 -> 26.15 KB, measured at
    // 26.12. #3141 (initTransition guarantees a flush) and #3140 (commit
    // clears _transition stamps; initTransition refuses a done transaction)
    // — ~25 B of scheduler prod code for an ambient-capture fix and a
    // prod-hang fix. The other nine budgets absorbed it within headroom.
    //
    // #3123/#3164 fold ruling (2026-08-31): 26.15 -> 26.71 KB, measured at
    // 26.70. The optimistic-store reckoning, re-ruled from replay to FOLD
    // after GabbeV's union-tear report (#3164): the interim #3123 replay
    // machinery (retained-setter replay, echo dedupe, settle re-derivation,
    // ~26.535 measured) was backed out and replaced by landing folds —
    // truth landings stage into the retaining transaction
    // (runAsTransitionBatch), held-truth masks keep ordinary readers on
    // committed until the atomic reveal (heldTruthNodes ledger +
    // transitionHoldsOptimism, dispatched through _heldTruthMasked /
    // optHooks.retainsOptimism), until()/latest() tunnel through, and the
    // revert path resyncs overlaid keysets for mapArray. This scenario
    // retains every store family, so it pays the whole module. Ruled
    // correctness-over-size in the #3164 thread; conscious bump.
    //
    // Typed responsive preloads (2026-09-01): byte-neutral, measured at
    // 26.701 across the whole branch — the identity canonicalization shares
    // one helper with the code it replaced, and this bundle does not retain
    // the source-set adoption branch.
    path: "hydrating-store-app.js",
    //
    // Patch-channel removal (2026-09-02): 26.99 -> 26.15 KB, measured at
    // 26.09. The channel is deleted from next — regions own value delivery,
    // the unified-For design owns structure — reclaiming the full store-family emission surface (value + row tiers).
    //
    // Store create-floor diet (2026-09-04): 26.15 -> 26.25 KB, measured at
    // 26.248 — the slotSignal + first-read-dedupe bytes (see the
    // createStore note; this scenario retains all of it).
    //
    // Store correctness batch (2026-09-04): 26.25 -> 26.27 KB, measured at
    // 26.264 on Linux CI (26.26 macOS) — the same fixes as the createStore
    // note; this scenario retains all of them plus the optimistic module's
    // first-flight carve-out (#3264).
    //
    // Fold privatization merge (#3271): 26.27 -> 26.37 KB, measured at
    // 26.36 macOS — the drainFolds merge arm (see the createStore note);
    // this scenario retains all of it.
    //
    // rc.6 P1 store sweep (#3282/#3283/#3284): 26.37 -> 26.43 KB, measured
    // at 26.42 macOS / 26424 B Linux CI (the usual +4-7 B Linux delta) —
    // see the createStore note; this scenario retains all of it.
    //
    // Adoption diffs against the pending view (#3296, 2026-09-06): 26.43 ->
    // 26.45 KB, measured at 26423 macOS (+~30 B brotli drift on this
    // scenario's layout; the createStore scenario carrying the same change
    // came in UNDER its pre-fix size — see its note). The usual +4-7 B
    // Linux delta leaves ~20 B headroom.
    // Contested-effect re-derivation (#3322, 2026-09-09): 26.45 -> 26.52 KB,
    // measured at 26.453. Core scheduler cost; see the core-floor note.
    // Effect ownership on finalize re-entry (#3319, 2026-09-09): 26.52 KB -> 26.60 KB,
    // measured at 26.558. Core scheduler cost; see the core-floor note.
    // deep()/identity over chained views (#3323, 2026-09-09): 26.60 KB -> 26.70 KB,
    // measured at 26.648. Store cost; see the createStore note.
    // mapArray SMALL-MOVE fast path (#3227, rebased 2026-09-10): 26.70 KB ->
    // 27.34 KB, measured at 27.29 on the rebased tree (+600 B over 26.69).
    // See the hydrating (no stores) note; same cost, every <For> scenario.
    // Firewall child chain doubly linked (#3351, 2026-09-10): 27.34 -> 27.48 KB,
    // measured at 27.430 (was 27.273; +80 B of it is the createStore arm, the
    // rest brotli layout across the store family bundle). See the createStore note.
    // Narrow-store write floor (#3360, 2026-09-10): 27.48 -> 27.57 KB,
    // measured at 27.518 (was 27.391). The createStore arm; see that note.
    // Ownership stamp (#3360 part two, 2026-09-10): 27.57 -> 27.66 KB,
    // measured at 27.608 (was 27.518). The createStore arm; see that note.
    //
    // Lane authority (#3335, #3334, #3330, #3331, A15 re-rule; ported from
    // #3347 onto `next` @ 4935c7dd, 2026-09-11): 27.61 -> 28.21 KB, measured
    // at 28208 B against `next`'s 27608 (+600 B). The core seams (see the
    // core floor note)
    // plus the store twins: held adoption under a live transaction on
    // optimistic families (`heldMaskView`, `stageHeldAdoptions`),
    // `notifyOptimisticWrites` judging against the view readers see, and
    // the authoritative landing on an override-covered node dispatching to
    // the engine.
    //
    // Conditional pending recovery (#3371, 2026-09-11): a memo that drops
    // a pending source and recovers to an unchanged value retires that
    // source from the dependents it orphaned (settlePendingSource takes a
    // `source`; retryReaches is core-retained as the alternate-path
    // guard). +191 B minified in the in-package floor (22,457 -> 22,648);
    // measured here at 28268 B against the 28.24 KB cap.
    // Second write while an async chain is in flight (#3373–#3376,
    // 2026-09-12): 28.30 -> 28.35 KB, measured at 28300 B against `next`'s
    // 28268 (+32 — the core seams and the collecting boundary).
    // Boundary reset ends the hold (#3375 ruling, 2026-09-12): 28.35 -> 28.40 KB,
    // measured at 28380 B against 28300 (+80); see the core floor note.
    // Mainline effect ownership across the forced in-transaction re-run
    // (#3412, 2026-09-13): 28.40 -> 28.45 KB, measured at 28408 B on the
    // merge with `next` — the save/restore of `_valueTransition` in
    // recompute, on top of #3413's companion-gate change.
    // Held children (#3404, 2026-09-13): cap held at 28.45 KB; see the
    // createStore note.
    // #3426/#3427/#3407 (2026-09-14): 28.45 -> 28.65 KB, measured at 28602 B
    // against `next`'s 28430 (+172 — the core seams plus `endOptimism` in
    // the optimistic module); see the core floor note.
    // Held-input rules (#3408, #3410; 2026-09-14, on top of #3434): 28.65 ->
    // 28.70 KB, measured at 28680 B against `next`'s 28602 (+78) — `enterStagedRead` on read()'s value
    // selections and the deferred dependency trim; see the core floor note.
    // Born held (A29 creation-time form, #3451; 2026-09-15): 28.70 -> 28.85 KB,
    // measured at 28746 B against `next`'s 28580 (+166); the signals-core
    // bytes from the core floor note, nothing app-side.
    // Loading `on` reset collects forwarded readers (#3459, 2026-09-15), on
    // top of #3464/#3465/#3466: 28.85 -> 28.90 KB, measured at 28861 B against
    // `next`'s 28815 (+46 — the reset walk in boundaries.ts, retained wherever
    // Loading is; the PR alone measured 28848 against the pre-#3464 `next`,
    // 2 B under, and the three fixes that landed meanwhile used the room).
    // Seams behind `solid-js/internal` (#3470, 2026-09-15): 28.90 -> 28.95 KB,
    // measured at 28901 B against `next`'s 28861 (+40). Mangler noise, not
    // cost: the minified bundle is byte-identical (89072 B both sides) and
    // differs only in which short names the minifier hands out — the extra
    // module boundary shifts its allocation. The same swap compresses the
    // other app scenarios BETTER (simple-app -33, hydrating -45, CSR -21);
    // this one drew the short straw, 1 B over a cap #3459 had just
    // consumed the room under.
    // A28 — writes visible at flush, read-side (2026-09-15): measured at 29,280 B
    // against `next` (+330 B); the signals core delta, see the core floor note.
    // Hold-consistency batch 2 (#3479, 2026-09-15): measured at 29,501 B; the signals
    // core delta, see the core floor note.
    // Lanes stage (#3479 review, 2026-09-15): measured at 29,657 B (+156 B); the
    // signals optimistic-engine delta, see the isPending/latest note.
    // Client error hook (2026-09-16): 29.75 -> 29.90 KB, measured at 29,854 B rebased
    // over #3479–#3488. This scenario renders <Errored>, so it carries the hook
    // module (core/error-hooks.ts: the ambient registration, once-per-error,
    // the owner-label walk), retained by `createErrorBoundary`'s report —
    // ~+250 B; pay-for-use, the price of a boundary that can tell a monitor
    // what it caught. Scenarios without a boundary did not move (`render`'s
    // write of `onError` onto the root owner is the only prod-floor cost).
    // Reporter-liveness fix rebased over `_parent` mangling (#3495 + #3496,
    // 2026-09-16): measured at 29,903 B; combined brotli layout drift.
    // A projection's leaf companions die with it; latest() of a dead leaf creates
    // none (spec O5, 2026-09-16): 29,953 B (+43 over the cap); +104 B minified in
    // owner.ts (core floor), the shadow retirement lives in verdict.ts.
    // Hydration claim-path trim (#3513, 2026-09-17): measured at 30,041 B against
    // current `next`'s 29,985 (+56). Same one-pass claim/frame-query trade as the
    // no-store hydration scenario; the store engine itself is unchanged.
    // Hydration writes land as client renders (#3504, 2026-09-17): 30.05 -> 30.15 KB,
    // measured at 30,107 B rebased over #3513 (+66 B); the solid-js createRoot /
    // resume-window claim gate, see the hydrating (no stores) note. 0 B in the
    // signals floor.
    // Error hook thrower/boundary paths (2026-09-17): 30.15 -> 30.25 KB,
    // measured at 30,203 B rebased over #3515, against `next`'s 30,130 (+73 B).
    // Move 3b, one implementation per rule (#3523, 2026-09-17), rebased over
    // #3518/#3522: readerSeesCommitted / visibleOverride (step 1, merged as
    // #3515), the store's node reads through it (step 2), recordStaleReplay
    // (step 3), A29 at the store's untracked paths (step 4), S7, one ownership
    // relation ownsHold (6b) and serve() — Rule 1's one slow selection (6c).
    // Core minified: +31 (replay helper) +1 (enterStagedRead null node) +44
    // (ownsHold, not inlined) +88 (serve wrapper/parameter/guard) = +164 B. +55 B store (S7, an optimistic override survives its key becoming
    // unobserved), +123 / +130 B store (S4 / S5 fixes at the backing and the
    // untracked node paths).
    // Five store/signal divergences fixed (posture-store-parity S4, S5, S7, S8;
    // S6 ruled and deferred); every paired matrix state row-identical.
    // Measured at 30,296 B (+46 over the rebased cap).
    // A write is a proposal (A34, #3494 / #3519 review, 2026-09-17): 30,303 B against
    // `next`'s 30,219 (+84 B). Core-retained: `batchJoins` (a held node's
    // mainline write records the join and schedules; drained inside flush's
    // try, the fast sync path defers to it), the adoption loop's no-proposal
    // drop (signals and writable memos, through commitPendingNode), a
    // kept-tail pending mark re-deriving its subscriber (A30), and
    // reporterBlocksSource following `_pendingSources` one hop.
    // Shallow store leaves stay raw (#3498, 2026-09-18): 30,469 B against
    // `next`'s 30,303 (+166 B): the replay shadow's `shallow` branch above
    // plus, in the projection engine, `wrapDraft`'s shallow short-circuit (no
    // draft proxy over a raw leaf) and `cloneState` — the loading shadow and
    // its commit copy take the root alone for a shallow store. The deep path
    // is byte-identical in behavior; the bytes are the shallow branch.
    // Hybrid handoff waits for the server answer (#3498, 2026-09-18): 30.5 ->
    // 30.6 KB, measured at 30,545 B against `next`'s 30.41 KB (+~135 B, of
    // which +18 B is rule 4); the same hydrateStoreLikeFn hybrid-branch change
    // as the hydrating (no stores) note. 0 B in the signals floor.
    // Born held exempts boundaries; `on` is a key (#3540, 2026-09-18): 30,695 B
    // against `next`'s 30,545 (+150 B). Core: the same +46 B as the core
    // floor note; boundaries: the same key computed / output-pass reset /
    // born-held source retention as the CSR note. 0 B in the store engine.
    // `on` is a dependency list; re-arm at the finalize (#3540, 2026-09-21):
    // 30,765 B, +15 B over the cap. Core: `pendingRearms` / `queueRearm` /
    // the finalize drain replace `keyComputed`'s value compare and
    // `_prevOn` (a near wash in boundaries.ts); solid: `<Errored on>` threaded
    // through the hydration wrapper to createErrorBoundary's options.
    // rc.10: on follows the frame (#3540): 30,844 B against `next`'s 30,739
    // (+105 B) — the same core + boundaries + solid deltas as the entry
    // above; brotli's context over the larger bundle lands 20 B differently
    // from the entry above's -3 B. 0 B in the store engine.
    // Lazy memo relink + dead-owner freeze (#3555, 2026-09-22): 30.90 ->
    // 30.95 KB, measured at 30,901 B against `next`'s 30,874 (+27 B):
    // linkChild on reawaken, the freeze branch in prepareComputed, and
    // disposeChildren's post-disposal sibling read (+63 B minified in the
    // signals core, see the core floor note); the rest is mangler/brotli
    // layout. 0 B in the store engine, solid, or web.
    // Draft valid until superseded or disposed (#3585, proj R37,
    // 2026-09-22): 30.95 -> 31.1 KB, measured at 31,058 B against `next`'s
    // 30,901 (+157 B). Real bytes are +60 minified: `schedule()` records
    // the microtask it withholds under projectionWriteActive and
    // `scheduleWithheld` re-arms it (+83 B in the scheduler — the one place
    // the guard lives); the store's per-run token, `isDisposed(owner)` in
    // the draft gate and the after-write arming closure are paid for by
    // folding the three mutating draft traps onto one bracket and dropping
    // the run-returned gate on the arming (-23 B in projection.js). The
    // other ~100 B is mangler/brotli layout: the same bytes measured 30,953
    // with the gate still in place (+52) and 31,058 without it — a 13 B
    // minified removal moved brotli +105. + createStore, which retains the
    // same store engine, moved +13 B.
    // Quiet hybrid handoff (#3574, 2026-09-22): 30,985 B against `next`'s
    // 31,058 (-73 B: the same added source as the no-stores entry's +44 B,
    // landing negative under brotli's layout over this larger bundle), cap
    // unchanged at 31.1 KB. Solid
    // only, in the shared store hydration adapter: `wrapFirstYield` lands a
    // synchronous step 0 (the adopted answer) ahead of the source's duplicate
    // first yield, and `quietAnswer` gives the promise-shaped handoff the same
    // three-step shape, so the store never reads pending through the handoff
    // (rule 5). 0 B in the signals core, the store engine, or web.
    // Memo/signal hybrid handoff waits for the landing (memo-shaped #3574,
    // 2026-09-22): 31.1 -> 31.15 KB, measured at 31,134 B against `next`'s
    // 30,985 (+149 B; the same +62 B of source as the no-stores entry — the
    // prior entry's brotli layout swing over this bundle reversing, so the
    // two handoff PRs net +76 B here against +106 B no-stores). Solid only,
    // in hydrateSignalLike (see the no-stores note).
    // Style-gated fragment resume (#3600, 2026-09-23): 31.15 -> 31.2 KB,
    // measured at 31,155 B against `next`'s 31,145 (+10 B; the same solid
    // ledger source as the no-stores entry's +36 B, laid out differently by
    // brotli over this larger bundle). `next`'s 31,145 already carries
    // #3606's +11 B over #3605's 31,134, unbumped (see the no-stores note).
    // 0 B in the signals core, the store engine, or web.
    // Null owner takes the transparent path; hybrid latches for non-stream
    // shapes (#3609, 2026-09-23): 31.30 -> 31.35 KB, measured at 31,328 B
    // against `next`'s 31,284 (+44 B, 28 B over the old cap) rebased over
    // #3615; the same source measured 31,220 against the pre-#3615 `next`'s
    // 31,155 (+65 B — the commit split below is from that run). Solid only,
    // in hydration.ts. Commit 1 (+50 B, 31,205): `noHydrationId()` — the
    // `!owner || owner.id == null` guard mirroring the server's serialize
    // predicate — at the top of every hydration facade body (signal-like,
    // store-like, effect, error boundary, loading boundary), plus
    // hydrateSignalLike honoring `transparent`. Commit 2 (+15 B): the
    // store adapter's hybrid branch gains memo's detect-then-arm shape
    // (`takeover` from the adoption trace; non-iterable runs route through
    // readSerializedOrCompute) while both wrappers drop the creation-time
    // gate flip for non-iterable shapes — the snapshot scope held that
    // write past `done` and replayed it as a live re-run, the very refetch
    // the ruling forbids. The no-stores companion carries the same source at
    // +32 B (-12 B before the rebase — brotli layout over the smaller
    // bundle). 0 B in the signals core, the store engine, or web.
    // Revert of #3615 (#3618, 2026-09-23): the hydrate() gate's +129 B is
    // gone, and #3616's bump is re-expressed over the pre-#3615 baseline:
    // 31.2 -> 31.25 KB, measured at 31,220 B (#3616's own +65 B over the
    // pre-#3615 31,155, as its note above recorded). The no-stores entry
    // returns to its pre-#3615 20.95 KB cap, measured at 20,907 B.
    // A node disposed during its own pass stays disposed (#3621, 2026-09-23):
    // 31.25 -> 31.30 KB, measured at 31,230 B against `next`'s 31,183 (+47 B,
    // 20 B under the cap — ratcheted for Linux headroom). The signals core's
    // +72 B minified void-pass arm (see the core floor note); the no-stores
    // companion moved +5 B (20,981 -> 20,986) on the same build, so the rest
    // here is brotli layout over the larger bundle. 0 B in the store engine,
    // solid, or web.
    // A held derivation is not a proposal (#3612, 2026-09-23): 31.30 -> 31.40
    // KB, measured at 31,350 B against `next`'s 31,230 (+120 B). The signals
    // core's `setMemo` arm (+150 B minified, see the core floor note) and
    // the store engine's `derivedStoreWrite` wrap on the derived setter (see
    // the + createStore note). 0 B in solid or web.
    // Stage 8 Phase A live transport (#3653, 2026-09-25): 31.40 -> 31.55
    // KB, measured at 31,532 B against `next`'s 31,382 (+150 B; 132 B over
    // the cap). The same +710 B minified as the no-stores entry — solid.js
    // +590 (14,435 -> 15,025, the per-scope live takeover) and the signals
    // core +120 (`captureWriteSnapshot`) — compressing to 91 B less here
    // over the larger bundle. Store engine, web: byte-identical.
    // Stage 8 Part B live server components (#3660, 2026-09-25): 31.55 ->
    // 31.65 KB, measured at 31,608 B against `next`'s 31,532 (+76 B; 58 B
    // over the cap). +164 B minified, all of it solid.js (15,025 -> 15,189):
    // the hydration compute wrapper's adoption of a live call's document
    // answer (`LIVE_LOCAL` on the iterable `live()` returns — adopted as the
    // node's value, taken over at scope release). Signals core, store
    // engine, web: byte-identical. The no-stores entry above carries the
    // same +164 B minified and compressed 3 B SMALLER (21,308 -> 21,305) —
    // brotli layout; not ratcheted.
    // A lane frame is the run's (#3662, 2026-09-26): 31.65 -> 31.70 KB,
    // measured at 31,651 B against `next`'s 31,599 (+52 B). Core-retained ripple of the
    // lane-frame sites — see the core floor note.
    // Optimistic draft visibility (#3665, 2026-09-26): 31.70 -> 31.80 KB,
    // measured at 31,786 B; `next` was already at 31,743 (43 B over the
    // cap — #3668 (+39 B) and #3669 (+52 B) were each measured against a
    // `next` without the other). +43 B here: the store's descriptor draft
    // arm and snapshotWalk's draft twin, brotli layout over the larger bundle
    // (the +createStore entry compresses the same change 13 B SMALLER).
    // Chained optimistic link nodes (#3672, 2026-09-26): 31.80 -> 31.87 KB,
    // measured at 31,862 B against `next`'s 31,786 (+76 B): the write-side
    // `emit` (-12 B) and the revert-side `_resolveOptimistic` chain that
    // refreshes armed chained nodes to the base's live value (+88 B) — both
    // in the tree-shakeable optimistic module; core floor 0 B.
    // Optimistic untracked reads honour #3331 supersession (F3/F5, 2026-09-26):
    // 31.87 -> 32.00 KB, measured at 31,988 B against `next`'s 31,862 (+126 B).
    // Same change as the `+ createStore` note (+66 B there); optimisticView's
    // reader-aware pick lands in the optimistic module this scenario pulls in.
    // Core floor 0 B.
    // Index-mode mapArray publishes the optimistic frame (F1, #3682,
    // 2026-09-27): 32.00 -> 32.02 KB, measured at 32,010 B against `next`
    // (d0ad11cb5)'s 31,960 (+50 B; +199 B minified, all signals):
    // `landOnOverride`'s slot arm (see the isPending/latest note) and
    // `mapArray`'s per-PASS pick — one `_laneSlots` mark per map,
    // `_landOnOverride` while a lane is live, `setSignal` otherwise. Core
    // floor 0 B.
    // Bundler switch, esbuild -> Rolldown 1.2.11 (2026-09-26): 31786 -> 30354 B
    // (next @ cad2ce724; the esbuild figure is from artifacts predating #3674,
    // whose store-family cost upstream's 31.87 cap already carried — Linux CI
    // and macOS agree on the Rolldown number to the byte); cap re-based to
    // 30.36 KB, measured rounded up to the next 0.01 kB. Deltas across this
    // line are not comparable.
    // Rebased onto `next` @ ee49b3eee (2026-09-28): 30354 -> 30480 B (+126 B) — the
    // three signals fixes that landed since the switch was measured (#3678 F3/F5,
    // #3684 F6, #3682 F1; the esbuild notes above record them), now Rolldown-measured;
    // cap 30.48 KB, measured rounded up to the next 0.01 kB.
    // Wide overlay folds that change the key set rebuild the backing (#3689,
    // 2026-09-28): 30.48 -> 30.63 KB, measured at 30,630 B against `next` @
    // 61a33af5a's 30,480 (+150 B). Same change as the `+ createStore` note
    // (+123 B there); brotli layout over the larger bundle. Core floor 0 B.
    // lazy() via createComponent (#3675, 2026-09-28): cap unchanged at 30.63 KB,
    // measured at 30,584 B against `next` @ fe1eb684f's 30,630 (-46 B; +38 B
    // minified). Same `lazy()` change as the no-stores hydrating note; brotli
    // layout over the larger bundle turns the +38 B minified into a saving here.
    // Store key-precision at the held-fold gate (#3688, 2026-09-28): cap
    // unchanged at 30.63 KB, measured at 30,622 B against `next` @
    // b10c8249d's 30,584 (+38 B; +119 B minified). Same change as the
    // `+ createStore` note (+1 B there); brotli layout over the larger bundle.
    // Memo lane passes park a lane frame (#3698, 2026-09-28): cap unchanged at
    // 30.63 KB, measured at 30,599 B against `next` @ f1b07761f's 30,622 (-23 B;
    // -3 B minified). Same parking-gate change as the no-stores hydrating
    // note; brotli layout over the larger bundle turns it into a saving here.
    // Size-Exception (#3706, 2026-09-29): 30.63 -> 30.74 KB, measured at
    // 30,738 B against `next` @ 7f9bd7a6d's 30,608 (+130 B; +580 B minified).
    // Same adoption-hold change as the `+ createStore` note (+140 B there).
    // Accepted by the maintainer.
    // Size-Exception (hydration latch fix, 2026-09-29): 30.74 -> 30.79 KB,
    // measured at 30,783 B against `next` @ bf87f27de's 30,738 (+45 B; +105 B
    // minified). Shell nodes outside every pending streamed boundary compute
    // on a client write after the root pass instead of waiting for the whole
    // page to hydrate: a pending mark on streamed boundary owners and the
    // latch's rerun check. Every hydrating app carries it. Accepted by the
    // maintainer.
    // Size-Exception (#3733, 2026-10-01): 30.79 -> 30.82 KB, measured at
    // 30,817 B against `next` @ 309b08730's 30,789 (+28 B; +52 B minified).
    // Same frame-scoped mask as the core floor note. Accepted by the
    // maintainer.
    // Rule B (#3733, 2026-10-01): cap unchanged at 30.82 KB, measured at
    // 30,818 B against `next` @ 3ed381009's 30,817 (+1 B; -82 B minified). The
    // same mask removal as the core floor note; brotli layout over the larger
    // bundle keeps it 28 B over the pre-#3740 30.79 KB, so that raise stays.
    // Lowered (#3774, 2026-10-04): 30.82 -> 28.78 KB, measured at 28.77 KB by CI
    // at 22c3d3e14 — the hold model (L2): the signals core rebuilt from its
    // rulings. Lowering is the ratchet; raise only with a Size-Exception.
    // Size-Exception (settle fast path, 2026-10-04): 28.78 -> 28.80 KB,
    // measured at 28,785 B against `next` @ 924d909d9's 28,757 (+28 B; 5 B
    // over the cap; +5 B minified, all of it the signals core). The same
    // seam change as the simple-app floor note; brotli layout over this
    // bundle (before #3791 the same +5 B measured +2 B here). Accepted by
    // the maintainer (2026-10-04). The cap is frozen again at 28.80 KB
    // (measured + 10 B).
    // Size-Exception (fuzz Batch A, #3801, 2026-10-05): 28.80 -> 28.84 KB,
    // measured at 28,829 B by CI against `next` @ b0bad0267's 28,736
    // (+93 B; 29 B over the cap; +56 B minified) — fuzz Batch A
    // F3/F4/F9/F10-11/F13 (+56 B minified batch on the core floor: landing
    // re-judge +11, blockedBy errored tail +16, verdict settle +16, born-held
    // lane re-stage +13, verdict pull +1). Cap set at measured + 10 B rounded
    // up to 0.01 KB. Accepted by the maintainer (2026-10-05). The cap is
    // frozen again at 28.84 KB.
    // Size-Exception (fuzz Batch C, #3806, 2026-10-05): 28.84 -> 28.87 KB,
    // measured at 28,857 B by CI against `next` @ b07fed550's 28,829
    // (+28 B; 17 B over the cap; +13 B minified) — the lane-membership
    // ruling: F8's stale-reader arm in laneRead (+9) and adopted staging's
    // render-effect mark in laneDirty (+4). Cap set at measured + 10 B
    // rounded up to 0.01 KB. Accepted by the maintainer (2026-10-05). The
    // cap is frozen again at 28.87 KB.
    // Ratchet (2026-10-06, seed, next @ fff1615ee, Size run 37443080193): cap
    // unchanged at 28.87 KB, recorded minified 91,625 B (first record);
    // CI-measured at 28,888 B (91,625 B minified). Lower only: cap at measured
    // + 10 B rounded up to 0.01 KB; recorded minified never raised.
    // Size-Exception (frames A0 correctness pass, 2026-10-06): 28.87 -> 28.93 KB,
    // measured at 28,924 B against `next` @ 49a8dca84's 28,888 (+36 B; 54 B
    // over the cap; +59 B minified, 91,625 -> 91,684) — the C3 hold
    // (frames-rulings 3.1): `sharedConfig.holdBoundary` in solid-js (the
    // hydrating floor's note). Cap set at the 0.01 KB step at or below
    // measured + 10 B; recorded minified 91,684 B. Accepted by the maintainer
    // (2026-10-06, "pay the cost for correctness"). The cap is frozen again
    // at 28.93 KB.
    // Size-Exception (L2 fuzz regressions under existing rules, #3853,
    // 2026-10-07): 28.93 -> 28.97 KB, measured at 28,951 B by CI (Size run
    // 37596666473) against `next` @ 721eb0676's 28,886 (+65 B; 21 B over the
    // cap; +96 B minified, 91,702 -> 91,798; recorded 91,684 -> 91,798) —
    // the same signals fixes as the + isPending/latest note (this app
    // retains isPending/latest). Cap set at measured + 10 B rounded up to
    // 0.01 KB. Accepted by the maintainer 2026-10-07.
    // Size-Exception (optimistic writes over a writable derived store, #3855,
    // 2026-10-07): 28.97 -> 29.02 KB, measured at 29,003 B by CI (Size run
    // 37602728903) against `next` @ fd9f381cc's 28,951 (+52 B; 33 B over the
    // cap; +84 B minified, 91,798 -> 91,882) — `store/optimistic.ts`: the
    // optimistic writer's baseline and draft are built from each chained
    // link's committed frame (composing that link's guesses), not from the
    // backing proxy, which exposes a derived store's held staging. Store
    // engine only; every other scenario byte-identical. Cap set at measured
    // + 10 B rounded up to 0.01 KB. Accepted by the maintainer 2026-10-07.
    // Size-Exception (frames A0 correctness pass, part 2, #3849, 2026-10-07):
    // 29.02 -> 29.09 KB, measured at 29,079 B by CI (Size run 37666601776)
    // against `next` @ 3c7631a0e's 29,020 (+59 B; 59 B over the cap; +174 B
    // minified, 91,940 -> 92,114; recorded 91,882 -> 92,114) —
    // `sharedConfig.hydrateWindow` (A2b, frames-rulings 3.2) and `_$HY.fa`
    // (A5′, rulings 3.3) in solid-js (the hydrating floor's note). Cap set at
    // measured + 10 B rounded up to 0.01 KB. Accepted by the maintainer
    // (2026-10-06).
    // Size-Exception (a new async memo created over a hold lands its first
    // answer into it, #3800, 2026-10-07): 29.09 KB -> 29.19 KB, measured at
    // 29,179 B by CI (Size run 37684843282) against `next` @ dafad1db3's 29,079
    // (+100 B; 89 B over the cap; +149 B minified, 92,114 -> 92,263; recorded
    // 92,114 -> 92,263) — the signals core: a pending first pass records the
    // transaction it was born into (`_bornIn`), and its first landing stages
    // into it while it is live (`liveTx`, `holdNode`). Cap set at measured + 10
    // B rounded up to 0.01 KB. Accepted by the maintainer 2026-10-07 on the
    // condition hello world stays under 10 KB.
    // #3892 (2026-10-08): measured at 29,252 B brotli / 92,410 B minified by CI
    // (Size run 37873440136). Cap set to that brotli size, rounded up to 0.01 KB.
    // #3898 stacked on #3884 (2026-10-08): measured at 29,281 B brotli / 92,619 B minified
    // by CI (Size run 37878629674). Cap set to that brotli size, rounded up to 0.01 KB.
    // Size-Exception (#3928, 2026-10-09): 29.29 -> 29.274 KB. Against next @
    // 0c7090761 this measured 29,336 B brotli / 92,649 B minified (Size run
    // 37912369653), 46 B over 29.29 KB, and the recorded 92,619 B already held
    // next's +13 B so this PR's +17 B minified failed the 20 B allowance.
    // Merged with next @ b083833f (#3948) it measures 29,274 B brotli / 92,655 B
    // minified. Cap and recorded minified set to those bytes, not above them.
    // Size-Exception (#3712, 2026-10-12; the `+ createStore` note): 29.274 KB
    // -> 29.36 KB, measured locally at 29,350 B against `next` @ 49a765cc's
    // 29,205 (+145 B; +587 B minified, 92,291 -> 92,878). Cap set at measured
    // + 10 B rounded up to 0.01 KB.
    // Size-Exception (#4002, 2026-10-13): 29.36 -> 29.50 KB, measured by CI at
    // 29,481 B against `next` @ 4f8daa2d (+131 B; 121 B over the cap; +298 B
    // minified, 92,878 -> 93,176). The client cost of the #3971 park block in
    // `hydrate()`: a hydrate() started mid-parse waits for the shell-end
    // marker. Cap set at measured + 10 B rounded up to 0.01 KB. Accepted by
    // the maintainer (2026-10-13) with the renderToString floor raise.
    // Size-Exception (a lazy() load started during the hydration trace is not
    // cached, #4013, 2026-10-13): 29.50 -> 29.52 KB, measured at 29,506 B
    // against `next` @ c9027a90's 29,440 (+66 B; 6 B over the cap; +34 B
    // minified, 93,304 -> 93,338) — the same `lazy()`/`lazyModule()` guard
    // as the compiled hydrating note. Cap set at measured + 10 B rounded up
    // to 0.01 KB. Accepted by the maintainer 2026-10-13.
    // Size-Exception (a later store setter's written keys are its own set,
    // D-8/U-8, #4039, 2026-10-14): 29.52 -> 29.57 KB, CI measured 29,559 B
    // against `next` @ d1cb8013's 29,509 (+50 B; 39 B over the cap) with
    // −16 B minified (93,396 -> 93,380). The minified growth over the
    // recorded 93,338 is `next`'s own (+58 B from the U-4 `arm` sweep, #4031,
    // which stayed under this cap); this PR's bytes are brotli layout against
    // that base. Cap set at measured + 10 B rounded up to 0.01 KB, recorded
    // minified at the head's bytes. Accepted by the maintainer 2026-10-14
    // (the floors unchanged, 0 B).
    // Size-Exception (a re-armed boundary owns content another hold staged,
    // D-14/D-16/U-9, #4059, 2026-10-14): 29.57 -> 29.65 KB, CI measured
    // 29,631 B against `next` @ c818604's 29,537 (+94 B; 61 B over the
    // cap; +417 B minified) — the signals boundaries: `arm` records what an
    // earlier hold staged under a re-armed boundary (`heldUnder`), `_fresh`
    // keeps a pass under it the boundary's, and the seam folds a re-arm
    // whose own flush joins that hold back into it. Cap set at measured +
    // 10 B rounded up to 0.01 KB. Accepted by the maintainer 2026-10-14
    // (the floors unchanged, 0 B minified).
    // Size-Exception (a fragment revealed before its _fr settles hydrates the
    // revealed content, #4074, #4075, 2026-10-15): 29.65 -> 29.69 KB, CI measured
    // 29,678 B (+30 B minified, 93,714 -> 93,753) — the still-streaming
    // branch of hydratedCreateLoadingBoundary skips the fallback when `$df`
    // already swapped the content in. Cap set at measured + 10 B rounded up
    // to 0.01 KB. Accepted by the maintainer 2026-10-15.
    // Size-Exception (createDeferred, D-40, 2026-10-15): 29.69 -> 29.76 KB,
    // measured at 29,747 B (93,753 -> 93,770 B minified) with
    // `next` @ eb4e0192 merged in. #4067's core share (the D11 check
    // in `recompute`, the REACTIVE_REASK mask) plus #4075's still-streaming
    // branch, each inside the 20 B allowance alone, together pass it.
    // Cap set at measured + 10 B rounded up to 0.01 KB. Accepted by the
    // maintainer (2026-10-14).
    // Size-Exception (a held error waits for its frame, D-41, #4085, 2026-10-15):
    // 29.76 -> 29.91 KB, measured locally at 29894 B against `next` @
    // 4a1ed17's 29721 (+173 B; +444 B minified, 93775 ->
    // 94219) — the signals core: an error a held node finds is staged like a
    // value and published at its frame's commit, a shown error stays the
    // display through its retry, `latest` throws a staged error. Cap set at
    // measured + 10 B rounded up to 0.01 KB. Accepted by the maintainer
    // 2026-10-15 (golf first, then raise by what is left).
    // Ratchet (2026-10-15): cap unchanged at 29.91 KB, recorded minified 94,219
    // -> 93,933 B; measured locally (linux) at 29,908 B (93,933 B minified).
    // Lower only: cap at measured + 10 B rounded up to 0.01 KB; recorded
    // minified never raised.
    // mapArray window-staged commit (perf, #4114, 2026-10-16, merged over next @ dbc5d0005 after #4104's ratchet and #4108's observe raises): 29.91 -> 30.09 KB, measured at 30,075 B brotli / 94,579 B minified (+165 B brotli over the cap, +646 B minified over the recorded size): updateKeyedMap stages only the changed window, commits its bookkeeping arrays in place and takes a Map-free pure-removal path. Local measurement; CI's bytes re-base this cap.
    // A held error reaches a derivation of `latest` (#4113, #4106, 2026-10-17, merged over next @ 01270641): 30.09 -> 30.14 KB, measured locally at 30,125 B brotli / 94,611 B minified (+32 B minified over the recorded size): `laneRead` and `verdictValue` hand a held error to an override/derived read the way they hand a value, and `stageError` schedules the verdict wake. Cap at measured + 10 B rounded up to 0.01 KB. Accepted by the maintainer (2026-10-17).
    // store delete key-count fix (#4132, 2026-10-17): 30.09 -> 30.14 KB, measured at 30,129 B brotli / 94,616 B minified (+39 B brotli over the cap, +37 B minified over the recorded size): deleteProperty decrements `kc` for a draft's own key, so a keyed store that deletes keys no longer drifts into overlay rebuilds. Correctness; local measurement, CI re-bases.
    // Merged over next @ 7093b074b after #4129 raised this same cap 30.09 -> 30.14 KB for its own bytes (2026-10-17): the two together measured locally at 30,116 B brotli / 94,644 B minified, under the cap, so the cap stays at 30.14 KB; recorded minified 94,611 -> 94,644.
    // Lane frame member cancels its lane dirty (#4137, 2026-10-19, over next @ 2aa9e86a): 30.14 -> 30.20 KB, measured in CI at 30,185 B brotli / 94,763 B minified (+116 B minified over this PR's base): GlobalQueue._update drops a lane-dirty zombie whose parking owner is lane work instead of re-running it, so a <Show> branch its own lane withdrew no longer reads a stale condition. Correctness; gated on laneStageHook (core floor unchanged). Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Stale staged error cleared on re-run (#4109, 2026-10-19, over next @ fda29a4c): 30.20 KB -> 30.23 KB, measured in CI at 30,217 B brotli / 94,834 B minified (+45 B minified over next): a re-run pass drops an earlier pass's staged error before it computes, so a recompute that no longer throws does not publish the old one. Correctness; Size-Exception accepted by the maintainer (2026-10-19). Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Unread key beside a held sibling publishes at flush (#4146, 2026-10-19, over next @ 2aa9e86a): 30.14 -> 30.17 KB, measured in CI at 30,159 B brotli / 94,695 B minified (+48 B minified over this PR's base): a mainline write to a held container creates that key's leaf instead of writing into the held staging, so whether the write is held no longer depends on a live reader (R1). Correctness; only runs when the container is held. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Unread key beside a held sibling publishes at flush (#4146), re-measured after merging next @ 8c75f82f (2026-10-19): 30.23 KB (unchanged), measured locally (linux) at 30,220 B brotli / 94,882 B minified (+48 B minified over next).
    // Lazy memo read through a rebuilt child memo (#4142, 2026-10-19, over next @ a9b9f9e4, accepted by the maintainer): 30.23 -> 30.30 KB, recorded minified 94,882 -> 94,999 B, measured locally (linux) at 30,289 B brotli / 94,999 B minified (+117 B minified over the recorded size): a disposal during a pending pass defers releasing lazy memos until the pass ends, so a memo the rebuilt child reads again is not released and re-run. Correctness; CI re-bases.
    // Every comparator call guarded, default comparators on a fast path (#4111, 2026-10-20, over next @ 6371b910): cap 30.30 KB unchanged, recorded minified 94,999 -> 95,025 B (+26 B), measured in CI at 30,267 B brotli. `isSame` is the one guarded comparator call (a NotReady read is a change, any other throw goes to the node's boundary, A3), with `isEqual` on a fast path so the propagation benches keep next's speed. Size-Exception accepted by the maintainer (2026-10-19). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // Writable memo write clears its error without a torn read (#4110, 2026-10-20, over next @ 7014aca4, accepted by the maintainer): 30.30 -> 30.32 KB, recorded minified 95,025 -> 95,085 B, measured locally (linux) at 30,308 B brotli / 95,085 B minified (+60 B minified over the recorded size), which includes #4163's +9 B merged without re-recording: a write to an errored writable memo recovers it at commit and keeps the error shown until then, and clears an error a pass staged under the same hold. Correctness; matches CI's numbers.
    // Verdict-mount lane provenance for nested first passes (#4166, 2026-10-20, over next @ 5a4b2e85): 30.32 KB -> 30.41 KB, recorded minified 95,085 -> 95,109 B (+24 B), measured in CI at 30,394 B brotli. A module-local laneRoot carries the mount's lane through nested first passes, gated on the lane engine, so bundles without it shrink. Size-Exception accepted by the maintainer (2026-10-20). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // Throwing cleanups no longer abort teardown (#4213, 2026-10-21, over next @ a2a5b6f8): 30.41 KB -> 30.42 KB, recorded minified 95,109 -> 95,268 B (+159 B), measured in CI at 30,403 B brotli. Every onCleanup and effect cleanup runs when one throws; the first error is rethrown by a root's dispose() or at the end of the flush. Size-Exception accepted by the maintainer (2026-10-21). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // Keyed optimistic guess folds a correction (D-34, #4210, 2026-10-21, accepted by the maintainer 2026-10-22, re-measured over next @ db8241ce): 30.42 -> 30.66 KB, recorded minified 95,268 -> 95,837 B (+569 B, golfed from +694 B at the maintainer's request), measured locally (linux) at 30,642 B brotli: this scenario carries createOptimisticStore, so it pays for the fold itself (store/optimistic.ts `fold`, `foldedRead`, core `joinPassAt`); a keyed arrangement guess is recognized by its view's removed-keys set. Correctness: two overlapping writes on one keyed store no longer tear the store or remount the confirmed row. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Off-screen fallback disposed in the pass that picks content (#4282 / #4268, 2026-10-26, over next @ fbd375d1): 30.66 KB -> 30.86 KB, recorded minified 95,837 -> 95,113 B (-724 B; +24 B over next), measured in CI at 30,847 B brotli. A re-armed Loading disposes a fallback its committed output does not show in that pass, so the fallback's pending render effects stop holding the frame. Size-Exception accepted by the maintainer (2026-10-26). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // A rejected fragment's fresh render claims what the server sent (#4319, 2026-10-27, over next @ 0090fe34): 30.86 KB -> 30.96 KB, recorded minified 95,113 -> 95,147 B (+34 B; +18 B over next, the rest #4314's), measured locally (linux) at 30,944 B brotli. The adopting fresh render resets its claim state in a try/finally and owns the snapshot root, so a served error no longer leaves stale claim state for the next hydrate and a Portal under a rejected boundary mounts. Correctness; Size-Exception accepted by the maintainer (2026-10-27). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured; CI re-bases.
    // A per-key optimistic guess survives a re-ask landing (#4330 / #4329, 2026-10-27, over next @ d2323b07): 30.96 KB -> 31.08 KB, recorded minified 95,147 -> 95,378 B (+284 B over next), measured locally (linux) at 31,064 B brotli. A derive's draft write pairs each guessed row with its new object by key and reconciles it (shared with reconcile's keyed descent), a truth equal to the covered value still answers the guess (latest() matches createOptimistic), and one landing over two rows no longer ties their actions together (lanes `supersede` drops its tick join; apps without optimistic stores get 5-7 B smaller). Correctness; Size-Exception accepted by the maintainer (2026-10-27). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured; CI re-bases.
    // Plain store arrays clone by slice() on the first draft write (2026-10-28, over next @ 17d4d1b5): 31.08 KB -> 31.10 KB, recorded minified 95,378 -> 95,467 B (+89 B), measured locally (linux) at 31,088 B brotli. `cloneRaw` took the descriptor path for every array (one descriptor per element, then defineProperties), so a push into a 10k-row store cost ~10.7 ms; a plain accessor-free array with no named keys now slices (~0.15 ms). Perf bug fix. Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured; CI re-bases.
    // A list over a shallow store diffs its backing (#4345, 2026-10-28, over next @ 56a982cd): 31.10 KB -> 31.19 KB, recorded minified 95,467 -> 95,595 B (+128 B), measured locally (linux) at 31,173 B brotli. `mapArray` asks the store engine (types.ts `shallowView`, installed by store.ts's top level) for a shallow store's backing once per pass instead of reading every slot through the proxy: a one-row write on a 1k-row shallow store spent ~1.2 ms in per-slot traps. Apps with `<For>` and no stores pay the optional call only (+4 to +6 B minified, within every page's allowance). Perf bug fix; raise accepted by the maintainer (2026-10-28). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured; CI re-bases.
    // A guess's node re-asked from outside its action holds the frame with that action (D-34 / F-1, #4336, 2026-10-28, over next @ 17d4d1b5): 31.08 -> 31.36 KB, recorded minified 95,378 -> 96,028 B (+650 B over next), measured locally (linux) at 31,347 B brotli. This scenario is the only one that pays: it carries createOptimisticStore, which arms the core's guess-only paths (`guessing`, set by the first optimistic write, and lanes.ts's own copy of it, +16 B here, so its arms still fold when a page splits lanes.ts and scheduler.ts into separate chunks — the compiled live page, where the shared flag left them standing at +51 B; every other build folds them and ends 32-101 B smaller than next) — the outside-change join in `notifyStatus`, the held refresh in `recompute`, a lane pass taking another action's guess (`laneStage`), the `enterLane` repair of a held write read early — and the store's own: the derive's new question over a family's guesses stamped with the flush (`ask`), a frame still reading a guess at the seam joining the guess's action (`park`, so a keyed store's other keys never wait for it), reads of a target with no guess over that question suspending (`stands`), and a derive re-asking in another action's lane taking the guessed slots it writes (`_slotTake`). Measured alternatives: ask-time join (95,481 B) regressed the keyed store; a read-time join in `pullFamily` alone missed a render effect that does not re-run; deciding `stands` from the family's live guesses instead of a per-flush stamp (+24 B) changed reads in later flushes (#2951). Correctness; Size-Exception accepted by the maintainer (2026-10-28). Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured; CI re-bases.
    // A displaced guess comes back with its taker's revert; a fallback's `latest()` does not pull a held swap ahead (#4336 / #4337, 2026-10-28, re-measured over next @ 1f558e50 after merging it): 31.19 -> 31.80 KB, recorded minified 95,595 -> 96,944 B (+1,361 B over next measured locally: +650 B is #4336's accepted exception above, +711 B this change), measured locally (linux) at 31,790 B brotli. Lanes (behind `guessed`, folded in every build without an optimistic write): a lane taking another action's guess keeps it aside (`take`; a store target's other guessed slots taken with it but not written, so the revert's re-ask is a question nothing stands in for), its readers re-derive with the lane (the split-effect form waits instead of showing `#1:` beside the guess), a correction that reverts marks its lane (`reverted`, a WeakSet: no new mangled field), and the landing of that lane's parent re-seats each guess still alive over the truth it lands (`endLanes`; a store slot on the node the slot has now, `_slotTake(n, true)`) in the same frame. Boundaries (+41 B in every build with a boundary, ≤ next except the lane pages: live +2 B, compiled live +9 B, live + router +2 B over next): the fallback read keeps the output's lane seat and verdict bits. Measured alternatives: restoring at the dissolve instead of the landing tore (`#1: dana | mine (sending)`); restoring without re-seating released store slots lost row 0 and the untracked read; reading the fallback with no observer broke #2701/#2949/#3540 pins; a `_reverted` field on the lane (-41 B here) renamed the mangled props and moved every other scenario's brotli by +1..+16 B; passing the revert to `supersede` as an argument (-26 B here) cost `+ isPending/latest` 5 B; an AND-mask for the fallback's flags (-5 B minified) cost the boundary apps up to +63 B brotli. Correctness; Size-Exception accepted by the maintainer 2026-10-28. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured; CI re-bases.
    // A projection unchained from a store proxy tells its readers (#4361, 2026-10-28, over next @ 6b7e34a, after #4337): cap 31.80 KB unchanged, recorded minified 96,944 -> 96,958 B (+14 B minified over next); measured over next @ ffe0c1c5 at +1 B brotli. A keyed projection whose derive returned another store's proxy, then a plain array, reconciled the array against the live proxy, which already read the source's next frame, so no leaf or container heard the change and the frame stalled; a live chained base now writes every node (node equality judges each) and its container. Correctness. Recorded minified = measured; CI re-bases.
    // Derived-store leaf served its staging while the derive has never committed (#4355, 2026-10-28, over next @ 5f60713a, after #4361): cap 31.80 KB unchanged, recorded minified 96,958 -> 96,977 B (+19 B), measured locally (linux) at 31,743 B brotli, under the cap. A verdict reader (a memo over a derive that reads `latest()`) was served a never-landed derived store's seed for one pass; the store's `nodeValue` now serves the leaf's staging while the family's derive is uninitialized (+19 B minified, store engine only). Correctness.
    // A verdict memo leaving its lane on an outside write wakes its reader (#4367, 2026-10-28, over next @ 6b792a95, after #4355): cap 31.80 KB unchanged, recorded minified 96,977 -> 96,978 B (+1 B minified over next), measured locally (linux) at 31,736 B brotli. A pass outside any transaction's flush that leaves a shown lane wakes its readers at the seam even while the lane's frame is held; the guess-take read moved behind `guessed` pays for it in the bundles without optimism (-2 B minified there).
    // A served rejection re-serves in its claim window's round (#4375, 2026-10-28, over next @ b68942ca): cap 31.80 KB unchanged, recorded minified 96,978 -> 96,989 B (+11 B minified over next), measured locally (linux) at 31,753 B brotli. A reader the hydration resume creates in the claim window's own round, on a later round than the one a served rejection landed in, re-served the rejection instead of re-asking it (an `isPending` of a memo over it, outside the claim, re-asked). The `ssrSource` check stays inline at its three sites (hoisting it to a local saved 12 B minified but cost up to +92 B brotli on the server-component pages; the maintainer chose inline, 2026-10-28). Correctness; Size-Exception accepted by the maintainer 2026-10-28. Recorded minified = measured; CI re-bases.
    // A derived store's landing wakes a reader parked on its error (async-gen campaign 1, E3 store twin, 2026-10-28, over next @ 6b792a95): cap 31.80 KB unchanged, recorded minified 96,977 -> 96,982 B, measured locally (linux) at 31,747 B brotli / 96,982 B minified (+5 B over next). A render effect that met a derived store's error in the derive's pull observes the derive only; when the derive recovered through `latest()` into a new flight, its landing pass began from a cleared status and woke no one. `settleFamily` (a landing after the family's wake) now also notifies the derive's own subscribers (store engine only). Correctness.
    // A derived store's first landing is loading, not pending (async-gen campaign 1, E3 store twin, 2026-10-28, over next @ 6b792a95, after the landing wake): cap 31.80 KB unchanged, recorded minified 96,982 -> 97,001 B, measured locally (linux) at 31,764 B brotli / 97,001 B minified (+19 B over the wake, +24 B over next). A leaf born staged at a never-committed derive's landing answered `isPending` true for one pass; `nodeValue` now links such a leaf and serves its staging with no verdict, as for a memo born staged (F-9, D-30), and the get trap's absent-key path no longer reads the node before `nodeValue` does. Correctness.
    // A derived store's landing wakes a reader parked on its error; its first landing is loading, not pending (async-gen campaign 1, E3 store twin, #4388, 2026-10-28, re-recorded over next @ cbc0eebd): recorded minified 96,989 -> 97,009 B (+20 B minified over next's record), measured locally (linux) at 31,745 B brotli. Recorded minified = measured; CI re-bases.
    // A frame node re-run outside its hold re-derives the readers of the staging it replaces (#4378, 2026-10-28, over next @ b68942ca): cap unchanged, recorded minified 96,978 B unchanged, measured locally (linux) at 31,763 B brotli / 96,976 B minified (+15 B minified over next). A held boundary output, and the boundary trees and outputs above it, re-run outside the hold published the committed fallback back unchanged, so their readers kept the hold's stale run of the content and the landing applied it: an empty hole. The re-derive sits in recompute's mainline-publish arm, the one place every frame node drops a staging. Correctness.
    // A frame node re-run outside its hold re-derives the readers of the staging it replaces (#4378, #4390, 2026-10-28, re-recorded over next @ 178605cf): recorded minified 97,009 -> 97,024 B (+15 B minified over next's record), measured locally (linux) at 31,774 B brotli. Recorded minified = measured; CI re-bases.
    // An Errored heals when the last reader that caught its error is disposed (#4373, 2026-10-28, over next @ 6b792a95, after #4355; re-recorded over next @ b68942ca): cap 31.80 KB unchanged, recorded minified 96,978 -> 97,023 B (+45 B minified over next's record, measured locally on linux; every boundary-carrying scenario pays the same +38–52 B, inside its recorded minified except this one, which sat at its cap). A boundary's readers become a reader -> source map, so an error boundary waits on what threw only while a reader that caught it is alive. Correctness (Ryan's ruling on #4373). Recorded minified = measured.
    // Batch re-record (2026-10-29, over next @ 3b7ea81c): 31.80 -> 32.42 KB, recorded minified 97,426 -> 98,651 B (+1225 B), measured in CI at 32,407 B brotli. Growth is the 2026-10-29 bug-fix batch (#4401, #4397, #4383, #4393, #4406); the maintainer asked for one re-record on next after it (2026-10-29). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // Ratchet (2026-10-29, next @ 5d57e12, after the 2026-10-29 afternoon batch
    // (#4418, #4414)): cap unchanged at 32.42 KB, recorded minified 98,651 ->
    // 98,588 B; CI-measured at 32,403 B (98,588 B minified). Lower only: cap at
    // measured + 10 B rounded up to 0.01 KB; recorded minified never raised.
    // Batch re-record (2026-10-30, next @ 32163a9, size job 123956613767): cap unchanged, recorded minified 98,588 -> 98,607 B, measured in CI at 32,416 B brotli. Growth is the 2026-10-30 merges (#4424, #4436, #4416, #4442); #4416's truncation sweep is the +19 B minified on the hydrating scenarios. Cap at measured + 10 B rounded up to 0.01 KB where over; recorded minified = measured.
    // A held memo's parked reader re-derives at the seam (#4439, 2026-10-30, over next @ b249ad96): 32.42 KB -> 32.45 KB, recorded minified 98,607 -> 98,689 B (+82 B), measured locally (linux) at 32,433 B brotli. `laneSeams` also re-derives a reader whose pass read a held node, so `isPending` of a memo parked behind a held one turns true. Correctness. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Batch re-record (2026-10-30, over next @ 563b6b0): cap unchanged, recorded minified 98,689 -> 98,387 B (-302 B), measured locally (linux) at 32,372 B brotli. Growth is the 2026-10-30 merges (#4454, #4457, #4461). Recorded minified = measured.
    // D-28's verdict-seat reset compares holds, not lane objects: a seated leaf reading a merged transaction's verdict lane stays the hold's verdict reader (`laneRead`) (#4427, #4455, 2026-10-30, over next @ cddaa76): 32.45 KB -> 32.48 KB, recorded minified 98,387 -> 98,432 B (+45 B), measured locally (linux) at 32,465 B brotli. Correctness. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // A lane's held reader never makes the flush join the lane (D-37, #4440, 2026-10-30, over next @ d0fc2851): cap unchanged at 32.48 KB, recorded minified 98,432 -> 98,463 B (+31 B), measured locally (linux) at 32,466 B brotli. joinFuture returns on a lane's transaction, gated on the lane engine (bundles without lanes pay 0 B). Correctness. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Batch re-record (2026-10-30, over next @ 643a7a7: #4473, #4475, #4478, #4459): cap unchanged at 32.48 KB, recorded minified 98,463 -> 98,535 B (+72 B), measured at 32,470 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-10-30, over next @ b5077ea: #4499, #4500, #4493, #4488, #4498): cap unchanged at 32.48 KB, recorded minified 98,535 -> 98,561 B (+26 B), measured at 32,475 B brotli. Re-recorded once after the batch, per the batch process.
    // #4510 (a committed memo keeps its posture over a pending verdict read; #4408, D-25), measured over next @ 6bde511 with #4510 merged in: 32.48 KB -> 32.51 KB, recorded minified 98,561 -> 98,648 B (+87 B), measured at 32,492 B brotli. Growth accepted by the maintainer (2026-10-31).
    // Batch re-record (2026-10-31, over next @ ab3e844: #4519, #4523, #4450, #4522 after #4521): cap unchanged at 32.51 KB, recorded minified 98,648 -> 98,706 B (+58 B), measured at 32,485 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-01, over next @ 62745f6 with #4535 merged in, size job 124750323866; batch #4547, #4554, #4558, #4555, #4560, #4535): 32.51 KB -> 32.62 KB, recorded minified 98,706 -> 98,677 B (-29 B), measured at 32,603 B brotli. Minified shrank (#4560's savings); the brotli over the old cap is #4558's accepted growth plus mangle layout. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-01, over next @ 689347f, size job 124769765997 on #4563's head, whose non-test code is next's; batch #4546, #4563, test-only #4571): 32.62 KB -> 32.65 KB, recorded minified 98,677 -> 98,684 B (+7 B), measured at 32,639 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-01, over next @ 8a8e950: #4564, whose growth on the optimistic-engine rows the maintainer accepted 2026-11-01 07:10, "Accept with cut"): 32.65 KB -> 32.66 KB, recorded minified 98,684 -> 98,711 B (+27 B), measured at 32,649 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-01, over next @ 39f951b: #4549, #4551, #4550, #4578; #4549's observe/attribution growth approved by the maintainer by merge, #4578 accepted at review): 32.66 KB -> 32.68 KB, recorded minified 98,711 -> 98,729 B (+18 B), measured at 32,664 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-01, over next @ 77be406, size job 124886513372: #4582, #4583, #4586, #4572, #4567, #4585, #4581): 32.68 KB -> 32.74 KB, recorded minified 98,729 -> 98,939 B (+210 B), measured at 32,722 B brotli. #4572 (accepted, +213 B), #4585 (accepted). Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-01, over next @ 25fb7be, size job 125017213350: #4594): 32.74 KB -> 32.77 KB, recorded minified 98,939 -> 98,962 B (+23 B), measured at 32,760 B brotli. #4594 (accepted by the maintainer, +23 B minified). Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-02, over next @ a56b10b, size job 125156290178: #4596, #4601, #4602, #4603, #4608): 32.77 KB -> 32.81 KB, recorded minified 98,962 -> 99,010 B (+48 B), measured at 32,795 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-02, over next @ 97e1826, size job 125171473550: #4611): 32.81 KB -> 32.90 KB, recorded minified 99,010 -> 99,155 B (+145 B), measured at 32,883 B brotli. #4611's growth was accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-02, over next @ 7ea8706, size job 125205107698: #4614, #4615): cap unchanged at 32.90 KB, recorded minified 99,155 -> 99,163 B (+8 B), measured at 32,837 B brotli. The growth of #4614 and #4615 was accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-03, over next @ 885b99b, size job 125684994005: #4633, #4634, #4637): 32.90 KB -> 32.96 KB, recorded minified 99,163 -> 99,377 B (+214 B), measured at 32,945 B brotli. #4633, #4634 and #4637 were accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-03, over next @ 6e569c7, size job 125766182293: #4639, #4641): 32.96 KB -> 32.98 KB, recorded minified 99,377 -> 99,451 B (+74 B), measured at 32,966 B brotli. #4639 and #4641 were accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-03, over next @ ccfc7ea, size job 125848841075: #4653, #4655, #4657, #4659): 32.98 KB -> 33.12 KB, recorded minified 99,451 -> 99,641 B (+190 B), measured at 33,110 B brotli. The growth of #4653, #4655 and #4659 was accepted by the maintainer; #4657 and #4654 are size-neutral on the gated rows. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-03, over next @ 061b013, size job 126059550469: #4656, #4658, #4663): 33.12 KB -> 33.15 KB, recorded minified 99,641 -> 99,885 B (+244 B), measured at 33,138 B brotli. The growth of #4656, #4658 and #4663 was accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-03, over next @ ab5b5cb, measured locally: #4667, #4669): 33.15 KB -> 33.26 KB, recorded minified 99,885 -> 99,898 B (+13 B), measured at 33,248 B brotli. The growth of #4667 and #4669 was accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-04, over next @ e704cfc, measured locally: #4674, #4676): 33.26 KB -> 33.27 KB, recorded minified 99,898 -> 99,967 B (+69 B), measured at 33,260 B brotli. The growth of #4674 and #4676 was accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Re-record (2026-11-05, over next @ 5208944, measured locally: #4682, #4677): 33.27 KB -> 33.42 KB, recorded minified 99,967 -> 100,437 B (+470 B: #4677 +470 B; #4682 is size-neutral here), measured at 33,401 B brotli. Re-recorded in the fix's own change rather than in a batch, at the maintainer's request.
    // Re-record (2026-11-05, over next @ fb672ca, measured locally: #4690): 33.42 KB -> 33.41 KB, recorded minified 100,437 -> 100,547 B (+110 B: #4690), measured at 33,398 B brotli. Re-recorded in the fix's own change rather than in a batch, at the maintainer's request.
    // 2026-11-07: the producer clause (M1 lanes + S-51..S-57, S-46's plain row,
    // #4689): measured 33,755 B / 101,725 B minified; the cap raised in
    // its PR with the growth accepted (the rulings' cost on this chunk).
    // 2026-11-08: S-58 (the gate with any hop count), the isPending/latest chunk this
    // scenario carries — measured 33,820 B / 101,918 B minified.
    // Batch re-record (2026-11-08, over next @ 2789ca9, measured locally: #4714, #4711, #4717, #4719, #4720): 33.83 KB -> 33.89 KB, recorded minified 101,918 -> 101,921 B (+3 B), measured at 33,872 B brotli. Re-recorded once after the batch, per the batch process.
    // 2026-11-09 (#4726, over next @ db3d13d, measured locally, matching the PR's size job): a zombie does not retry an errored source (#4405's one-hop livelock, +11 B) and the S-46 mount stamp passes through a boundary in the mount (S-58, +33 B, lane engine only): 33.89 KB -> 33.90 KB, recorded minified 101,921 -> 102,057 B (+136 B), measured at 33,883 B brotli. Growth accepted by the maintainer.
    // 2026-11-09 (#4732, ports #4705, over next @ 5eaaf93, size job on 99197e4): an error seen through latest() shows ahead as a held value would (D-41, ruled 2026-11-09), lane engine only: 33.90 KB -> 33.99 KB, recorded minified 102,057 -> 102,283 B, measured at 33,973 B brotli. 0 B without the lane engine. Growth accepted by the maintainer.
    // 2026-11-09 (store guess carrier, over next @ eef34fd9d): the optimistic stores this scenario carries: a guess is one carrier node per target per lane (store/optimistic.ts, S-59/#4724) — the carrier, its record, the read arms behind the optimistic hooks and the per-key revert finding; the per-key lane nodes and the LaneView arrangement snapshot are gone. Plain-store scenarios fall (createStore −174 B, compiled CSR −208 B, compiled hydrating −230 B): measured 34,097 B / 103,381 B minified (+197 B brotli, +1324 B minified over the record). 0 B on the core floor and the compiled floor.
    // 2026-11-09 (merge of next @ 5eaaf93 into #4729, measured locally): the guess carrier and #4732 together: 34.11 KB -> 34.22 KB, recorded minified 103,381 -> 103,570 B, measured at 34,208 B brotli. Both growths accepted by the maintainer.
    // Batch re-record (2026-11-10, over next @ b3731b0, size job 129684675089: #4734, #4735): 34.22 KB -> 34.24 KB, recorded minified 103,570 -> 103,793 B (+223 B), measured at 34,230 B brotli. Includes the guess carrier's minified growth the #4729 merge left unrecorded (+148 B). #4734 (+29 B minified wherever mapArray is bundled) and #4735 (+46 B minified wherever the web runtime is bundled) were accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // 2026-11-10 (#4740, over next @ 083a0bd, size job 129714852440): a setter's returned replacement on an optimistic store is written as the keyed diff inside the setter (S-59 field parity, #4737/#4739), and a landing keeps every keyed row's target while guesses are out (#4738): 34.24 KB -> 34.30 KB, recorded minified 103,793 -> 104,123 B (+330 B), measured at 34,286 B brotli (+56 B). Every other scenario is unchanged. Growth accepted by the maintainer (2026-11-10).
    // 2026-11-10 (the guess layer split, over next @ 083a0bd78, size job 42782123117): the arms only a written guess reaches — `optimisticWrite`, `applyGuesses`, `take`, `supersede`, `laneCorrections`, `laneOutcome`, a write landing on a guess, a revert landing's give-back — move from lanes.ts to guesses.ts, installed with `createOptimistic`/`createOptimisticStore` (lanes.ts `installGuessLayer`, scheduler.ts `installGuessHooks`); the sub-hold core every lane needs stays in lanes.ts. Both halves present here (optimistic stores and isPending/latest): the hook indirection, +60 B brotli / +157 B minified over the record, the trade reader-seat-rebuild.md §8.6 named; growth accepted as the trade: 34.24 KB -> 34.30 KB, recorded minified 103,793 -> 103,950 B, measured at 34,290 B brotli. Pay-for-use: the §8.6 split (b3926358b) ported onto today's lanes.ts; rules untouched, 50k × 3 seeds diffed against next's recording, no screen moves.
    // 2026-11-10 (merge of next @ 78eaf88 into the guess layer split, measured locally): #4740 and the split together: 34.30 KB -> 34.36 KB, recorded minified 104,123 -> 104,280 B, measured at 34,344 B brotli (the two accepted raises, +56 B and +60 B, added up). Both growths accepted by the maintainer.
    // Batch re-record (2026-11-12, over next @ b3e9fb8, size job 131359742569, after #4793 and #4804): 34.36 KB -> 34.63 KB, recorded minified 104,280 -> 104,691 B, measured at 34,621 B brotli / 104,691 B minified. #4793's borrowed-key fall-through (+172 B brotli / +456 B minified on this app, merged on the maintainer's word with a size sweep after).
    // Batch re-record (2026-11-12, over next @ bc423eb, size job 131510061057, after #4816 and #4810): 34.63 KB -> 34.77 KB, recorded minified 104,691 -> 105,176 B (+485 B: #4816 +385 B, #4810 +57 B, the rest earlier slack), measured at 34,759 B brotli. #4816 (#4806 child shapes) and #4810 (#4808: a nested write through a loading chained store is dropped, dev warning); both accepted by the maintainer (2026-11-12).
    // 2026-11-14 (#4865, #4861 and #4863: a memo born in a shown lane's pass re-derives on the truth when the lane's correction voids its staging; over next @ b4647d5, size check job 132568667279 on de2e25c): 34.77 KB -> 34.79 KB, recorded minified 105,176 -> 105,219 B (+43 B: +54 B this fix, the rest carried on next), measured at 34,771 B brotli. Lane engine only; growth accepted by the maintainer (2026-11-14). Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // 2026-11-14 (#4866, #4862: lane work served a flight's committed value keeps that flight's pending when its pass succeeds, so the boundary waiting on it keeps its fallback; over next @ 9e02d02 (after #4865), size check job 132577191614 on 5c38c67): 34.79 KB -> 34.81 KB, recorded minified 105,219 -> 105,263 B (+44 B: this fix), measured at 34,796 B brotli. Lane engine only (the arm is behind the lane hook, 0 B on core floors); growth accepted by the maintainer (2026-11-14). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // 2026-11-14 (#4867, #4864: a lane render effect reading a member pending only on refresh() re-asks shows that member's latest value (D-34 ¶3); over next @ 2801faf (after #4865, #4866), size check job 132581668765 on cf7f056): cap unchanged at 34.81 KB, recorded minified 105,263 -> 105,286 B (+23 B: this fix), measured at 34,795 B brotli. Lane engine only; growth accepted by the maintainer (2026-11-14). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // 2026-11-15 (#4878, #4869: guessCarrier reuses a held corrected guess for its keys; over next @ c927463, size check job 132651765824 on 0791c75): 34.81 KB -> 34.88 KB, recorded minified 105,286 -> 105,376 B (+90 B: next's growth plus this fix), measured at 34,864 B brotli. +19 B minified from this fix; the rest is next's own growth under the old cap. Growth accepted by the maintainer (2026-11-15). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // 2026-11-15 (#4879, #4870: a loading boundary behind a shown error fallback keeps a reader that answered with that error, so a failed memo is not re-asked forever; over next @ c3e48a5, size check job 132636871548 on ea1c0ac): 34.81 KB -> 34.83 KB, recorded minified 105,286 -> 105,351 B (+65 B: this fix), measured at 34,816 B brotli. Boundary module only (+65 B minified on boundary pages); growth accepted by the maintainer (2026-11-15). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // 2026-11-15 (#4879, #4870 fix over next's later growth (#4877, #4881); over next @ c927463, size check job 132652635603 on 9690737): 34.83 KB -> 34.89 KB, recorded minified 105,351 -> 105,422 B (+71 B: next's growth plus this fix), measured at 34,880 B brotli. Same +65 B minified as the first record; next itself grew under the old caps. Growth accepted by the maintainer (2026-11-15). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // 2026-11-15 (#4893, #4889: a lane's leaf reads a member pending only on refresh() re-asks as the screen (D-34 ¶3, F-11); over next @ 4195272 (after #4892, #4894, #4895), measured locally (local matched CI's size check to the byte on this branch)): 34.88 KB -> 34.90 KB, recorded minified 105,376 -> 105,462 B (+86 B: this fix plus growth carried on next), measured at 34,890 B brotli. Lane engine only; growth accepted by the maintainer (2026-11-15). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // 2026-11-15 (#4897: a landing re-bases another action's arrangement guess without the rows it carried from the answered guess, and a reader of a key that guess only borrowed stays subscribed to it; over next @ 803d269, measured locally): 34.90 KB -> 34.94 KB, recorded minified 105,462 -> 105,634 B (+172 B), measured at 34,922 B brotli (+32 B). Optimistic store module only. Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // 2026-11-16 (#4908, Milo's lean.test.ts repros: sync glitches S0-S4, netted ticks, held user effects, T1/E1/K1; over next @ 221b5f9, measured locally with the native compiler, which matched CI's size check to the byte on this branch): 34.94 KB -> 35.01 KB, recorded minified unchanged at 105,634 B (measured 105,549 B), measured at 34,998 B brotli. Growth accepted by the maintainer (2026-11-16). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // 2026-11-16 (#4908 merged with next @ 0f6a978, after #4912 (#4907: a returned landing pairs rows with their targets first) and #4915, measured locally): 35.01 KB -> 35.05 KB, recorded minified unchanged at 105,634 B (measured 105,596 B), measured at 35,032 B brotli. #4912 grew this app on next under the old cap; the two growths together. Both accepted by the maintainer (2026-11-16). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // 2026-11-16 (batch re-record after #4930 (#4926: an Errored fallback never on screen lets a pending through to the fresh Loading above), #4933 (#4928) and #4934 (#4929: a lane reader without its own guess waits for a new question); next @ d9df504, Size run 43892473983): 35.05 KB -> 35.07 KB, recorded minified 105,634 -> 105,705 B (+71 B), measured at 35,052 B brotli (2 B over the old cap). Each fix was green on its own base; the three together crossed the cap. All three accepted by the maintainer (2026-11-16). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // Batch re-record (2026-11-16, over next @ f57cc89, Size run 43933689471: #4930, #4933, #4934, #4942, #4943, #4944, #4945, #4946, #4947, #4948): 35.07 KB -> 35.14 KB, recorded minified 105,705 -> 105,799 B (+94 B), measured in CI at 35,128 B brotli. #4943 (#4931) and #4948 (#4927) grow the optimistic store and lane modules; #4934/#4942 fold in. Each fix was accepted by the maintainer (2026-11-16). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // Re-record (2026-11-17, over main @ d0967849a, measured locally with the native compiler, matching CI's size check to the byte): 35.14 KB -> 35.16 KB, recorded minified 105,799 -> 105,962 B (+163 B), measured at 35,144 B brotli. #4979 (#4971: a corrected lane's void staging re-notifies the readers that showed it), lane engine only; growth accepted by the maintainer (2026-11-17). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // Re-record (2026-11-17, over main @ cfae0c2, Size run 44197017360 check job): 35.16 KB -> 35.29 KB, recorded minified 105,962 -> 106,241 B (+279 B: +255 B #4993, +24 B from #4992/#4994/#4995 on main), measured in CI at 35,275 B brotli. #4993 (#4988: an optimistic setter composes each key from the guess that owns it, `writerFrame`/`ownedKeys` in store/optimistic.ts), only in bundles with optimistic stores; growth accepted by the maintainer (2026-11-17). Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // 2026-11-18 (#4999, #5004: a held Loading `on`'s top-level children show a later guess beside a For (D-33, F-1); lane engine and boundary output only, gated on the lane hook so non-lane bundles pay 0 B; CI Size run 44247054761, over main @ ac2f97c): cap 35.29 KB unchanged, recorded minified 106,241 -> 106,327 B, measured at 35,242 B brotli.
    // 2026-11-18 (#5011, #5017 from #5013: a delegated container's capture listener clears the event-owner mark so a re-dispatched Event runs its handlers again; +89 B minified on every bundle with delegation; CI Size run 44281451857, over main @ e57fc3f): cap 35.29 KB unchanged, recorded minified 106,327 -> 106,453 B, measured at 35,245 B brotli. Growth accepted by the maintainer (2026-11-18: "We shouldn't block a good pr on size").
    // 2026-11-18 (#5031: a class prototype getter in a store runs on the proxy and tracks, CS-R48; CI Size run on 1dc6be7, over main @ 04abe54, which already measured 35,308 B, 18 B over the old cap after #5020): 35.29 KB -> 35.32 KB, recorded minified 106,453 -> 106,542 B (+86 B this fix), measured in CI at 35,309 B brotli. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // 2026-11-19 (re-record over main @ 7e7938b, CI check job on that commit: 35,380 B brotli, 106,661 B minified): #5044 (#5005: a user's reconcile on a held container gives its keys their leaves, +76 B minified on store bundles) landed with #5047 and #5043; together they put main 60 B over the old cap. 35.32 KB -> 35.39 KB, recorded minified 106,542 -> 106,661 B. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // 2026-11-19 (#5085, carries #5075 for #5073: a mount pending only on its own lane's reveal no longer blocks that lane (S-30); lanes.ts heldMountUnder, lane bundles only; CI size head job 135764846606, over main @ bab8a53): cap 35.39 KB unchanged, recorded minified 106,711 -> 106,783 B, measured at 35,369 B brotli. Growth accepted by the maintainer (2026-11-19: "we can raise caps"). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // 2026-11-19 (#5088 for #5077: a declined guess's correction re-runs the zombie rows reading its slot at the landing (D-9, F-1); guesses.ts supersede, optimistic bundles only; CI size check job 135788867977 on 568caae, over main @ a4b4025): 35.39 KB -> 35.45 KB, recorded minified 106,783 -> 106,830 B, measured at 35,431 B brotli. Raise accepted by the maintainer (2026-11-19). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // 2026-12-24 (#5619 for #5618: a change that opens content waits for that content's request beside a guess (F-1, F-2); lanes.ts/guesses.ts, optimistic bundles only, +231 B brotli, +627 B minified; the rest is brotli drift of earlier merges inside the minified allowance; CI size report on a1ff1aa, over main @ 127f6d8 plus #5628; growth accepted by the maintainer 2026-12-24): cap 35.45 -> 36.39 KB, recorded minified 106,830 -> 107,273 B, measured 36,379 B brotli.
    // 2026-12-25 (batch for #5633-#5639, #5651, #5652: optimistic updates beside held changes, refreshes and errors (#5641-#5647, #5654) and a held error kept past `equals` (#5655, the only one outside the optimistic code, +16 B minified); all nine merged over main @ 9f98d758a, +122 B brotli, +322 B minified; the rest is drift of earlier merges; growth accepted by the maintainer 2026-12-25): cap 36.39 -> 36.52 KB, recorded minified 107,273 -> 107,610 B, measured 36,502 B brotli.
    // 2026-12-25 (batch for #5547, #5118, #5608, #5610, #5614 and two linked guesses in one action (#5657-#5660, #5615, #5611): most of it is the re-ask check that refresh() loads (#5659) and the hydration snapshot read (#5615); measured locally on all six merged together over main @ f3aaac803, +65 B brotli, +119 B minified; growth accepted by the maintainer 2026-12-25): cap 36.52 -> 36.58 KB, recorded minified 107,610 -> 107,716 B, measured 36,563 B brotli.
    // 2026-12-27 (#5707: a projection's row keeps its proxy, and the views below it, when its source record is replaced; measured locally over main @ f1563ff7f, +175 B brotli, +443 B minified; growth accepted by the maintainer 2026-12-27): cap 36.58 -> 36.85 KB, recorded minified 107,716 -> 108,192 B, measured 36,834 B brotli.
    // 2026-12-28 (batch for #5721-#5724: optimistic updates beside held changes, errors and refreshes; the four PRs measured locally together over main @ da97ee490, +48 B brotli, +159 B minified): cap 36.85 -> 36.90 KB, recorded minified 108,192 -> 108,351 B, measured 36,882 B brotli.
    // 2026-12-28 (fixes for 30 regressions since 2.0.6 beside guesses, latest(), isPending() and refresh() (#5743-#5757, #5760, #5761, #5765-#5772, #5776, #5785, #5786, #5791, #5792); measured locally over main @ 6276fca9f): cap 36.90 -> 36.95 KB, recorded minified 108,351 -> 108,507 B, measured 36,935 B brotli.
    // 2026-12-28 (#5796: a switch made in an action no longer waits behind an isPending gate (F-1, D-25); scheduler.ts unheld/reruns, isPending/latest bundles only, +53 B brotli, +102 B minified over main @ aa9ad1e4b, CI size job of 887a612a8; growth accepted by the maintainer 2026-12-28, PR #5797): cap 36.95 -> 37.03 KB, recorded minified 108,507 -> 108,626 B, measured 37,011 B brotli.
    // 2026-12-31 (PR #5853: a waiting write's answer no longer shows a guess's unready content (F-1, F-7); scheduler.ts releaseQueues/takenBy + lanes.ts lanesBlocked, +28 B brotli, +142 B minified over main @ cece03431, CI size job of 26f389916; growth accepted by the maintainer 2026-12-31): cap 37.03 -> 37.06 KB, recorded minified 108,626 -> 108,969 B, measured 37,050 B brotli.
    // 2026-12-31 (PR #5863: a guess keeps the content it waits on behind an isPending check (F-1, F-7); lanes.ts laneSeams/loads, +49 B brotli, +86 B minified over main @ 8802fc5d8, CI size job of fdd8019b1; growth accepted by the maintainer 2026-12-31): cap 37.06 -> 37.11 KB, recorded minified 108,969 -> 109,055 B, measured 37,099 B brotli.
    // 2027-01-01 (PR #5867: content a guess waits for is rebuilt before it shows, not after (F-1, F-7); lanes.ts laneSeams, every-store bundle only, about +50 B brotli; measured locally over main @ 0ae98a423; growth accepted by the maintainer 2027-01-01): cap 37.11 -> 37.17 KB, recorded minified 109,055 -> 109,269 B, measured 37,155 B brotli.
    // 2027-01-01 (#5200: a store proxy read inside an open setter shows the last committed value until flush (F-10); the setter's draft still sees staged writes; measured locally over main @ df916827, +201 B brotli, +450 B minified): cap 37.17 -> 37.39 KB, recorded minified 109,269 -> 109,732 B, measured 37,378 B brotli.
    limit: "37.39 KB",
    // An Errored heals when the last reader that caught its error is disposed (#4373, #4384, 2026-10-28, re-recorded over next @ cbc0eebd): recorded minified 96,989 -> 97,047 B (+58 B minified over next's record), measured locally (linux) at 31,811 B brotli. Recorded minified = measured; CI re-bases.
    // Boundary readers keyed by the source they wait on (#4373), with enterLane's tail folded into one else-chain as an offset (-29 B on lane pages) (#4384, 2026-10-28, re-recorded over next @ 1b32ff2e): recorded minified 97,024 -> 97,045 B (+21 B minified over next's record), measured locally (linux) at 31,798 B brotli. Recorded minified = measured; CI re-bases.
    // latest() read inline and through a memo show the same screen (#4284 through a memo; a plain write beside an async memo), 2026-10-29, over next @ 7ebd4a32: recorded minified 97,045 -> 97,426 B (+240 B minified over next), measured locally (linux) at 31,976 B brotli (+109 B over next). A render effect a verdict memo's change re-runs reads as its verdict reader for that pass (`laneDirty`), a pass that read a staging before the frame had a transaction re-derives once as a verdict reader only if the frame parks, `latest()` of a first load in flight in a verdict lane is loading (also through an identity memo, a derived store and `isPending`), a lane's dissolution leaves such a load and the nodes pending on it uninitialized instead of committing `undefined`, a verdict lane born at a seam is judged at it, a pass born in a staged reader stays the frame's on a verdict-memo read (C4, #4010), a plain write beside `latest()` computes once (the seam re-derives a pre-transaction staged reader only if the frame parks), a verdict reader's plain read of a staging in a transaction only a `latest()` opened is the frame's read, so a memo of `latest()` computes once too (D-22; not a pass with no value yet, D-6), and an error stays the display while the memo it came through re-asks, a Loading fallback behind it included (D-39, async-gen 91501 #1831). recompute's CONFIG_VERDICT clear now sits behind the lane engine: -21 B minified on every floor. Correctness; the maintainer: "only flag me if brotli goes more than 20kb" (2026-10-29). Cap unchanged; recorded minified = measured.
    // 2026-11-19 (#5055: markRaw accepts a class; CI size head job 135428351139 on 8d9bf2b, over main @ 7f86b2d): recorded minified 106,661 -> 106,711 B, measured 35,368 B brotli; cap unchanged. Recorded minified = measured.
    capMinified: 109732,
    alias
  },
  {
    name: "app: CSR with Show/For/Loading/Errored/lazy",
    // Ratcheted 12 -> 11.95 KB after the hydration-phase seam trim
    // (isHydrationInProgress/onHydrationEnd moved from the sharedConfig
    // literal into enableHydration(), −100 B here, 11.72 KB measured) so
    // the win is locked in at the ~2% headroom convention.
    //
    // 2.0.0-rc: 11.95 -> 12.3 KB, measured at 12.06. Per-commit: flatten
    // promise-of-AsyncIterable (66accfb8, ~+110 B — handleAsync rides in
    // every async-capable bundle), #3006 (~+40 B), #3009 + lazy { export }
    // (#3011) ~+15 B combined. See the core-floor note for why the flatten
    // bytes don't dedupe away under brotli.
    //
    // Stage-3 batch (pre-release ratchet): 12.3 -> 12.8 KB, measured at
    // 12.53 — the signals-core bytes (see the core-floor note).
    //
    // #3122 eager iterator teardown (2026-08-31): 12.9 -> 12.92 KB,
    // measured at 12.911 — the core-floor teardown bytes (see that note).
    //
    // #3164 fold ruling (2026-08-31): 12.92 -> 12.94 KB, measured at 12.93
    // — the signals core-floor arm + asyncWrite wake (see those notes).
    //
    // Fold relocation pass (2026-09-01): 12.94 -> 12.95 KB, measured at
    // 12.948. The one counter-mover: this bundle never retained the
    // scheduler-resident ledger (nothing to shake), so it pays only the
    // hook call site's second argument plus brotli layout drift.
    //
    // Responsive image preloads (2026-09-01): 23 B SMALLER, measured at
    // 12.925 against 12.948. Brotli layout drift, not a real shrink — the
    // preceding identity commit measured byte-identical here. Ceiling left
    // where it is; ratchet it in a drift pass, not in a feature PR.
    path: "csr-app.js",
    //
    // Patch-channel removal (2026-09-02): 13.11 -> 12.97 KB, measured at
    // 12.93. The channel is deleted from next — regions own value delivery,
    // the unified-For design owns structure — reclaiming the insert $ll seam and core emission bytes.
    //
    // Responsive image preloads, as merged (#3183, 2026-09-05): 12.97 ->
    // 13.01 KB, CI measured 13.00 (over by 30 B). The 09-01 note above
    // predates the review round that added srcset URL-forgery rejection,
    // the canonicalization split and hasWidthDescriptor to client.ts —
    // those bytes land here, and this scenario was not ratcheted with the
    // hydrating ones. Ratchet on next so the branch is green again.
    // Contested-effect re-derivation (#3322, 2026-09-09): 13.01 -> 13.04 KB,
    // measured at 13.00. Core scheduler cost; see the core-floor note.
    // Effect ownership on finalize re-entry (#3319, 2026-09-09): 13.04 KB -> 13.08 KB,
    // measured at 13.048. Core scheduler cost; see the core-floor note.
    // mapArray SMALL-MOVE fast path (#3227, rebased 2026-09-10): 13.08 KB ->
    // 13.75 KB, measured at 13.70 on the rebased tree (+630 B over 13.07).
    // See the hydrating (no stores) note; same cost, every <For> scenario.
    //
    // Lane authority (#3335, #3334, #3330, #3331, A15 re-rule; ported from
    // #3347 onto `next` @ 4935c7dd, 2026-09-11): 13.74 -> 13.92 KB, measured
    // at 13921 B against `next`'s 13738 (+183 B) — the core seams (see the
    // core floor note)
    // and, where the app retains lanes, the engine they dispatch to.
    //
    // Conditional pending recovery (#3371, 2026-09-11): a memo that drops
    // a pending source and recovers to an unchanged value retires that
    // source from the dependents it orphaned (settlePendingSource takes a
    // `source`; retryReaches is core-retained as the alternate-path
    // guard). +191 B minified in the in-package floor (22,457 -> 22,648);
    // measured here at 13975 B against the 13.95 KB cap.
    // Second write while an async chain is in flight (#3373–#3376,
    // 2026-09-12): 14.00 -> 14.05 KB, measured at 14029 B against `next`'s
    // 13975 (+54 — the core seams and the collecting boundary).
    // Boundary reset ends the hold (#3375 ruling, 2026-09-12): 14.05 -> 14.15 KB,
    // measured at 14098 B against 14029 (+69); see the core floor note.
    // #3372/#3377 (2026-09-12): 14.15 -> 14.20 KB, measured at 14169 B against 14098
    // (+71); see the core floor note.
    // Held-input rules (#3408, #3410; 2026-09-14, on top of #3434): 14.20 ->
    // 14.25 KB, measured at 14245 B against `next`'s 14169 (+76) — `enterStagedRead` on read()'s value
    // selections and the deferred dependency trim; see the core floor note.
    // Effect arm of A30 (#3438, 2026-09-14): 14.25 -> 14.30 KB, measured at
    // 14251 B against `next`'s 14245 (+6); see the core floor note.
    // Born held (A29 creation-time form, #3451; 2026-09-15): 14.30 -> 14.45 KB,
    // measured at 14384 B against `next`'s 14257 (+127); the signals-core
    // bytes from the core floor note, nothing app-side.
    // #3459 Loading `on` reset collects its forwarded readers (2026-09-15):
    // 14.45 -> 14.5 KB, measured at 14.467 against next's 14.429 (+38 B):
    // the CollectionQueue reset walk over the live transactions' reporters
    // (`_holds` + the source harvest) in boundaries.ts, retained wherever
    // Loading is. Signals-only scenarios moved the other way (createStore
    // -62 B) — the new scheduler export shifts brotli layout, not a shrink.
    // A28 — writes visible at flush, read-side (2026-09-15): measured at 14,747 B
    // against `next` (+247 B); the signals core delta, see the core floor note.
    // Hold-consistency batch 2 (#3479, 2026-09-15): measured at 14,917 B; the signals
    // core delta, see the core floor note.
    // Client error hook (2026-09-16): 15.00 -> 15.15 KB, measured at 15,140 B rebased
    // over #3479–#3488. This scenario renders <Errored>, so it carries the hook
    // module (core/error-hooks.ts: the ambient registration, once-per-error,
    // the owner-label walk), retained by `createErrorBoundary`'s report —
    // ~+180 B; pay-for-use, the price of a boundary that can tell a monitor
    // what it caught. Scenarios without a boundary did not move (`render`'s
    // write of `onError` onto the root owner is the only prod-floor cost).
    // `_parent` reserved from property mangling (2026-09-16): 15.15 -> 15.20 KB,
    // measured at 15,181 B. It is the second cross-package owner field beside
    // `_name`: solid-js walks it on signals' owners (hydration's snapshot
    // root — which the prod build was mis-marking while it was mangled) and
    // the core walks it on solid-js's server owners (`ownerPath`,
    // `OBSERVE.exclude`). ~+40 B across the prod scenarios; the observe ones
    // moved by gzip noise or shrank.
    // Reporter liveness reads this pass's deps; a dropped dep retires the reporter
    // and wakes every parked transaction (fuzzer #3446 P1, spec O3, 2026-09-16):
    // 15,170 B before the #3496 rebase (+30 over its base); 0 B minified in
    // the signals floor (24,578 flat). Combined with `_parent` mangling:
    // 15,250 B; cap ratcheted to the measured output.
    // Shared read predicates (DESIGN-CONSOLIDATION move 3b step 1, 2026-09-17):
    // readerSeesCommitted / visibleOverride / one hasActiveOverride. Minified
    // signals: core +13 B, +createStore -38 B, full bundle -72 B; brotli on the
    // pure-signals fixtures -4 / -29 / -5 B. This scenario's esbuild bundle
    // measured at 15,251 B rebased over #3507, against `next`'s 15,238 (+13 B).
    // Move 3b, one implementation per rule (#3523, 2026-09-17), rebased over
    // #3518/#3522: readerSeesCommitted / visibleOverride (step 1, merged as
    // #3515), the store's node reads through it (step 2), recordStaleReplay
    // (step 3), A29 at the store's untracked paths (step 4), S7, one ownership
    // relation ownsHold (6b) and serve() — Rule 1's one slow selection (6c).
    // Core minified: +31 (replay helper) +1 (enterStagedRead null node) +44
    // (ownsHold, not inlined) +88 (serve wrapper/parameter/guard) = +164 B.
    // Five store/signal divergences fixed (posture-store-parity S4, S5, S7, S8;
    // S6 ruled and deferred); every paired matrix state row-identical.
    // Measured at 15,342 B (+42 over the rebased cap).
    // A write is a proposal (A34, #3494 / #3519 review, 2026-09-17): 15,461 B against
    // `next`'s 15,342 (+119 B). Core-retained: `batchJoins` (a held node's
    // mainline write records the join and schedules; drained inside flush's
    // try, the fast sync path defers to it), the adoption loop's no-proposal
    // drop (signals and writable memos, through commitPendingNode), a
    // kept-tail pending mark re-deriving its subscriber (A30), and
    // reporterBlocksSource following `_pendingSources` one hop.
    // Born held exempts boundaries; `on` is a key (#3540, 2026-09-18): 15,617 B
    // against `next`'s 15,492 (+125 B). Core: the same +46 B as the core
    // floor note. Boundaries: `on` is a tracked key computed (`keyComputed`:
    // a NotReadyError from the key is `ON_INIT`, a real error forwards up the
    // queue chain), read by the boundary's output pass and reset there
    // (`_reset`, moved out of `notify`); `_checkSources` keeps a born-held
    // source collected until the commit initializes it; the priming read is a
    // `spectate` (no dependency link, no transaction entry).
    // rc.10: on follows the frame (#3540): 15,686 B against `next`'s 15,637
    // (+49 B). Core: the drain move (core floor note). Boundaries: `_rearm`
    // collects from the live transactions' reporter registrations through
    // `reporterBlocksSource` (now exported) and swaps (`_swap(lane)`) —
    // staged into the frame, or committed and notified on the lane the
    // on-node ran under (`_rearmLane`, from `currentOptimisticLane`); the
    // source-settled predicate is `_settled` (shared with the DEV sweep,
    // whose stub and flag are the only DEV bytes left in prod). Solid:
    // `<Errored on>` is gone.
    // Sync supersede wakes parked transactions (#3577, 2026-09-22): 15.70 ->
    // 15.75 KB, measured at 15,725 B against `next`'s 15,686 (+39 B). One
    // `wakeParked()` call on recompute's #3181 sync-settle branch (~15 B
    // minified); the rest is brotli layout. The other scenarios stayed
    // within their caps.
    // A pending fallback's boundary is judged before the verdict (#3540,
    // 2026-09-22): 15.75 -> 15.80 KB, measured at 15,764 B against `next`'s
    // 15,725 (+39 B), rebased over #3577 — the same core walk and boundaries
    // `_judgeHeld` / `_output` as the hydrating note.
    // Chrome performance tracks (2026-09-22): 15.70 -> 15.80 KB, measured at
    // 15,733 B against `next`'s 15,686 (+47 B), the minified bundle
    // structurally identical (same byte count; identifier-normalised diff
    // empty) — esbuild's name assignment under brotli, see the hydrating
    // note. The signals-only prod scenarios are byte-identical.
    // Rebased over #3586 and #3555 (2026-09-22): 15.80 -> 15.85 KB, measured
    // at 15,815 B against `next`'s 15,764 (+51 B). Re-verified: the minified
    // bundles are 44,649 B on both sides and differ only in which short name
    // esbuild assigns where; the same brotli noise as above, now on top of
    // the upstream bytes, which those PRs left 36 B under this cap.
    // A held derivation is not a proposal (#3612, 2026-09-23): 15.85 -> 15.90
    // KB, measured at 15,854 B against `next`'s 15,780 (+74 B; 4 B over the
    // cap). The signals core's `heldDerivation` / `rederiveHeld` behind
    // `setMemo` (+150 B minified, see the core floor note). 0 B in solid and
    // web.
    // Stage 8 Phase A live transport (#3653, 2026-09-25): 15.90 -> 15.92
    // KB, measured at 15,907 B against `next`'s 15,885 (+22 B; 7 B over the
    // cap). The signals core's `captureWriteSnapshot` arm (+120 B minified,
    // see the core floor note) and nothing else: the 1,302 B of solid.js
    // `render` retains and all of web.js are byte-identical.
    // A lane frame is the run's (#3662, 2026-09-26): 15.92 -> 15.99 KB,
    // measured at 15,967 B against `next`'s 15,866 (+101 B). Core-retained ripple of the
    // lane-frame sites — see the core floor note.
    // Async dynamic() serializes and adopts (#3671, 2026-09-26): 15.99 ->
    // 16.04 KB, measured at 16,025 B against `next`'s 15,967 (+58 B; 35 B
    // over the cap). Brotli layout drift, not retained bytes: this scenario
    // never imports `dynamic` (no `dynamic-flight` / `component-binding`
    // text in the bundle), the minified bundle is 45,297 B on both sides,
    // and the diff is which short name esbuild assigns where — web.js's
    // `dynamic` grew, so the module-level name order shifted under it. The
    // same noise as the 09-22 note above.
    // Index-mode mapArray publishes the optimistic frame (F1, #3682,
    // 2026-09-27): 16.04 -> 16.05 KB, measured at 16,040 B against `next`
    // (d0ad11cb5)'s 16,009 (+31 B; +53 B minified): `mapArray`'s per-pass
    // pick of the slot writer (`_landOnOverride` while a lane is live,
    // `setSignal` otherwise) at the top of the update pass. No engine here;
    // core floor 0 B. Measured -19 B against the pre-#3684 `next` on the same
    // code — the mangler's name reorder in map.js (see the createStore note).
    // Bundler switch, esbuild -> Rolldown 1.2.11 (2026-09-26): 16025 -> 14871 B
    // on the same artifacts (next @ cad2ce724); cap re-based to 14.88 KB, measured
    // rounded up to the next 0.01 kB. Deltas across this line are not comparable.
    // Rebased onto `next` @ ee49b3eee (2026-09-28): 14871 -> 14909 B (+38 B) — the
    // three signals fixes that landed since the switch was measured (#3678 F3/F5,
    // #3684 F6, #3682 F1; the esbuild notes above record them), now Rolldown-measured;
    // cap 14.91 KB, measured rounded up to the next 0.01 kB.
    // lazy() via createComponent (#3675, 2026-09-28): 14.91 -> 14.94 KB, measured
    // at 14,933 B against `next` @ fe1eb684f's 14,909 (+24 B; +38 B minified).
    // Same `lazy()` change as the hydrating note: the `createComponent` call
    // plus `props || {}` in place of a bare `untrack`.
    // Memo lane passes park a lane frame (#3698, 2026-09-28): cap unchanged at
    // 14.94 KB, measured at 14,938 B against `next` @ f1b07761f's 14,933 (+5 B;
    // -3 B minified). Same parking-gate change as the hydrating note; brotli
    // layout over the shifted stream.
    // Lowered (#3774, 2026-10-04): 14.94 -> 12.82 KB, measured at 12.81 KB by CI
    // at 22c3d3e14 — the hold model (L2): the signals core rebuilt from its
    // rulings. Lowering is the ratchet; raise only with a Size-Exception.
    // Size-Exception (fuzz Batch A, #3801, 2026-10-05): 12.82 -> 12.86 KB,
    // measured at 12,847 B by CI against `next` @ b0bad0267's 12,815
    // (+32 B; 27 B over the cap; +56 B minified) — fuzz Batch A
    // F3/F4/F9/F10-11/F13 (+56 B minified batch on the core floor: landing
    // re-judge +11, blockedBy errored tail +16, verdict settle +16, born-held
    // lane re-stage +13, verdict pull +1). Cap set at measured + 10 B rounded
    // up to 0.01 KB. Accepted by the maintainer (2026-10-05). The cap is
    // frozen again at 12.86 KB.
    // Ratchet (2026-10-06, seed, next @ fff1615ee, Size run 37443080193): cap
    // unchanged at 12.86 KB, recorded minified 36,568 B (first record);
    // CI-measured at 12,905 B (36,568 B minified). Lower only: cap at measured
    // + 10 B rounded up to 0.01 KB; recorded minified never raised.
    // Size-Exception (first-pass lane seating, #3869 — #3835/#3851,
    // 2026-10-07): 12.86 KB -> 12.88 KB, measured at 12,866 B by CI (Size run
    // 37642512669) against `next` @ 53ef0e69e's 12,890 (-24 B; 6 B over the
    // cap; +33 B minified, 36,584 -> 36,617; recorded 36,568 -> 36,617) — the
    // signals core: a first pass seated in its creator's guess lane, the
    // verdict-lane filter, lane work over a pending flight entering (#3843), a
    // verdict lane's mount born held for a staged read, and verdict-lane
    // stagedReaders. Cap set at measured + 10 B rounded up to 0.01 KB.
    // Accepted by the maintainer 2026-10-07.
    // Size-Exception (a new async memo created over a hold lands its first
    // answer into it, #3800, 2026-10-07): 12.88 KB -> 12.96 KB, measured at
    // 12,945 B by CI (Size run 37684843282) against `next` @ dafad1db3's 12,863
    // (+82 B; 65 B over the cap; +139 B minified, 36,616 -> 36,755; recorded
    // 36,617 -> 36,755) — the signals core: a pending first pass records the
    // transaction it was born into (`_bornIn`), and its first landing stages
    // into it while it is live (`liveTx`, `holdNode`). Cap set at measured + 10
    // B rounded up to 0.01 KB. Accepted by the maintainer 2026-10-07 on the
    // condition hello world stays under 10 KB.
    // #3928 merged with next @ 617d19511 (2026-10-09): measured at 12,976 B
    // (36,793 B minified). Cap set to that brotli, not above it.
    // Size-Exception (a boundary's fallback is instantiated once per show,
    // #3991, 2026-10-12): 12.976 KB -> 13.03 KB, measured locally at 13,020 B
    // against `next`'s 12,946 (+74 B; +186 B minified, 36,746 -> 36,932) —
    // boundaries.ts: the fallback is built in a computed of its own beside
    // the output and kept across the output's re-derives while it shows
    // (`_fb`), disposed by a queued run once the content that replaces it is
    // on screen. Cap set at measured + 10 B rounded up to 0.01 KB. Accepted
    // by the maintainer 2026-10-12.
    // Size-Exception (a Show branch mounted by a held write reads its own
    // transaction, #4010, 2026-10-13): 13.03 -> 13.07 KB, measured at 13,051 B
    // against `next` @ be845cb9's 13,005 (+46 B; 21 B over the cap; +89 B
    // minified) — the signals core: `holdFrame` tags a held frame's members
    // (CONFIG_HELD_FRAME) so `recompute`, `frameRead` and `stagedScreen` serve
    // them their transaction instead of the committed screen. Cap set at
    // measured + 10 B rounded up to 0.01 KB. Accepted by the maintainer
    // 2026-10-13.
    // Size-Exception (a re-armed boundary owns content another hold staged,
    // D-14/D-16/U-9, #4059, 2026-10-14): 13.07 -> 13.20 KB, CI measured
    // 13,181 B against `next` @ c818604's 13,041 (+140 B; 111 B over the
    // cap; +416 B minified) — the signals boundaries: `arm` records what an
    // earlier hold staged under a re-armed boundary (`heldUnder`), `_fresh`
    // keeps a pass under it the boundary's, and the seam folds a re-arm
    // whose own flush joins that hold back into it. Cap set at measured +
    // 10 B rounded up to 0.01 KB. Accepted by the maintainer 2026-10-14
    // (the floors unchanged, 0 B minified).
    // Size-Exception (a held error waits for its frame, D-41, #4085, 2026-10-15):
    // 13.20 -> 13.36 KB, measured locally at 13348 B against `next` @
    // 4a1ed17's 13194 (+154 B; +439 B minified, 37361 ->
    // 37800) — the signals core: an error a held node finds is staged like a
    // value and published at its frame's commit, a shown error stays the
    // display through its retry, `latest` throws a staged error. Cap set at
    // measured + 10 B rounded up to 0.01 KB. Accepted by the maintainer
    // 2026-10-15 (golf first, then raise by what is left).
    // Ratchet (2026-10-15): 13.36 KB -> 12.87 KB, recorded minified 37,800 ->
    // 36,256 B; measured locally (linux) at 12,857 B (36,256 B minified). Lower
    // only: cap at measured + 10 B rounded up to 0.01 KB; recorded minified
    // never raised.
    // mapArray window-staged commit (perf, #4114, 2026-10-16, merged over next @ dbc5d0005 after #4104's ratchet and #4108's observe raises): 12.87 -> 13.14 KB, measured at 13,122 B brotli / 36,900 B minified (+252 B brotli over the cap, +644 B minified over the recorded size): updateKeyedMap stages only the changed window, commits its bookkeeping arrays in place and takes a Map-free pure-removal path. Local measurement; CI's bytes re-base this cap.
    // Stale staged error cleared on re-run (#4109, 2026-10-19, over next @ fda29a4c): 13.14 KB -> 13.19 KB, measured in CI at 13,173 B brotli / 36,948 B minified (+35 B minified over next): a re-run pass drops an earlier pass's staged error before it computes, so a recompute that no longer throws does not publish the old one. Correctness; Size-Exception accepted by the maintainer (2026-10-19). Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Lazy memo read through a rebuilt child memo (#4142, 2026-10-19, over next @ a9b9f9e4, accepted by the maintainer): 13.19 -> 13.24 KB, recorded minified 36,948 -> 37,060 B, measured locally (linux) at 13,226 B brotli / 37,060 B minified (+112 B minified over the recorded size): a disposal during a pending pass defers releasing lazy memos until the pass ends, so a memo the rebuilt child reads again is not released and re-run. Correctness; CI re-bases.
    // Every comparator call guarded, default comparators on a fast path (#4111, 2026-10-20, over next @ 6371b910): cap 13.24 KB unchanged, recorded minified 37,060 -> 37,087 B (+27 B), measured in CI at 13,217 B brotli. `isSame` is the one guarded comparator call (a NotReady read is a change, any other throw goes to the node's boundary, A3), with `isEqual` on a fast path so the propagation benches keep next's speed. Size-Exception accepted by the maintainer (2026-10-19). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // Writable memo write clears its error without a torn read (#4110, 2026-10-20, over next @ 7014aca4, accepted by the maintainer): 13.24 -> 13.28 KB, recorded minified 37,087 -> 37,147 B, measured locally (linux) at 13,264 B brotli / 37,147 B minified (+60 B minified over the recorded size), which includes #4163's +9 B merged without re-recording: a write to an errored writable memo recovers it at commit and keeps the error shown until then, and clears an error a pass staged under the same hold. Correctness; matches CI's numbers.
    // Verdict-mount lane provenance for nested first passes (#4166, 2026-10-20, over next @ 5a4b2e85): cap 13.28 KB unchanged, recorded minified 37,147 -> 37,113 B (-34 B), measured in CI at 13,249 B brotli. A module-local laneRoot carries the mount's lane through nested first passes, gated on the lane engine, so bundles without it shrink. Size-Exception accepted by the maintainer (2026-10-20). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // Throwing cleanups no longer abort teardown (#4213, 2026-10-21, over next @ a2a5b6f8): 13.28 KB -> 13.33 KB, recorded minified 37,113 -> 37,252 B (+139 B), measured in CI at 13,312 B brotli. Every onCleanup and effect cleanup runs when one throws; the first error is rethrown by a root's dispose() or at the end of the flush. Size-Exception accepted by the maintainer (2026-10-21). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // Keyed optimistic guess folds a correction (D-34, #4210, 2026-10-21, accepted by the maintainer 2026-10-22, re-measured over next @ db8241ce): cap 13.33 KB and recorded minified 37,252 B unchanged: +0 B minified here, measured locally (linux) at 13,316 B brotli.
    // Off-screen fallback disposed in the pass that picks content (#4282 / #4268, 2026-10-26, over next @ fbd375d1): 13.33 KB -> 13.40 KB, recorded minified 37,252 -> 37,207 B (-45 B; +24 B over next), measured in CI at 13,387 B brotli. A re-armed Loading disposes a fallback its committed output does not show in that pass, so the fallback's pending render effects stop holding the frame. Size-Exception accepted by the maintainer (2026-10-26). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // A frame node re-run outside its hold re-derives the readers of the staging it replaces (#4378, 2026-10-28, over next @ b68942ca): cap unchanged, recorded minified 37,207 B unchanged, measured locally (linux) at 13,414 B brotli / 36,948 B minified (+16 B minified over next). A held boundary output, and the boundary trees and outputs above it, re-run outside the hold published the committed fallback back unchanged, so their readers kept the hold's stale run of the content and the landing applied it: an empty hole. The re-derive sits in recompute's mainline-publish arm, the one place every frame node drops a staging. Correctness.
    // Batch re-record (2026-10-29, over next @ 3b7ea81c): 13.40 -> 13.53 KB, recorded minified 37,207 -> 37,276 B (+69 B), measured in CI at 13,519 B brotli. Growth is the 2026-10-29 bug-fix batch (#4401, #4397, #4383, #4393, #4406); the maintainer asked for one re-record on next after it (2026-10-29). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // Ratchet (2026-10-29, next @ 5d57e12, after the 2026-10-29 afternoon batch
    // (#4418, #4414)): 13.53 KB -> 13.43 KB, recorded minified 37,276 -> 37,014
    // B; CI-measured at 13,416 B (37,014 B minified). Lower only: cap at
    // measured + 10 B rounded up to 0.01 KB; recorded minified never raised.
    // Batch re-record (2026-10-30, next @ 32163a9, size job 123956613767): cap unchanged, recorded minified 37,014 -> 37,015 B, measured in CI at 13,423 B brotli. Growth is the 2026-10-30 merges (#4424, #4436, #4416, #4442); #4416's truncation sweep is the +19 B minified on the hydrating scenarios. Cap at measured + 10 B rounded up to 0.01 KB where over; recorded minified = measured.
    // A tick whose writes net to the committed value pends no errored re-run (D-8, async-gen rerun on 5e68925c) (2026-10-30, over next @ 7135a77a): 13.43 -> 13.47 KB, recorded minified 37,015 -> 37,028 B (+13 B), measured locally (linux) at 13,451 B brotli. A signal read whose staging equals its committed value is not a read of the frame's future (`read`): +13 B minified, the rest brotli layout. Correctness. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Batch re-record (2026-10-31, over next @ 3a73a36: #4529, #4533, #4494, #4534, #4532): cap unchanged at 13.47 KB, recorded minified 37,028 -> 37,047 B (+19 B), measured locally (linux) at 13,460 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-01, over next @ 689347f, size job 124769765997 on #4563's head, whose non-test code is next's; batch #4546, #4563, test-only #4571): 13.47 KB -> 13.52 KB, recorded minified 37,047 -> 36,889 B (-158 B), measured at 13,506 B brotli. Minified shrank; the brotli over the old cap is mangle layout. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-01, over next @ 39f951b: #4549, #4551, #4550, #4578; #4549's observe/attribution growth approved by the maintainer by merge, #4578 accepted at review): cap unchanged at 13.52 KB, recorded minified 36,889 -> 36,907 B (+18 B), measured at 13,498 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-01, over next @ 77be406, size job 124886513372: #4582, #4583, #4586, #4572, #4567, #4585, #4581): cap unchanged at 13.52 KB, recorded minified 36,907 -> 36,909 B (+2 B), measured at 13,484 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-02, over next @ a56b10b, size job 125156290178: #4596, #4601, #4602, #4603, #4608): 13.52 KB -> 13.56 KB, recorded minified 36,909 -> 36,956 B (+47 B), measured at 13,543 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-02, over next @ 97e1826, size job 125171473550: #4611): 13.56 KB -> 13.57 KB, recorded minified 36,956 -> 37,100 B (+144 B), measured at 13,553 B brotli. #4611's growth was accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-02, over next @ f8080f3, size job 125582643125: #4620, #4621, #4604, #4630): cap unchanged at 13.57 KB, recorded minified 37,100 -> 37,143 B (+43 B), measured at 13,557 B brotli. #4620 and #4621 were accepted by the maintainer; #4604 and #4630 are size-neutral on the gated rows. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-03, over next @ 885b99b, size job 125684994005: #4633, #4634, #4637): 13.57 KB -> 13.64 KB, recorded minified 37,143 -> 37,303 B (+160 B), measured at 13,627 B brotli. #4633, #4634 and #4637 were accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-03, over next @ 6e569c7, size job 125766182293: #4639, #4641): 13.64 KB -> 13.65 KB, recorded minified 37,303 -> 37,377 B (+74 B), measured at 13,631 B brotli. #4639 and #4641 were accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-03, over next @ ccfc7ea, size job 125848841075: #4653, #4655, #4657, #4659): 13.65 KB -> 13.73 KB, recorded minified 37,377 -> 37,563 B (+186 B), measured at 13,714 B brotli. The growth of #4653, #4655 and #4659 was accepted by the maintainer; #4657 and #4654 are size-neutral on the gated rows. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-10, over next @ b3731b0, size job 129684675089: #4734, #4735): 13.73 KB -> 13.77 KB, recorded minified 37,563 -> 37,611 B (+48 B), measured at 13,754 B brotli. #4734 (+29 B minified wherever mapArray is bundled) and #4735 (+46 B minified wherever the web runtime is bundled) were accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // 2026-11-16 (#4908, Milo's lean.test.ts repros: sync glitches S0-S4, netted ticks, held user effects, T1/E1/K1; over next @ 221b5f9, measured locally with the native compiler, which matched CI's size check to the byte on this branch): 13.77 KB -> 13.81 KB, recorded minified unchanged at 37,611 B (measured 37,440 B), measured at 13,795 B brotli. Growth accepted by the maintainer (2026-11-16). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // 2026-11-16 (#4926: an error boundary whose fallback was never on screen (the loading boundary above it fresh, or behind an error fallback) lets a pending through to that boundary instead of keeping its stale error; over next @ 93fa11a, measured locally): 13.81 KB -> 13.84 KB, recorded minified unchanged at 37,611 B (measured 37,593 B, +41 B), measured at 13,827 B brotli (+39 B, mostly layout: +40 B minified on every boundary page). Regression fix for #4908. Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // 2026-11-18 (#5011, #5017 from #5013: a delegated container's capture listener clears the event-owner mark so a re-dispatched Event runs its handlers again; +89 B minified on every bundle with delegation; CI Size run 44281451857, over main @ e57fc3f): cap 13.84 KB -> 13.86 KB, recorded minified 37,611 -> 37,620 B, measured at 13,847 B brotli. Growth accepted by the maintainer (2026-11-18: "We shouldn't block a good pr on size").
    // 2026-12-19 (#5162: a first load under an open action waits for the commit while a render effect outside its boundary still shows the frame before the write (F-1, F-4); boundaries.ts shownOutside, carries #5227; Loading bundles only; growth accepted by the maintainer 2026-12-19, PR #5477): cap 13.86 -> 13.97 KB, recorded minified 37,620 -> 37,957 B, measured 13,960 B brotli.
    // 2026-12-21 (#5523 for #5517/#5519: an Errored keeps its fallback while the reader's source still shows the error (D-41), a Loading while a reader's first run is held (F-4, F-7); +30 B minified on every boundary bundle, brotli mostly layout; CI size head job 157103934420 on 7d2827d, over main @ 3ac4e7b; growth accepted by the maintainer 2026-12-21): cap 13.97 -> 13.99 KB, recorded minified 37,957 -> 37,987 B, measured 13,978 B brotli.
    // 2026-12-25 (batch for #5633-#5639, #5651, #5652: optimistic updates beside held changes, refreshes and errors (#5641-#5647, #5654) and a held error kept past `equals` (#5655, the only one outside the optimistic code, +16 B minified); all nine merged over main @ 9f98d758a, +41 B brotli, +16 B minified; the rest is drift of earlier merges; growth accepted by the maintainer 2026-12-25): cap 13.99 -> 14.03 KB, recorded minified 37,987 -> 37,980 B, measured 14,017 B brotli.
    limit: "14.03 KB",
    capMinified: 37980,
    alias
  },
  {
    name: "app: CSR, observe tier (same app on the `observe` artifacts)",
    // The CSR scenario resolved through the `observe` condition. The delta
    // against the prod CSR scenario is the tier's retained cost.
    //
    // Introduction (2026-09-08): 14.20 KB measured against prod CSR's 12.91
    // — +1.29 KB. That is the wiring itself: ~40 null-checked hook call
    // sites, `_name` labels on owners and computations, live edge counters
    // with the two always-on graph-size warnings (HUGE_FAN_OUT/IN text
    // included), the diagnostics channel (subscribe/capture/emit/ownerPath),
    // the interaction frame, and solid-js's per-component labelled root.
    // An earlier draft of the tier measured 23.79 KB because the engine was
    // referenced statically from `OBSERVE.attribution`; it now lives behind
    // `@solidjs/signals/attribution` and is charged by the scenario below.
    path: "csr-app.js",
    // Effect ownership on finalize re-entry (#3319, 2026-09-09): 14.30 KB -> 14.34 KB,
    // measured at 14.302. Core scheduler cost; see the core-floor note.
    // Observe node shapes (#3324, 2026-09-09): 14.34 -> 14.40 KB, measured
    // at 14.332 (was 14.284 before the PR, on the post-golf next). Observe
    // now carries a second literal per node factory — prod's plus its
    // `_name`/`_owner` slot — instead of a post-construction write, so the
    // tier's node shapes stop transitioning (creation tests 2-3x under
    // polymorphic load as shipped, at parity after). Prod is byte-identical;
    // this scenario alone pays the duplicated literal bodies. Headroom
    // restored: the +48 B left 8 B under the old ratchet.
    //
    // Navigation origin frame (2026-09-09): 14.40 -> 14.44 KB, measured at
    // 14.36 on top of #3324. `OBSERVE.attribution.withOrigin` (the
    // router-agnostic navigation seam, a twin of withInteraction) and the
    // `flushEnd` hook site after flush()'s drain loop. Observe-only: prod
    // folds both out.
    // mapArray SMALL-MOVE fast path (#3227, rebased 2026-09-10): 14.44 KB ->
    // 15.04 KB, measured at 14.99 on the rebased tree (+610 B over 14.38).
    // See the hydrating (no stores) note; same cost, every <For> scenario.
    //
    // Excluded owners (2026-09-10): measured at 14.43 on top of 14.38, still
    // under the ratchet. `OBSERVE.exclude`/`isExcluded` (the observer's own
    // subtree) and the owner-chain check in emitDiagnostic. Observe-only.
    //
    // Shape freeze (#3349, rebased 2026-09-10): 15.04 -> 15.08 KB, measured
    // at 15.03 on the rebased tree (+40 B over #3227's 14.99). No code this
    // scenario ships changed beyond exclude/isExcluded; dropping
    // `NavigationRef.until` from the engine (not bundled here) shifted the
    // build-wide property-mangler map, renaming one core slot in the shared
    // chunks, and the new name compresses worse. Mangler noise, not cost —
    // the pre-mangle bundle is byte-identical.
    //
    // Lane authority (#3335, #3334, #3330, #3331, A15 re-rule; ported from
    // #3347 onto `next` @ 4935c7dd, 2026-09-11): 15.04 -> 15.27 KB, measured
    // at 15269 B against `next`'s 15037 (+232 B) — the core seams (see the
    // core floor note)
    // and, where the app retains lanes, the engine they dispatch to.
    //
    // Conditional pending recovery (#3371, 2026-09-11): a memo that drops
    // a pending source and recovers to an unchanged value retires that
    // source from the dependents it orphaned (settlePendingSource takes a
    // `source`; retryReaches is core-retained as the alternate-path
    // guard). +191 B minified in the in-package floor (22,457 -> 22,648);
    // measured here at 15371 B against the 15.30 KB cap.
    // Second write while an async chain is in flight (#3373–#3376,
    // 2026-09-12): 15.40 -> 15.45 KB, measured at 15410 B against `next`'s
    // 15371 (+39 — the core seams and the collecting boundary).
    // Boundary reset ends the hold (#3375 ruling, 2026-09-12): 15.45 -> 15.50 KB,
    // measured at 15465 B against 15410 (+55); see the core floor note.
    // #3372/#3377 (2026-09-12): 15.50 -> 15.55 KB, measured at 15511 B against 15465
    // (+46); see the core floor note.
    //
    // Server observe slot (#3398, 2026-09-12): `OBSERVE.server` — the empty
    // object the server runtime populates (invocation channel, trace
    // provider). One literal property on the observe object, inert on the
    // client by design. Measured at 15501 B against 15485 without the slot
    // on the same `next` (+16), within the 15.55 KB cap. Observe-only.
    // Held children (#3404, 2026-09-13): 15.55 -> 15.60 KB, measured at
    // 15562 B on the merge with `next`; see the createStore note.
    // Held-input rules (#3408, #3410; 2026-09-14, on top of #3434): 15.60 ->
    // 15.65 KB, measured at 15630 B against `next` (#3434 head) — `enterStagedRead` on read()'s value
    // selections and the deferred dependency trim; see the core floor note.
    // Overlapping flights (#3443, #3444; 2026-09-14, on top of #3442): 15.65 ->
    // 15.70 KB, measured at 15681 B — pending propagation onto a held memo enters
    // its transaction, and a lane-dirtied zombie runs instead of being
    // cancelled (+54 B minified in the in-package floor); see the core floor note.
    // Born held (A29 creation-time form, #3451; 2026-09-15): 15.70 -> 15.90 KB,
    // measured at 15811 B against `next`'s 15679 (+132); the signals-core
    // bytes from the core floor note, nothing app-side.
    // Records channel (#3472, 2026-09-15): 15.90 -> 16.05 KB, measured at
    // 16027 B against `next`'s 15811 (+216). `OBSERVE.records` — the one
    // channel every runtime record rides (subscribe/observed/emit, one Map of
    // listener sets, registered on globalThis) — and the attribution slot's
    // `currentOrigin` query with the installed engine's globalThis
    // registration. Observe-only by construction: the prod scenarios above
    // did not move, and the frames prod scenario below folds its emitters.
    // A28 — writes visible at flush, read-side (2026-09-15): measured at 16311 B
    // on top of #3472 (+233 B); the signals core delta, see the core floor note.
    // Hold-consistency batch 2 (#3479, 2026-09-15): measured at 16,453 B; the signals
    // core delta, see the core floor note.
    // Client error hook (2026-09-16): 16.55 -> 16.70 KB, measured at 16,688 B rebased
    // over #3479–#3488. This scenario renders <Errored>, so it carries the hook
    // module (core/error-hooks.ts: the ambient registration, once-per-error,
    // the owner-label walk), retained by `createErrorBoundary`'s report —
    // ~+170 B; pay-for-use, the price of a boundary that can tell a monitor
    // what it caught. Scenarios without a boundary did not move (`render`'s
    // write of `onError` onto the root owner is the only prod-floor cost).
    // Reporter liveness reads this pass's deps; a dropped dep retires the reporter
    // and wakes every parked transaction (fuzzer #3446 P1, spec O3, 2026-09-16):
    // 16,730 B (+40 over base); 0 B minified in the signals floor (24,578 flat).
    // One `unflushed` for signal and store (spec O4, 2026-09-16): 16,770 B (+20 over
    // the cap); CONFIG_ADOPTED_UNFLUSHED set at adoption, cleared by the carrying
    // flush; +56 B minified in the signals floor (25,193 -> 25,249).
    // Error hook thrower/boundary paths (2026-09-17): 16.80 -> 16.85 KB,
    // measured at 16,804 B rebased over #3515, against `next`'s 16,752 (+52 B).
    // A write is a proposal (A34, #3494 / #3519 review, 2026-09-17): 16,937 B against
    // `next`'s 16,846 (+91 B). Core-retained: `batchJoins` (a held node's
    // mainline write records the join and schedules; drained inside flush's
    // try, the fast sync path defers to it), the adoption loop's no-proposal
    // drop (signals and writable memos, through commitPendingNode), a
    // kept-tail pending mark re-deriving its subscriber (A30), and
    // reporterBlocksSource following `_pendingSources` one hop.
    // Born held exempts boundaries; `on` is a key (#3540, 2026-09-18): 17,090 B
    // against `next`'s 16,965 (+125 B). Core: the same +46 B as the core
    // floor note. Boundaries: `on` is a tracked key computed (`keyComputed`:
    // a NotReadyError from the key is `ON_INIT`, a real error forwards up the
    // queue chain), read by the boundary's output pass and reset there
    // (`_reset`, moved out of `notify`); `_checkSources` keeps a born-held
    // source collected until the commit initializes it; the priming read is a
    // `spectate`. Observe: the boundaryFallback attribution call moved with
    // the reset.
    // rc.10: on follows the frame (#3540): 17,247 B against `next`'s 17,127
    // (+120 B) — the CSR note's core + boundaries + solid deltas; observe:
    // the boundaryFallback attribution call moved into `_swap`.
    // A pending fallback's boundary is judged before the verdict (#3540,
    // 2026-09-22): 17.30 -> 17.35 KB, measured at 17,311 B against `next`'s
    // 17,230 (+81 B), rebased over #3577 — the CSR note's core walk and
    // boundaries `_judgeHeld` / `_output` (+39 B there); no observe-gated
    // bytes added (the boundaryFallback call site is untouched), the rest is
    // brotli layout over the tier's wiring.
    // Chrome performance tracks, Stages 0–4 (2026-09-22): 17.30 -> 17.40 KB,
    // measured at 17,330 B against `next`'s 17,247 (+83 B). The tier's
    // share of the tracks work: the `flushStart` hook site beside `flushEnd`,
    // `effectRunStart/End` moved from `__DEV__` to `__OBSERVE__` (the
    // effect-callback record), `_name`s on the flow controls' internal nodes
    // (`children`, `boundary`, `value`, `reveal order`, `conditions`) and on
    // compiled binding effects (`span.textContent`, and `div.spread` /
    // `div.children` through web's `spreadName`), and the store's declared
    // name on its property nodes (`nameStore`/`storeLabel`). Prod: the
    // signals-only scenarios and frames byte-identical; the app scenarios
    // structurally identical (see the hydrating and CSR notes).
    // Fallback records time the display, not the swap (#3575 rebase): 17,402 B
    // (+72 B) — the two boundaryFallback show sites pass the transaction the
    // swap is staged in (`activeTransition`, or null for a lane swap).
    // Inherited from `next` (#3606, recorded 2026-09-23 while landing #3600):
    // 17.45 -> 17.50 KB, measured at 17,455 B on `next` at ed60f054a (17.43
    // KB at #3605's a10d33ba3) and 17,455 with #3600 on top (0 B from
    // #3600). #3606's `runDisposal`
    // detach-before-run in the signals core landed over #3605 without a
    // bump (its PR CI ran on the pre-#3605 base) and left this scenario 5 B
    // over. Prod CSR is 15,819, byte-identical either way.
    // Recovery record (#3623, 2026-09-23): 17.50 -> 17.55 KB, measured at
    // 17,514 B against `next`'s 17,487 at c1b68d9d4 (+27 B). The client
    // hydration runtime's `recover()` — the `s === 2` and `waitAndResume`
    // rejection paths emit a `"recovery"` record ({ id, at, waitedMs,
    // renderMs }) when `OBSERVE.records.observed("recovery")` — and its
    // `registeredAt` stamp, both selected only under `IS_OBSERVE`. Prod
    // hydrating (21,055), hydrating + stores (31,350) and CSR (15,854) are
    // byte-identical to `next`; the engine scenario below moved -15 B of
    // layout. (#3604 had already brought this scenario to 17,487 against
    // the old 17.50 KB cap, 13 B under.)
    // GRAPH_GROWTH root registry (2026-09-23): 17.5 -> 17.65 KB, measured at
    // 17,613 B against 17,412 on next (+165 B of registry, the rest mangler
    // drift from the engine's property usage). `createOwner` with no parent
    // registers the root in a WeakRef Set reaped by a FinalizationRegistry,
    // and its disposal unregisters it; `liveRootOwners()` hands them to the
    // engine's walk. Nothing per node — the alternative, a live counter,
    // would have been an increment on every creation and disposal. Prod CSR
    // is 15,821, byte-identical either way (the bodies fold to a return).
    // GRAPH_GROWTH (2026-09-23, rebased): measured on a full build against next.
    // Tier 17.5 -> 17.65 KB at 17,570 B: the root registry — createOwner with no
    // parent adds a WeakRef to a Set reaped by a FinalizationRegistry, disposal
    // removes it; liveRootOwners() hands them to the engine's walk. Nothing per
    // node; prod byte-identical (the bodies fold to a return). Engine 29.05 ->
    // 30.00 KB at 29,927 B (+928 B over 28,999): the walk (graphSize: the owner tree,
    // then the reactive graph it reaches through deps and subs, with a Set of the met
    // nodes), the graph record at navigation settle, the per-route size history judged
    // series by series, the option and its merge, and the finding's three leak shapes.
    // CONFIG_PLUMBING (2026-09-24): 17.65 -> 17.70 KB, measured at 17,670 B
    // against 17,618 on next (+52 B). The observe `computed()` literal reads
    // one more option (`_plumbing`) into a config bit and withholds `_name`
    // for it — the solid-js/refresh HMR memo, so it is no owner-path segment
    // and the engine records nothing about it (`excludedNode` reads the bit).
    // Prod literal untouched; prod scenarios byte-identical.
    // Zombies of a committing owner do not rerun before the commit (#3546,
    // 2026-09-24, rebased over #3633): no cap change, measured at 17,677 B
    // against `next`'s 17,670 at 974506c12 (+7 B; +34 B over the pre-#3633
    // base, 17,618 -> 17,652, which was 2 B over the old 17.65 KB cap). The
    // ambient flush with parked transactions commits its pending nodes
    // before running the zombie queue — one `commitPendingNodes()` call and
    // a block, no observe-gated bytes. Brotli layout, not code: the same
    // source diff is -21 B on the signals floor (9,792 -> 9,771) and -11 B
    // on prod CSR (15,854 -> 15,843).
    // One records channel (2026-09-24): 17.70 -> 17.75 KB, measured at
    // 17,699 B against `next`'s 17,677 at dcca7d46e (+22 B, 1 B under the
    // old cap). The channel's listener lists went from a Set copied per emit
    // to copy-on-write arrays (`includes` + spread on subscribe, `filter` on
    // unsubscribe, an entry deleted when empty) so `emit` allocates nothing,
    // and `diagnostics.emit` hands each listener the subject as a second
    // argument in place of the removed `OBSERVE.subjectOf` lookup. Observe
    // only; prod scenarios byte-identical.
    // Stage 8 Phase A live transport (#3653, 2026-09-25): cap unchanged at
    // 17.75 KB, measured at 17,737 B against `next`'s 17,684 (+53 B, 13 B
    // under the cap). The observe core's `captureWriteSnapshot` arm (+120 B
    // minified, the same bytes as prod); solid.observe.js and
    // web.observe.js byte-identical. Not ratcheted: the cap still holds.
    // Stage 8 Part B live server components (#3660, 2026-09-25): 17.75 ->
    // 17.80 KB, measured at 17,763 B against `next`'s 17,737 (+26 B; 13 B
    // over the cap) on 0 B minified — every retained module byte-identical
    // (per-module esbuild metafile at both ends). Pure brotli layout on a
    // cap that was already 13 B from full; ratcheted so the noise has room.
    // A lane frame is the run's (#3662, 2026-09-26): 17.80 -> 17.83 KB,
    // measured at 17,822 B against `next`'s 17,763 (+59 B). Core-retained ripple of the
    // lane-frame sites — see the core floor note.
    // A woken transaction is not re-entered over a staged bump (#3684,
    // 2026-09-27): 17.83 -> 17.86 KB, measured at 17,845 B against `next`'s
    // 17,822 (+23 B; 15 B over the cap) on +22 B minified in the core (the
    // full pass's `scheduled` counts staged pending nodes).
    // Index-mode mapArray publishes the optimistic frame (F1, #3682,
    // 2026-09-27): 17.86 -> 17.87 KB, measured at 17,854 B against `next`
    // (d0ad11cb5)'s 17,845 (+9 B; +52 B minified): the CSR note's per-pass
    // pick on the observe artifacts.
    // Bundler switch, esbuild -> Rolldown 1.2.11 (2026-09-26): 17822 -> 16294 B
    // on the same artifacts (next @ cad2ce724); cap re-based to 16.30 KB, measured
    // rounded up to the next 0.01 kB. Deltas across this line are not comparable.
    // Rebased onto `next` @ ee49b3eee (2026-09-28): 16294 -> 16336 B (+42 B) — the
    // three signals fixes that landed since the switch was measured (#3678 F3/F5,
    // #3684 F6, #3682 F1; the esbuild notes above record them), now Rolldown-measured;
    // cap 16.34 KB, measured rounded up to the next 0.01 kB.
    // Initial route declaration (#3683, 2026-09-28): 16.34 -> 16.35 KB, measured
    // at 16,342 B against `next` @ 61a33af5a's 16,336 (+6 B; 0 B minified — the
    // observe core, solid.observe.js and web.observe.js are unchanged; the change
    // is the attribution engine's, whose property set shifts the shared mangler
    // layout under this scenario). Every prod scenario byte-identical.
    // lazy() via createComponent (#3675, 2026-09-28): 16.35 -> 16.36 KB, measured
    // at 16,356 B against `next` @ fe1eb684f's 16,342 (+14 B; +172 B minified).
    // Same `lazy()` change as the hydrating note, and in the observe build
    // `createComponent` is `observedComponent`, so the lazy body now also runs
    // under its labeled root — that is the larger minified delta.
    // Memo lane passes park a lane frame (#3698, 2026-09-28): cap unchanged at
    // 16.36 KB, measured at 16,355 B against `next` @ f1b07761f's 16,356 (-1 B;
    // -3 B minified). Same parking-gate change as the CSR note.
    // `OBSERVE.include` and the records channel's bodies opt-in (#3705,
    // 2026-09-28): 16.36 -> 16.48 KB, measured at 16,477 B against `next` @
    // 695836771's 16,355 (+122 B; +281 B minified, all of it the observe
    // core). `include` is the inverse of `exclude` — the marker set becomes
    // a WeakMap<Owner, boolean> and `isExcluded` answers by the nearest
    // marked ancestor (+46 B minified). `subscribe(type, fn, { bodies })`
    // keeps, per type, the set of listeners that asked for bodies, and
    // `observed(type, "bodies")` is that set's gate — so the "call" record's
    // request reconstruction and response clone are taken only for a body
    // viewer, never for an APM-style listener (+235 B minified). Every prod
    // scenario byte-identical.
    // Lowered (#3774, 2026-10-04): 16.48 -> 14.39 KB, measured at 14.38 KB by CI
    // at 22c3d3e14 — the hold model (L2): the signals core rebuilt from its
    // rulings. Lowering is the ratchet; raise only with a Size-Exception.
    // Size-Exception (fuzz Batch A, #3801, 2026-10-05): 14.39 -> 14.46 KB,
    // measured at 14,446 B by CI against `next` @ b0bad0267's 14,388
    // (+58 B; 56 B over the cap; +56 B minified) — fuzz Batch A
    // F3/F4/F9/F10-11/F13 (+56 B minified batch on the core floor: landing
    // re-judge +11, blockedBy errored tail +16, verdict settle +16, born-held
    // lane re-stage +13, verdict pull +1). Cap set at measured + 10 B rounded
    // up to 0.01 KB. Accepted by the maintainer (2026-10-05). The cap is
    // frozen again at 14.46 KB.
    // Ratchet (2026-10-06, seed, next @ fff1615ee, Size run 37443080193): cap
    // unchanged at 14.46 KB, recorded minified 41,091 B (first record);
    // CI-measured at 14,449 B (41,091 B minified). Lower only: cap at measured
    // + 10 B rounded up to 0.01 KB; recorded minified never raised.
    // Size-Exception (a new async memo created over a hold lands its first
    // answer into it, #3800, 2026-10-07): 14.46 KB -> 14.53 KB, measured at
    // 14,515 B by CI (Size run 37684843282) against `next` @ dafad1db3's 14,448
    // (+67 B; 55 B over the cap; +138 B minified, 41,146 -> 41,284; recorded
    // 41,091 -> 41,284) — the signals core: a pending first pass records the
    // transaction it was born into (`_bornIn`), and its first landing stages
    // into it while it is live (`liveTx`, `holdNode`). Cap set at measured + 10
    // B rounded up to 0.01 KB. Accepted by the maintainer 2026-10-07 on the
    // condition hello world stays under 10 KB.
    // #3884 stacked on next (2026-10-08): measured at 14,552 B brotli / 41,305 B minified
    // by CI (Size run 37877131031). Cap set to that brotli size, rounded up to 0.01 KB.
    // Size-Exception (#3991, 2026-10-12; the CSR note): 14.56 KB -> 14.59 KB,
    // measured locally at 14,573 B against `next`'s 14,565 (+8 B; +186 B
    // minified, 41,274 -> 41,460). Cap set at measured + 10 B rounded up to
    // 0.01 KB. Accepted by the maintainer 2026-10-12.
    // Size-Exception (a Show branch mounted by a held write reads its own
    // transaction, #4010, 2026-10-13): 14.59 -> 14.64 KB, measured at 14,623 B
    // against `next` @ be845cb9's 14,621 (+2 B; 33 B over the cap; +89 B
    // minified) — the signals core: `holdFrame` tags a held frame's members
    // (CONFIG_HELD_FRAME) so `recompute`, `frameRead` and `stagedScreen` serve
    // them their transaction instead of the committed screen. Cap set at
    // measured + 10 B rounded up to 0.01 KB. Accepted by the maintainer
    // 2026-10-13.
    // Size-Exception (a re-armed boundary owns content another hold staged,
    // D-14/D-16/U-9, #4059, 2026-10-14): 14.64 -> 14.79 KB, CI measured
    // 14,778 B against `next` @ c818604's 14,639 (+139 B; 138 B over the
    // cap; +416 B minified) — the signals boundaries: `arm` records what an
    // earlier hold staged under a re-armed boundary (`heldUnder`), `_fresh`
    // keeps a pass under it the boundary's, and the seam folds a re-arm
    // whose own flush joins that hold back into it. Cap set at measured +
    // 10 B rounded up to 0.01 KB. Accepted by the maintainer 2026-10-14
    // (the floors unchanged, 0 B minified).
    // Size-Exception (a held error waits for its frame, D-41, #4085, 2026-10-15):
    // 14.79 -> 14.95 KB, measured locally at 14935 B against `next` @
    // 4a1ed17's 14772 (+163 B; +439 B minified, 41891 ->
    // 42330) — the signals core: an error a held node finds is staged like a
    // value and published at its frame's commit, a shown error stays the
    // display through its retry, `latest` throws a staged error. Cap set at
    // measured + 10 B rounded up to 0.01 KB. Accepted by the maintainer
    // 2026-10-15 (golf first, then raise by what is left).
    // Ratchet (2026-10-15): 14.95 KB -> 14.46 KB, recorded minified 42,330 ->
    // 40,780 B; measured locally (linux) at 14,444 B (40,780 B minified). Lower
    // only: cap at measured + 10 B rounded up to 0.01 KB; recorded minified
    // never raised.
    // Source locations on diagnostics (#4107, 2026-10-15): 14.46 -> 14.51 KB,
    // measured locally at 14,498 B against `next` @ ccd99481's 14,444
    // (+54 B; +204 B minified, 40,780 -> 40,984). Observe-tier only — prod
    // scenarios are byte-identical: the `_loc` slot beside `_name` on every
    // node literal, the location walk `emitDiagnostic` makes, the store's
    // per-property location, and the web runtime threading `loc` beside the
    // binding name. Golfed first (-116 B minified: one owner walk, the store
    // lookup inlined), then the cap raised by what is left: measured + 10 B
    // rounded up to 0.01 KB.
    // Flight start stamps on the core slot (#4105, 2026-10-16): 14.51 ->
    // 14.60 KB, measured locally at 14,588 B against `next` @ 4a99c844's
    // 14,498 (+90 B; +228 B minified, 40,984 -> 41,212) — observe tier only:
    // `OBSERVE.attribution.markFlight`/`flightOrigin` move into the core so a
    // router or cache can stamp without the engine, and `lazy()` stamps its
    // import and the read wrapper. Prod unchanged. Cap at measured + 10 B
    // rounded up to 0.01 KB.
    // mapArray window-staged commit (perf, #4114, 2026-10-16, merged over next @ dbc5d0005 after #4104's ratchet and #4108's observe raises): 14.60 -> 14.91 KB, measured at 14,892 B brotli / 41,859 B minified (+292 B brotli over the cap, +647 B minified over the recorded size): updateKeyedMap stages only the changed window, commits its bookkeeping arrays in place and takes a Map-free pure-removal path. Local measurement; CI's bytes re-base this cap.
    // Stale staged error cleared on re-run (#4109, 2026-10-19, over next @ fda29a4c): 14.91 KB -> 14.95 KB, measured in CI at 14,939 B brotli / 41,908 B minified (+36 B minified over next): a re-run pass drops an earlier pass's staged error before it computes, so a recompute that no longer throws does not publish the old one. Correctness; Size-Exception accepted by the maintainer (2026-10-19). Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Lazy memo read through a rebuilt child memo (#4142, 2026-10-19, over next @ a9b9f9e4, accepted by the maintainer): 14.95 -> 14.99 KB, recorded minified 41,908 -> 42,019 B, measured locally (linux) at 14,971 B brotli / 42,019 B minified (+111 B minified over the recorded size): a disposal during a pending pass defers releasing lazy memos until the pass ends, so a memo the rebuilt child reads again is not released and re-run. Correctness; CI re-bases.
    // Every comparator call guarded, default comparators on a fast path (#4111, 2026-10-20, over next @ 6371b910): 14.99 KB -> 15.00 KB, recorded minified 42,019 -> 42,046 B (+27 B), measured in CI at 14,988 B brotli. `isSame` is the one guarded comparator call (a NotReady read is a change, any other throw goes to the node's boundary, A3), with `isEqual` on a fast path so the propagation benches keep next's speed. Size-Exception accepted by the maintainer (2026-10-19). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // Writable memo write clears its error without a torn read (#4110, 2026-10-20, over next @ 7014aca4, accepted by the maintainer): 15.00 -> 15.03 KB, recorded minified 42,046 -> 42,106 B, measured locally (linux) at 15,016 B brotli / 42,106 B minified (+60 B minified over the recorded size), which includes #4163's +9 B merged without re-recording: a write to an errored writable memo recovers it at commit and keeps the error shown until then, and clears an error a pass staged under the same hold. Correctness; matches CI's numbers.
    // Verdict-mount lane provenance for nested first passes (#4166, 2026-10-20, over next @ 5a4b2e85): 15.03 KB -> 15.04 KB, recorded minified 42,106 -> 42,072 B (-34 B), measured in CI at 15,024 B brotli. A module-local laneRoot carries the mount's lane through nested first passes, gated on the lane engine, so bundles without it shrink. Size-Exception accepted by the maintainer (2026-10-20). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // Throwing cleanups no longer abort teardown (#4213, 2026-10-21, over next @ a2a5b6f8): 15.04 KB -> 15.08 KB, recorded minified 42,072 -> 42,209 B (+137 B), measured in CI at 15,062 B brotli. Every onCleanup and effect cleanup runs when one throws; the first error is rethrown by a root's dispose() or at the end of the flush. Size-Exception accepted by the maintainer (2026-10-21). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // Off-screen fallback disposed in the pass that picks content (#4282 / #4268, 2026-10-26, over next @ fbd375d1): 15.08 KB -> 15.14 KB, recorded minified 42,209 -> 42,163 B (-46 B; +24 B over next), measured in CI at 15,125 B brotli. A re-armed Loading disposes a fallback its committed output does not show in that pass, so the fallback's pending render effects stop holding the frame. Size-Exception accepted by the maintainer (2026-10-26). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // A frame node re-run outside its hold re-derives the readers of the staging it replaces (#4378, 2026-10-28, over next @ b68942ca): cap unchanged, recorded minified 42,163 B unchanged, measured locally (linux) at 15,097 B brotli / 41,896 B minified (+16 B minified over next). A held boundary output, and the boundary trees and outputs above it, re-run outside the hold published the committed fallback back unchanged, so their readers kept the hold's stale run of the content and the landing applied it: an empty hole. The re-derive sits in recompute's mainline-publish arm, the one place every frame node drops a staging. Correctness.
    // Batch re-record (2026-10-29, over next @ 3b7ea81c): 15.14 -> 15.29 KB, recorded minified 42,163 -> 42,228 B (+65 B), measured in CI at 15,276 B brotli. Growth is the 2026-10-29 bug-fix batch (#4401, #4397, #4383, #4393, #4406); the maintainer asked for one re-record on next after it (2026-10-29). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // Ratchet (2026-10-29, next @ 5d57e12, after the 2026-10-29 afternoon batch
    // (#4418, #4414)): 15.29 KB -> 15.20 KB, recorded minified 42,228 -> 41,968
    // B; CI-measured at 15,187 B (41,968 B minified). Lower only: cap at
    // measured + 10 B rounded up to 0.01 KB; recorded minified never raised.
    // Batch re-record (2026-10-30, next @ 32163a9, size job 123956613767): cap unchanged, recorded minified 41,968 -> 41,969 B, measured in CI at 15,193 B brotli. Growth is the 2026-10-30 merges (#4424, #4436, #4416, #4442); #4416's truncation sweep is the +19 B minified on the hydrating scenarios. Cap at measured + 10 B rounded up to 0.01 KB where over; recorded minified = measured.
    // Batch re-record (2026-10-30, over next @ 563b6b0): cap unchanged, recorded minified 41,969 -> 41,982 B (+13 B), measured locally (linux) at 15,180 B brotli. Growth is the 2026-10-30 merges (#4454, #4457, #4461). Recorded minified = measured.
    // Batch re-record (2026-10-31, over next @ 3a73a36: #4529, #4533, #4494, #4534, #4532): cap unchanged at 15.20 KB, recorded minified 41,982 -> 42,001 B (+19 B), measured locally (linux) at 15,178 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-01, over next @ 62745f6 with #4535 merged in, size job 124750323866; batch #4547, #4554, #4558, #4555, #4560, #4535): 15.20 KB -> 15.22 KB, recorded minified 42,001 -> 41,841 B (-160 B), measured at 15,202 B brotli. Minified shrank (#4560's savings); the brotli over the old cap is #4558's accepted growth plus mangle layout. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-01, over next @ 689347f, size job 124769765997 on #4563's head, whose non-test code is next's; batch #4546, #4563, test-only #4571): cap unchanged at 15.22 KB, recorded minified 41,841 -> 41,844 B (+3 B), measured at 15,215 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-01, over next @ 39f951b: #4549, #4551, #4550, #4578; #4549's observe/attribution growth approved by the maintainer by merge, #4578 accepted at review): 15.22 KB -> 15.26 KB, recorded minified 41,844 -> 41,862 B (+18 B), measured at 15,248 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-01, over next @ 77be406, size job 124886513372: #4582, #4583, #4586, #4572, #4567, #4585, #4581): cap unchanged at 15.26 KB, recorded minified 41,862 -> 41,864 B (+2 B), measured at 15,222 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-02, over next @ a56b10b, size job 125156290178: #4596, #4601, #4602, #4603, #4608): cap unchanged at 15.26 KB, recorded minified 41,864 -> 41,911 B (+47 B), measured at 15,228 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-02, over next @ 97e1826, size job 125171473550: #4611): 15.26 KB -> 15.33 KB, recorded minified 41,911 -> 42,055 B (+144 B), measured at 15,316 B brotli. #4611's growth was accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-02, over next @ f8080f3, size job 125582643125: #4620, #4621, #4604, #4630): cap unchanged at 15.33 KB, recorded minified 42,055 -> 42,093 B (+38 B), measured at 15,305 B brotli. #4620 and #4621 were accepted by the maintainer; #4604 and #4630 are size-neutral on the gated rows. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-03, over next @ 885b99b, size job 125684994005: #4633, #4634, #4637): 15.33 KB -> 15.40 KB, recorded minified 42,093 -> 42,253 B (+160 B), measured at 15,384 B brotli. #4633, #4634 and #4637 were accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-03, over next @ 6e569c7, size job 125766182293: #4639, #4641): 15.40 KB -> 15.41 KB, recorded minified 42,253 -> 42,327 B (+74 B), measured at 15,396 B brotli. #4639 and #4641 were accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-03, over next @ ccfc7ea, size job 125848841075: #4653, #4655, #4657, #4659): 15.41 KB -> 15.50 KB, recorded minified 42,327 -> 42,513 B (+186 B), measured at 15,485 B brotli. The growth of #4653, #4655 and #4659 was accepted by the maintainer; #4657 and #4654 are size-neutral on the gated rows. Re-recorded once after the batch, per the batch process.
    // 2026-11-16 (#4908, Milo's lean.test.ts repros: sync glitches S0-S4, netted ticks, held user effects, T1/E1/K1; over next @ 221b5f9, measured locally with the native compiler, which matched CI's size check to the byte on this branch): 15.50 KB -> 15.59 KB, recorded minified unchanged at 42,513 B (measured 42,392 B), measured at 15,571 B brotli. Growth accepted by the maintainer (2026-11-16). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // 2026-11-18 (#5011, #5017 from #5013: a delegated container's capture listener clears the event-owner mark so a re-dispatched Event runs its handlers again; +89 B minified on every bundle with delegation; CI Size run 44281451857, over main @ e57fc3f): cap 15.59 KB unchanged, recorded minified 42,513 -> 42,570 B, measured at 15,569 B brotli. Growth accepted by the maintainer (2026-11-18: "We shouldn't block a good pr on size").
    // 2026-12-19 (#5162: a first load under an open action waits for the commit while a render effect outside its boundary still shows the frame before the write (F-1, F-4); boundaries.ts shownOutside, carries #5227; Loading bundles only; growth accepted by the maintainer 2026-12-19, PR #5477): cap 15.59 -> 15.70 KB, recorded minified 42,570 -> 42,903 B, measured 15,689 B brotli.
    // 2026-12-21 (#5523 for #5517/#5519: an Errored keeps its fallback while the reader's source still shows the error (D-41), a Loading while a reader's first run is held (F-4, F-7); +30 B minified on every boundary bundle, brotli mostly layout; CI size head job 157103934420 on 7d2827d, over main @ 3ac4e7b; growth accepted by the maintainer 2026-12-21): cap 15.70 -> 15.72 KB, recorded minified 42,903 -> 42,933 B, measured 15,707 B brotli.
    // 2026-12-25 (batch for #5633-#5639, #5651, #5652: optimistic updates beside held changes, refreshes and errors (#5641-#5647, #5654) and a held error kept past `equals` (#5655, the only one outside the optimistic code, +16 B minified); all nine merged over main @ 9f98d758a, +3 B brotli, +16 B minified; the rest is drift of earlier merges; growth accepted by the maintainer 2026-12-25): cap 15.72 -> 15.74 KB, recorded minified 42,933 -> 42,926 B, measured 15,722 B brotli.
    // 2026-12-25 (batch for #5547, #5118, #5608, #5610, #5614 and two linked guesses in one action (#5657-#5660, #5615, #5611): most of it is the re-ask check that refresh() loads (#5659) and the hydration snapshot read (#5615); measured locally on all six merged together over main @ f3aaac803, +27 B brotli, +23 B minified; growth accepted by the maintainer 2026-12-25): cap 15.74 -> 15.77 KB, recorded minified 42,926 -> 42,936 B, measured 15,751 B brotli.
    limit: "15.77 KB",
    capMinified: 42936,
    alias: observeAlias
  },
  {
    name: "app: CSR, observe tier + attribution engine enabled",
    // The observe CSR scenario plus `solid-js/attribution` imported and
    // enabled. The delta against the scenario above is the engine — the
    // cost an observe consumer pays only when it turns attribution on.
    //
    // Introduction (2026-09-08): 23.91 KB, i.e. the engine is 9.7 KB brotli.
    // Its record types still carry live nodes (`RerunEvent.node`) and its
    // formatters ride along with `enable()`; slimming both is the follow-up
    // in documentation/archive/plans/observe-tier-plan.md.
    path: "csr-app-attribution.js",
    // Contested-effect re-derivation (#3322, 2026-09-09): 24.00 -> 24.08 KB,
    // measured at 24.04. Core scheduler cost; see the core-floor note.
    // Observe node shapes (#3324, 2026-09-09): 24.08 -> 24.14 KB, measured
    // at 24.079 (1 B under the old ratchet). The literal duplication above
    // is offset here by the engine dropping the live `_subCount`/`_depCount`
    // machinery: the engine's HUGE_FAN_OUT check counts the subscriber list
    // on the write and hands over to the core's at 2000. Ratchet restores
    // headroom only.
    //
    // Navigations (2026-09-09): 24.14 -> 24.90 KB, measured at 24.86. The
    // engine's navigation records: the `navigation` origin kind and its
    // formatting, one NavigationEvent per withOrigin frame settled through
    // flushEnd / hold commit / supersession, `HoldEvent.origin` and the
    // route-named SILENT_HOLD/LONG_HOLD actor, and the `feedback().navigations`
    // fold. Engine-only cost; the observe tier above moved 30 B.
    //
    // Redirects + late-bound refs + census fix (2026-09-09): 24.90 -> 25.20 KB,
    // measured at 25.16. Redirect hops folding onto the pending navigation
    // (`NavigationEvent.redirects`, the "redirected from" formatting), the
    // ref re-read at settle, and the hold census requiring a companion to
    // reach an effect rather than any subscriber. Engine-only; the observe
    // tier above did not move.
    //
    // Halt -> reportError (#3338, 2026-09-10): 25.20 -> 25.26 KB, measured at
    // 25.22 (+60 B over the pre-#3338 25.16). The same ~20 B haltReactivity
    // change as the hydrating scenario, compressing worse on the observe
    // tier's layout; the observe CSR scenario above did not move. Nothing
    // engine-side changed.
    //
    // mapArray SMALL-MOVE fast path (#3227, rebased 2026-09-10): 25.26 KB ->
    // 25.87 KB, measured at 25.82 on the rebased tree (+600 B over 25.22).
    // See the hydrating (no stores) note; same cost, every <For> scenario.
    //
    // Shape freeze (#3349, rebased 2026-09-10): 25.87 -> 26.65 KB, measured
    // at 26.60 on the rebased tree (+780 B over #3227's 25.82; the PR's own
    // base measured 25.22 -> 25.98). One InteractionEvent per
    // withInteraction dispatch settled
    // through the same drain/hold clock as navigations (runs, created, holds
    // and navigations attached), the typed record channel (`subscribe(type)`),
    // `RerunEvent.at`/`HoldEvent.at`, `HoldEvent.acknowledgements` (the
    // structured face, with the reader's owner path) replacing the
    // `acknowledgedBy` strings, and the excluded-node check. Engine-only;
    // the observe tier above moved 50 B for `OBSERVE.exclude`/`isExcluded`
    // and the suppression check in emitDiagnostic. A golf pass measured the
    // dedup helpers (a shared reset, a shared ledger open) as brotli
    // negatives — the duplicated blocks were already back-references — and
    // kept only the collapses that shrank the compressed output. A draft
    // carried `NavigationRef.until` with same-ref re-entry (160 B) for
    // routers that await loaders outside the graph; dropped before landing
    // in favour of one rule for every router — wrap the write whose landing
    // is the destination showing, pass `at` — with the loader wait itself
    // being router work (see 08-dev-diagnostics.md, Navigations).
    // Incremental heap marking (#3350, 2026-09-10): 26.65 -> 26.68 KB,
    // measured at 26.652 against next's 26.598. The insertIntoHeap change is
    // a one-call swap that dropped a flag test; the CSR observe scenario on
    // the same artifacts did not move, so this is brotli layout drift.
    //
    // Lane authority (#3335, #3334, #3330, #3331, A15 re-rule; ported from
    // #3347 onto `next` @ 4935c7dd, 2026-09-11): 26.65 -> 26.82 KB, measured
    // at 26819 B against `next`'s 26652 (+167 B) — the core seams (see the
    // core floor note)
    // and, where the app retains lanes, the engine they dispatch to.
    //
    // Conditional pending recovery (#3371, 2026-09-11): a memo that drops
    // a pending source and recovers to an unchanged value retires that
    // source from the dependents it orphaned (settlePendingSource takes a
    // `source`; retryReaches is core-retained as the alternate-path
    // guard). +191 B minified in the in-package floor (22,457 -> 22,648);
    // measured here at 26888 B against the 26.85 KB cap.
    // Second write while an async chain is in flight (#3373–#3376,
    // 2026-09-12): 26.92 -> 26.95 KB, measured at 26930 B against `next`'s
    // 26888 (+42 — the core seams and the collecting boundary).
    // Boundary reset ends the hold (#3375 ruling, 2026-09-12): 26.95 -> 27.05 KB,
    // measured at 26978 B against 26930 (+48); see the core floor note.
    // #3372/#3377 (2026-09-12): 27.05 -> 27.10 KB, measured at 27066 B against 26978
    // (+88); see the core floor note.
    //
    // Excluded writes (#3380, 2026-09-12): 27.10 -> 27.16 KB, measured at
    // 27090 B against 27066 (+24; +56 on the pre-rebase base). A root write
    // to an excluded subject (the observer's own store) no longer counts
    // toward the interaction, and an interaction whose writes all went there
    // with none of the app's work run is forgotten rather than reported idle.
    // Store nodes now carry their root's creating owner (`_owner`) so they
    // are excluded subjects like signals — that part lives in store.ts and
    // no observe scenario bundles stores; the observe CSR scenario above did
    // not move.
    // #3426/#3427/#3407 (2026-09-14): 27.16 -> 27.25 KB, measured at 27203 B
    // against `next`'s 27109 (+94 — the core seams on the observe artifacts);
    // see the core floor note.
    // Born held (A29 creation-time form, #3451; 2026-09-15): 27.25 -> 27.45 KB,
    // measured at 27350 B against `next`'s 27227 (+123); the signals-core
    // bytes from the core floor note, nothing app-side.
    // Records channel (#3472, 2026-09-15): 27.45 -> 27.70 KB, measured at
    // 27673 B against `next`'s 27350 (+323): the +216 from the observe CSR
    // note plus the engine's answer to `currentOrigin` — the root origin a
    // recompute's causes trace back to, else the ambient frame.
    // A28 — writes visible at flush, read-side (2026-09-15): measured at 27909 B
    // on top of #3472 (+286 B); the signals core delta, see the core floor note.
    // Hold-consistency batch 2 (#3479, 2026-09-15): measured at 28,098 B; the signals
    // core delta, see the core floor note.
    // Client error hook (2026-09-16): 28.20 -> 28.35 KB, measured at 28,350 B rebased
    // over #3479–#3488. This scenario renders <Errored>, so it carries the hook
    // module (core/error-hooks.ts: the ambient registration, once-per-error,
    // the owner-label walk), retained by `createErrorBoundary`'s report —
    // ~+160 B; pay-for-use, the price of a boundary that can tell a monitor
    // what it caught. Scenarios without a boundary did not move (`render`'s
    // write of `onError` onto the root owner is the only prod-floor cost).
    // Reporter-liveness fix rebased over `_parent` mangling (#3495 + #3496,
    // 2026-09-16): measured at 28,363 B; combined brotli layout drift.
    // A projection's leaf companions die with it; latest() of a dead leaf creates
    // none (spec O5, 2026-09-16): 28,392 B (+22 over the cap); +104 B minified in
    // owner.ts (core floor), the shadow retirement lives in verdict.ts.
    // Engine folds split out (rebased 2026-09-16): 28.40 -> 27.25 KB, measured
    // at 27,169 B against `next`'s 28,392 (-1,223 B). `costs()`, `feedback()`,
    // `why()`, and `subscriptions()` are named exports whose modules register
    // with the engine's fold seam on import; this scenario is a records
    // consumer (enable, subscribe, formatRerun) and ships none of them. The
    // formatters stay in the engine because the `log` option prints through
    // them. Ratcheted down to pin the reduction.
    // Shared read predicates (DESIGN-CONSOLIDATION move 3b step 1, 2026-09-17):
    // measured at 27,256 B rebased over #3507, against `next`'s 27,196 (+60 B).
    // The source change is in the signals core; this scenario's attribution
    // modules only alter the compressor layout.
    // Move 3b, one implementation per rule (#3523, 2026-09-17), rebased over
    // #3518/#3522: readerSeesCommitted / visibleOverride (step 1, merged as
    // #3515), the store's node reads through it (step 2), recordStaleReplay
    // (step 3), A29 at the store's untracked paths (step 4), S7, one ownership
    // relation ownsHold (6b) and serve() — Rule 1's one slow selection (6c).
    // Core minified: +31 (replay helper) +1 (enterStagedRead null node) +44
    // (ownsHold, not inlined) +88 (serve wrapper/parameter/guard) = +164 B. +55 B store (S7, an optimistic override survives its key becoming
    // unobserved), +123 / +130 B store (S4 / S5 fixes at the backing and the
    // untracked node paths).
    // Five store/signal divergences fixed (posture-store-parity S4, S5, S7, S8;
    // S6 ruled and deferred); every paired matrix state row-identical.
    // Measured at 27,335 B (+35 over the rebased cap).
    // A write is a proposal (A34, #3494 / #3519 review, 2026-09-17): 27,426 B against
    // `next`'s 27,335 (+91 B). Core-retained: `batchJoins` (a held node's
    // mainline write records the join and schedules; drained inside flush's
    // try, the fast sync path defers to it), the adoption loop's no-proposal
    // drop (signals and writable memos, through commitPendingNode), a
    // kept-tail pending mark re-deriving its subscriber (A30), and
    // reporterBlocksSource following `_pendingSources` one hop.
    // Born held exempts boundaries; `on` is a key (#3540, 2026-09-18): 27,579 B
    // against `next`'s 27,448 (+131 B). Core: the same +46 B as the core
    // floor note. Boundaries: `on` is a tracked key computed (`keyComputed`:
    // a NotReadyError from the key is `ON_INIT`, a real error forwards up the
    // queue chain), read by the boundary's output pass and reset there
    // (`_reset`, moved out of `notify`); `_checkSources` keeps a born-held
    // source collected until the commit initializes it; the priming read is a
    // `spectate`. Observe: the boundaryFallback attribution call moved with
    // the reset.
    // `on` is a dependency list; re-arm at the finalize (#3540, 2026-09-21):
    // 27,614 B, +14 B over the cap — `keyComputed` / `ON_INIT` / `_prevOn`
    // become the on-node (`queueRearm` on every run after the first), and
    // `_reset` becomes `_rearm` + `_retry` (shared with the error fallback's
    // `reset()`); the scheduler gains `pendingRearms` and its finalize drain.
    // rc.10: on follows the frame (#3540): 27,701 B against `next`'s 27,614
    // (+87 B) — the CSR observe note's deltas; 0 B in the attribution
    // engine.
    // Pending-fallback reveal (#3581, 2026-09-22): 27.75 -> 27.80 KB, measured
    // at 27,756 B against 5e467329e's 27,704 (+52 B; 6 B over the old cap).
    // #3581 re-set the isPending/hydrating/CSR/CSR-observe caps but not this
    // one (its own measurement landed at 27,743, 7 B under). The bytes are the
    // pre-verdict boundary judgment (`_judgeHeld` / `_output` in
    // boundaries.ts) and the scheduler's `checkBoundaryChildren` walk in
    // core/scheduler.ts; no attribution-engine change.
    // Chrome performance tracks, Stages 0–4 (2026-09-22): 27.75 -> 28.60 KB,
    // measured at 28,504 B against `next`'s 27,701 (+803 B, of which +83
    // is the tier's, above). The engine's side: ref-counted
    // enable()/disable() with per-hold listener release, the `checks`
    // option, `isSilentHold`/`isLongHold` on the entry, `at`/`inputDelayMs`
    // on interactions, and the five timeline records a profiler track reads —
    // `flush`, `create`, `effect`, `flight`, `fallback` — each built only
    // while a listener exists, plus `nodeId` on derived cause records (the
    // Propagation track's node-to-node link). The enabled hot path was
    // re-benchmarked at the `next` baseline after the effect-frame WeakMap
    // was made lazy (see the Stage 2 note in
    // documentation/archive/plans/chrome-performance-tracks-plan.md).
    // Fallback records time the display, not the swap (#3575 rebase): 28,757 B
    // (+253 B, of which +72 is the tier's, above). The engine holds a shown
    // fallback as staged under its transaction (or the current drain), moves
    // it to the drain at `transitionSettled`, follows `transitionMerged`, and
    // stamps its `at` at `flushEnd`; a hide before that drops it unrecorded —
    // a swap the content outran, or one the commit's sweep cleared before
    // any effect ran, was never on screen. The folds hear show/hide from the
    // same gate, so the feedback fold's shows/flashes agree.
    // enable() as a hold with a release; options merged by the most demanding
    // request (#3580 review, 2026-09-22): 28.85 -> 29.00 KB, measured at
    // 28,951 B (+194 B over the 28,757 above, 0 B in the tier). The holds
    // array and its release closure, `disable()` as the full teardown, and
    // `resolveHold`/`demanding`: each hold's request filled from the defaults
    // (`checks: false` folding its five checks first), then combined per key
    // — booleans OR, `historyLimit` max, a config over `false`, between
    // configs the lower bound and the longer `windowMs` — so the result is
    // independent of the order holds were taken. Engine-only.
    // A node disposed during its own pass stays disposed (#3621, 2026-09-23):
    // 29.00 -> 29.05 KB, measured at 28,999 B against `next`'s 28,965 (+34 B,
    // 1 B under the cap — ratcheted for Linux headroom). The signals core's
    // void-pass arm (see the core floor note) plus, on this tier, its paired
    // `recomputeEnd` call — the one early return recompute has, and the hook
    // contract says start and end always pair. 0 B in the engine.
    // UNTRACKED_ASYNC_HANDLER (2026-09-23, rebased): 29.05 -> 29.45 KB, measured at
    // 29,368 B on a full build (+369 B over next's 28,999; 80 B of Linux headroom). A handler that returns a thenable keeps
    // its InteractionEvent open until it settles (a 10s cap timer, `continuationMs`),
    // then the check: no write before the await and no action step under the frame
    // means no hold could have shown the wait — the message carries the two repairs.
    // Most of the bytes are that text. The tier moved 65 B for the return value
    // through `interactionEnd(returned)`; under its cap.
    // Re-measured at landing (rebased over #3630/#3631/#3617/#3629,
    // 2026-09-23): 29,408 B against `next`'s 29,018 (+390 B; 42 B of headroom
    // under the same cap). The tier is 17,487 against `next`'s 17,482 (+5 B) —
    // #3630's core bytes moved the compressor layout under both figures above.
    // WASTED_RECOMPUTE (2026-09-23, rebased): 29.05 -> 29.40 KB, measured at
    // 29,318 B on a full build (+319 B over next's 28,999). The sixth cost check: a
    // per-scope window on the node's `_devWaste*` fields (one property read each on
    // the re-run path — a WeakMap draft cost ~15 ns/re-run, this ~2) counting no-op
    // runs and their self-time, the option and its fold under `checks`, and the
    // repair text. Tier under its cap.
    // Re-measured at landing (#3613 rebased over #3604/#3623, 2026-09-23):
    // 29.45 -> 29.80 KB, measured at 29,725 B against `next`'s 29,393 at
    // 21b978413 (+332 B; the PR's own +319 was taken against the pre-#3604
    // 28,999). The tier is 17,471 against `next`'s 17,514 (-43 B): the
    // nameCache drift the #3608 note describes, here in the other direction,
    // with byte-count-identical core artifacts.
    // GRAPH_GROWTH (2026-09-23, rebased): measured on a full build against next.
    // Tier 17.5 -> 17.65 KB at 17,570 B: the root registry — createOwner with no
    // parent adds a WeakRef to a Set reaped by a FinalizationRegistry, disposal
    // removes it; liveRootOwners() hands them to the engine's walk. Nothing per
    // node; prod byte-identical (the bodies fold to a return). Engine 29.05 ->
    // 30.00 KB at 29,927 B (+928 B over 28,999): the walk (graphSize: the owner tree,
    // then the reactive graph it reaches through deps and subs, with a Set of the met
    // nodes), the graph record at navigation settle, the per-route size history judged
    // series by series, the option and its merge, and the finding's three leak shapes.
    // Re-measured at landing (#3619 rebased over #3604/#3623/#3613, 2026-09-23):
    // 29.80 -> 30.70 KB, measured at 30,649 B against `next`'s 29,725 at
    // c25d69f41 (+924 B — the PR's own +928, on the base that now carries the
    // three checks above). The tier is 17,618 against `next`'s 17,471 (+147 B)
    // under the 17.65 KB cap set above.
    // Feedback findings (2026-09-23, rebased): 29.05 -> 29.85 KB, measured at
    // 29,768 B on a full build (+769 B over next's 28,999). ABANDONED_FLIGHTS (a
    // per-source window in a WeakMap, once per window), FALLBACK_FLASH (the open is
    // now kept for the check, judged at hide) and STACKED_HOLDS (a count over the
    // open interactions at hold settle), their three options and merge entries, and
    // the repair text of each — the text is most of it. Tier under its cap.
    // Re-measured at landing (#3608 rebased over #3604/#3623/#3613/#3619,
    // 2026-09-23): 30.70 -> 31.45 KB, measured at 31,368 B against `next`'s
    // 30,649 (+719 B; the PR's own +769 was against the pre-#3604 28,999 —
    // the repair texts share more back-references with four more findings
    // in the bundle). The tier did not move: 17,618 either way.
    // OPTIMISTIC_REVERTED (2026-09-23, rebased): 29.05 -> 29.35 KB, measured at
    // 29,262 B on a full build (+263 B over next's 28,999). The `optimisticReverted`
    // hook, the node-equality gate, and the finding with its two-road text
    // (reverted / superseded). The tier moved 38 B for the two hook sites in
    // optimistic.ts; under its cap.
    // Re-measured at landing (#3607 rebased over #3604/#3623/#3613/#3619/#3608,
    // 2026-09-23): 31.45 -> 31.65 KB, measured at 31,590 B against `next`'s
    // 31,368 (+222 B; the PR's own +263 was against the pre-#3604 28,999).
    // The tier did not move on this base: 17,618 either way — the 38 B the
    // note above saw was nameCache drift, the hook sites fold to the same
    // minified shape. The companion guard (2026-09-24: `optimisticReverts`
    // option + the `isCompanion` skip in checkOptimisticRevert, so isPending/
    // latest companions and derived overrides are never judged) is +35 B:
    // 31,625 B, under the same cap (25 B of headroom; the next finding moves
    // it). Tier unchanged at 17,618.
    // CONFIG_PLUMBING (2026-09-24): 31.65 -> 31.70 KB, measured at 31,664 B
    // against 31,625 on next (+39 B): `excludedNode` reads the bit before the
    // observer-exclusion walk, so the solid-js/refresh HMR memo is recorded
    // nowhere (creation, re-run, checks) while what it owns stays observed.
    // The tier's own +52 B is charged in the scenario above.
    // One records channel (2026-09-24): no cap change, measured at 31,689 B
    // against `next`'s 31,686 at dcca7d46e (+3 B; the tier's own +22 is
    // charged above, so the engine is -19). Gone: the engine's own listener
    // map, `emitRecord`, `recordSubject`, the `subscribe` overloads, the five
    // history getters, `isSilentHold`/`isLongHold`. Arrived: `history(type)`
    // over the five buffers, `HoldEvent.silent`/`.long` at settle, the
    // `wantsRerun` gate at recomputeStart and the checks reading the run's
    // facts instead of the record. The scenario's own consumer now
    // subscribes through `OBSERVE.records`.
    // Observability surface prune (2026-09-24): 31.70 -> 31.71 KB, measured
    // at 31,702 B against `records-channel`'s 31,689 (+13 B; +2 over the
    // cap). +6 B minified: `OBSERVE.ownerPath` joins the observe object
    // (the walk was already retained by the server/perf-tracks callers; the
    // property is the cost) and `attribution.install` leaves it — the engine
    // installs through the core's own `setAttributionHooks`. The guide URL
    // moved to `DEV.guideUrl`, so its string is off the observe object: the
    // tier scenario above is -51 B (17,648). The rest is mangler layout.
    // (Rebased onto `next` after #3645/#3646 the same scenario measured
    // 31,618 B, under the old cap; the ratchet is kept as measured.)
    // `AttributionOptions.values` (2026-09-24): 31.71 -> 31.81 KB, measured
    // at 31,804 B on `next` after #3649 (31,618; +186 B — on the original
    // `records-channel` base it was +179 B, 31,689 -> 31,868; every prod
    // scenario byte-identical, the tier scenario above -10 B of mangler
    // layout). The engine now governs the
    // user-data fields of its records at the source — `targetLabel` (the
    // element text cut per level at `interactionStart`), the `values` gate
    // on `stampWrite`'s previews and on `OPTIMISTIC_REVERTED`'s quoted
    // values, and the least-permissive merge in `demanding` — in place of
    // the performance-tracks adapter's post-hoc scrub (removed, not in this
    // scenario). The default is the tier's, folded at build time (`__DEV__
    // ? "full" : "none"` — this artifact ships the literal `"none"`). A
    // deliberate feature: the level is what an observe-tier holder relies
    // on for its export contract.
    // Stage 8 Phase A live transport (#3653, 2026-09-25): 31.81 -> 31.84
    // KB, measured at 31,821 B against `next`'s 31,785 (+36 B; 11 B over
    // the cap). The observe core's `captureWriteSnapshot` arm (+120 B
    // minified, see the core floor note); the attribution engine,
    // solid.observe.js and web.observe.js are byte-identical.
    // A lane frame is the run's (#3662, 2026-09-26): 31.84 -> 31.98 KB,
    // measured at 31,928 B against `next`'s 31,822 (+106 B). Core-retained ripple of the
    // lane-frame sites — see the core floor note.
    // A woken transaction is not re-entered over a staged bump (#3684,
    // 2026-09-27): 31.98 -> 32.01 KB, measured at 32,001 B against `next`'s
    // 31,943 (+58 B; 21 B over the cap) on the same +22 B minified core
    // term as the tier scenario above; brotli layout.
    // Index-mode mapArray publishes the optimistic frame (F1, #3682,
    // 2026-09-27): 32.01 -> 31.99 KB, measured at 31,981 B against `next`
    // (d0ad11cb5)'s 32,001 (-20 B; +46 B minified): the CSR note's per-pass
    // pick on the observe artifacts; brotli layout.
    // Bundler switch, esbuild -> Rolldown 1.2.11 (2026-09-26): 31943 -> 30471 B
    // on the same artifacts (next @ cad2ce724); cap re-based to 30.48 KB, measured
    // rounded up to the next 0.01 kB. Deltas across this line are not comparable.
    // Rebased onto `next` @ ee49b3eee (2026-09-28): 30471 -> 30453 B (-18 B) — the
    // three signals fixes that landed since the switch was measured (#3678 F3/F5,
    // #3684 F6, #3682 F1; the esbuild notes above record them), now Rolldown-measured;
    // cap 30.46 KB, measured rounded up to the next 0.01 kB.
    // Optimistic store writes revert after a failed action with attribution
    // enabled (#3692, 2026-09-28): 30453 -> 30513 B (+60 B) against `next` @
    // 656f0dff6. Engine-side: the fix lives on the attribution path, and the
    // observe tier scenario above did not move; cap 30.52 KB, measured rounded
    // up to the next 0.01 kB.
    // Initial route declaration (#3683, 2026-09-28): 30.52 -> 30.54 KB, measured
    // at 30,536 B against `next` @ 61a33af5a's 30,513 (+23 B; every prod scenario
    // byte-identical, the tier scenario above +6 B of mangler layout).
    // `NavigationRef.initial` (the route the document arrived on: the frame
    // opens at the time origin, takes no `from`, settles on the existing
    // no-write rule, `initial: true` on the event and kept out of the
    // feedback fold) and `NavigationRef.interaction` (a router that awaited
    // before writing hands back the origin it captured; declared beats
    // ambient), plus the `initial ` prefix in `formatOrigin`. The server
    // side of the same declaration (`RenderEvent.route`) lives in the server
    // artifacts, outside every scenario here.
    // lazy() via createComponent (#3675, 2026-09-28): 30.54 -> 30.60 KB, measured
    // at 30,596 B against `next` @ fe1eb684f's 30,536 (+60 B; +174 B minified).
    // Same `lazy()` change as the observe tier note above: the labeled
    // `observedComponent` root around the lazy body.
    // Memo lane passes park a lane frame (#3698, 2026-09-28): 30.60 -> 30.61 KB,
    // measured at 30,609 B against `next` @ f1b07761f's 30,596 (+13 B; 9 B over
    // the cap; -3 B minified) — `recompute`'s parking gate drops its
    // effect-only term; brotli layout, see the hydrating (no stores) note.
    // `OBSERVE.include` and the records channel's bodies opt-in (#3705,
    // 2026-09-28): 30.61 -> 30.71 KB, measured at 30,701 B against `next` @
    // 695836771's 30,609 (+92 B; +281 B minified — the same observe-core
    // change the observe tier note above describes, compressing better under
    // the engine's layout). `include` is the inverse of `exclude`: the
    // marker set becomes a WeakMap<Owner, boolean> and `isExcluded` answers
    // by the nearest marked ancestor, so a devtools shell rendered AROUND
    // the app can hand the app back to the engine. No engine change; every
    // prod scenario byte-identical.
    // Lowered (#3774, 2026-10-04): 30.71 -> 28.61 KB, measured at 28.60 KB by CI
    // at 22c3d3e14 — the hold model (L2): the signals core rebuilt from its
    // rulings. Lowering is the ratchet; raise only with a Size-Exception.
    // Size-Exception (#3777, 2026-10-05): 28.61 -> 28.62 KB, measured at
    // 28,612 B against `next` @ 6be6c5174's 28,592 (+20 B; +11 B minified).
    // GRAPH_GROWTH keeps the initial route declaration (`initial: true`) out
    // of a route's visit history: it settles before route content mounts, so
    // it is not a completed visit to compare against (#3735). One gate in
    // trackGraph, read by truthiness; the record is still emitted. The +20 B
    // is brotli layout (the same change measured -10 B against 203ab1a43).
    // Engine-only: every prod scenario byte-identical, the observe tier
    // scenario above did not move.
    // Size-Exception (fuzz Batch C, #3806, 2026-10-05): 28.62 -> 28.66 KB,
    // measured at 28,642 B by CI against `next` @ b07fed550's 28,611
    // (+31 B; 22 B over the cap; +4 B minified) — the lane-membership
    // ruling (F8's laneRead arm, adopted staging's laneDirty mark), signals
    // core only; brotli layout over the engine's bundle. Cap set at
    // measured + 10 B rounded up to 0.01 KB. Accepted by the maintainer
    // (2026-10-05). The cap is frozen again at 28.66 KB.
    // Ratchet (2026-10-06, seed, next @ fff1615ee, Size run 37443080193): cap
    // unchanged at 28.66 KB, recorded minified 86,419 B (first record);
    // CI-measured at 28,639 B (86,419 B minified). Lower only: cap at measured
    // + 10 B rounded up to 0.01 KB; recorded minified never raised.
    // Size-Exception (L2 fuzz regressions under existing rules, #3853,
    // 2026-10-07): 28.66 -> 28.70 KB, measured at 28,686 B by CI (Size run
    // 37596666473) against `next` @ 721eb0676's 28,635 (+51 B; 26 B over the
    // cap; -4 B minified, 86,445 -> 86,441; recorded 86,419 -> 86,441). The
    // PR's own minified change here is -4 B; the minified allowance was
    // used up by earlier growth on `next` (#3850's dev-cost checks among
    // it), and the brotli move is layout. Cap set at measured + 10 B
    // rounded up to 0.01 KB. Accepted by the maintainer 2026-10-07.
    // Size-Exception (one interaction frame per event, #3877, 2026-10-07):
    // 28.70 -> 28.82 KB, measured at 28,804 B by CI (Size run 37674837403)
    // against `next` @ 3c1d51267's 28,651 (+153 B; +300 B minified, 86,473 ->
    // 86,773; recorded 86,441 -> 86,773). The engine's per-event join: frames
    // with the same `InteractionRef.event` re-enter one record, which stays
    // joinable until the next task and settles at the instant it would have.
    // Engine-only: every prod scenario byte-identical, the observe tier
    // scenario above moved -7 B. Cap set at measured + 10 B rounded up to
    // 0.01 KB. Accepted by the maintainer 2026-10-07.
    // Size-Exception (a new async memo created over a hold lands its first
    // answer into it, #3800, 2026-10-07): 28.82 KB -> 28.89 KB, measured at
    // 28,876 B by CI (Size run 37684843282) against `next` @ dafad1db3's 28,804
    // (+72 B; 56 B over the cap; +138 B minified, 86,773 -> 86,911; recorded
    // 86,773 -> 86,911) — the signals core: a pending first pass records the
    // transaction it was born into (`_bornIn`), and its first landing stages
    // into it while it is live (`liveTx`, `holdNode`). Cap set at measured + 10
    // B rounded up to 0.01 KB. Accepted by the maintainer 2026-10-07 on the
    // condition hello world stays under 10 KB.
    // Re-base (until() through a derivation of confirmed guesses, #3943,
    // 2026-10-11): 28.89 KB -> 28.91 KB, measured at 28,897 B by CI (Size run
    // 38127091137) against the PR's base, `next` @ c51c5c95c's 28,841 (+56 B;
    // 7 B over the cap; +0 B minified, 86,937 -> 86,937; recorded 86,911 ->
    // 86,937). The PR adds nothing minified here — the truth read sits behind
    // GlobalQueue hooks the first `until`/`refresh` installs — and the brotli
    // move is layout. The 26 B over the recorded minified was already on
    // `next` (+12 B before #3977, +14 B from it), which had used up the 20 B
    // allowance. Cap set at measured + 10 B rounded up to 0.01 KB. Accepted
    // by the maintainer 2026-10-11.
    // Re-base (#3994 and #3992 landing together, 2026-10-12): 28.91 KB ->
    // 28.96 KB, measured at 28,942 B by CI (Size run on #3986 @ c0789ed6)
    // against `next` @ 49a765cc, where the same 28,942 B left `next`'s own
    // `check` red. #3994 counts a held navigation's graph after its landing
    // (+92 B minified) and #3992 builds a boundary's fallback once per show
    // (+186 B); each fit alone, and together they took the scenario 279 B over
    // the recorded minified (86,937 -> 87,216). Both merged with the
    // maintainer's go-ahead 2026-10-12. Cap set at measured + 10 B rounded up
    // to 0.01 KB.
    // Size-Exception (a Show branch mounted by a held write reads its own
    // transaction, #4010, 2026-10-13): 28.96 -> 29.00 KB, measured at 28,984 B
    // against `next` @ be845cb9's 28,930 (+54 B; 24 B over the cap; +89 B
    // minified) — the signals core: `holdFrame` tags a held frame's members
    // (CONFIG_HELD_FRAME) so `recompute`, `frameRead` and `stagedScreen` serve
    // them their transaction instead of the committed screen. Cap set at
    // measured + 10 B rounded up to 0.01 KB. Accepted by the maintainer
    // 2026-10-13.
    // Size-Exception (GRAPH_GROWTH also requires what outlived each
    // navigation to climb, #4007, 2026-10-13): 29.00 KB -> 29.24 KB, measured
    // locally at 29,230 B against `next` @ c9027a90's 28,984 (+246 B; 230 B
    // over the cap; +594 B minified, 87,305 -> 87,899). Engine-only: the
    // navigation's snapshot walk (a WeakSet of what was alive as it opened),
    // the settle walk's count of what survived it, the same-pattern visit
    // rule, and the finding's `survived` series and message. Every prod
    // artifact byte-identical; the observe tier scenario above did not move.
    // Cap set at measured + 10 B rounded up to 0.01 KB. Accepted by the
    // maintainer 2026-10-13.
    // Size-Exception (a re-armed boundary owns content another hold staged,
    // D-14/D-16/U-9, #4059, 2026-10-14): 29.24 -> 29.38 KB, CI measured
    // 29,370 B against `next` @ c818604's 29,232 (+138 B; 130 B over the
    // cap; +417 B minified) — the signals boundaries: `arm` records what an
    // earlier hold staged under a re-armed boundary (`heldUnder`), `_fresh`
    // keeps a pass under it the boundary's, and the seam folds a re-arm
    // whose own flush joins that hold back into it. Cap set at measured +
    // 10 B rounded up to 0.01 KB. Accepted by the maintainer 2026-10-14
    // (the floors unchanged, 0 B minified).
    // Size-Exception (a held error waits for its frame, D-41, #4085, 2026-10-15):
    // 29.38 -> 29.56 KB, measured locally at 29546 B against `next` @
    // 4a1ed17's 29340 (+206 B; +443 B minified, 88279 ->
    // 88722) — the signals core: an error a held node finds is staged like a
    // value and published at its frame's commit, a shown error stays the
    // display through its retry, `latest` throws a staged error. Cap set at
    // measured + 10 B rounded up to 0.01 KB. Accepted by the maintainer
    // 2026-10-15 (golf first, then raise by what is left).
    // Ratchet (2026-10-15): 29.56 KB -> 29.09 KB, recorded minified 88,722 ->
    // 87,163 B; measured locally (linux) at 29,073 B (87,163 B minified). Lower
    // only: cap at measured + 10 B rounded up to 0.01 KB; recorded minified
    // never raised.
    // Source locations on diagnostics (#4107, 2026-10-15): 29.09 -> 29.12 KB,
    // measured locally at 29,108 B (87,372 B minified; +209 B minified). The
    // observe tier's cost above, unchanged by the engine. Cap at measured +
    // 10 B rounded up to 0.01 KB.
    // Flight start stamps on the core slot (#4105, 2026-10-16): 29.12 ->
    // 29.19 KB, measured locally at 29,180 B against `next` @ 4a99c844's
    // 29,108 (+72 B; +210 B minified, 87,372 -> 87,582) — the observe scenario's
    // change (the slot's stamps, `lazy()`'s marks) less the engine's own
    // origin map, which now delegates to the slot.
    // mapArray window-staged commit (perf, #4114, 2026-10-16, merged over next @ dbc5d0005 after #4104's ratchet and #4108's observe raises): 29.19 -> 29.48 KB, measured at 29,462 B brotli / 88,235 B minified (+272 B brotli over the cap, +653 B minified over the recorded size): updateKeyedMap stages only the changed window, commits its bookkeeping arrays in place and takes a Map-free pure-removal path. Local measurement; CI's bytes re-base this cap.
    // Lazy memo read through a rebuilt child memo (#4142, 2026-10-19, over next @ a9b9f9e4, accepted by the maintainer): 29.48 -> 29.59 KB, recorded minified 88,235 -> 88,339 B, measured locally (linux) at 29,572 B brotli / 88,339 B minified (+104 B minified over the recorded size): a disposal during a pending pass defers releasing lazy memos until the pass ends, so a memo the rebuilt child reads again is not released and re-run. Correctness; CI re-bases.
    // Every comparator call guarded, default comparators on a fast path (#4111, 2026-10-20, over next @ 6371b910): cap 29.59 KB unchanged, recorded minified 88,339 -> 88,365 B (+26 B), measured in CI at 29,535 B brotli. `isSame` is the one guarded comparator call (a NotReady read is a change, any other throw goes to the node's boundary, A3), with `isEqual` on a fast path so the propagation benches keep next's speed. Size-Exception accepted by the maintainer (2026-10-19). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // Writable memo write clears its error without a torn read (#4110, 2026-10-20, over next @ 7014aca4, accepted by the maintainer): 29.59 -> 29.63 KB, recorded minified 88,365 -> 88,425 B, measured locally (linux) at 29,612 B brotli / 88,425 B minified (+60 B minified over the recorded size), which includes #4163's +9 B merged without re-recording: a write to an errored writable memo recovers it at commit and keeps the error shown until then, and clears an error a pass staged under the same hold. Correctness; matches CI's numbers.
    // Verdict-mount lane provenance for nested first passes (#4166, 2026-10-20, over next @ 5a4b2e85): cap 29.63 KB unchanged, recorded minified 88,425 -> 88,391 B (-34 B), measured in CI at 29,577 B brotli. A module-local laneRoot carries the mount's lane through nested first passes, gated on the lane engine, so bundles without it shrink. Size-Exception accepted by the maintainer (2026-10-20). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // Throwing cleanups no longer abort teardown (#4213, 2026-10-21, over next @ a2a5b6f8): 29.63 KB -> 29.64 KB, recorded minified 88,391 -> 88,527 B (+136 B), measured in CI at 29,622 B brotli. Every onCleanup and effect cleanup runs when one throws; the first error is rethrown by a root's dispose() or at the end of the flush. Size-Exception accepted by the maintainer (2026-10-21). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // Off-screen fallback disposed in the pass that picks content (#4282 / #4268, 2026-10-26, over next @ fbd375d1): 29.64 KB -> 29.70 KB, recorded minified 88,527 -> 88,501 B (-26 B; +24 B over next), measured in CI at 29,688 B brotli. A re-armed Loading disposes a fallback its committed output does not show in that pass, so the fallback's pending render effects stop holding the frame. Size-Exception accepted by the maintainer (2026-10-26). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // A frame node re-run outside its hold re-derives the readers of the staging it replaces (#4378, 2026-10-28, over next @ b68942ca): cap unchanged, recorded minified 88,501 B unchanged, measured locally (linux) at 29,718 B brotli / 88,235 B minified (+16 B minified over next). A held boundary output, and the boundary trees and outputs above it, re-run outside the hold published the committed fallback back unchanged, so their readers kept the hold's stale run of the content and the landing applied it: an empty hole. The re-derive sits in recompute's mainline-publish arm, the one place every frame node drops a staging. Correctness.
    // Batch re-record (2026-10-29, over next @ 3b7ea81c): 29.70 -> 29.85 KB, recorded minified 88,501 -> 88,563 B (+62 B), measured in CI at 29,838 B brotli. Growth is the 2026-10-29 bug-fix batch (#4401, #4397, #4383, #4393, #4406); the maintainer asked for one re-record on next after it (2026-10-29). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // Ratchet (2026-10-29, next @ 5d57e12, after the 2026-10-29 afternoon batch
    // (#4418, #4414)): 29.85 KB -> 29.79 KB, recorded minified 88,563 -> 88,302
    // B; CI-measured at 29,774 B (88,302 B minified). Lower only: cap at
    // measured + 10 B rounded up to 0.01 KB; recorded minified never raised.
    // Ratchet (2026-10-30, next @ 32163a9, size job 123956613767): 29.79 KB ->
    // 29.74 KB, recorded minified 88,302 -> 88,303 B; CI-measured at 29,727 B
    // (88,303 B minified). Lower only: cap at measured + 10 B rounded up to
    // 0.01 KB; recorded minified never raised.
    // A tick whose writes net to the committed value pends no errored re-run (D-8, async-gen rerun on 5e68925c) (2026-10-30, over next @ 7135a77a): 29.74 -> 29.78 KB, recorded minified 88,303 -> 88,316 B (+13 B), measured locally (linux) at 29,762 B brotli. A signal read whose staging equals its committed value is not a read of the frame's future (`read`): +13 B minified, the rest brotli layout. Correctness. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Batch re-record (2026-10-31, over next @ 6bde511: #4511 after #4514): 29.78 KB -> 29.80 KB, recorded minified 88,316 -> 88,329 B (+13 B), measured at 29,784 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-10-31, over next @ 3a73a36: #4529, #4533, #4494, #4534, #4532): cap unchanged at 29.80 KB, recorded minified 88,329 -> 88,335 B (+6 B), measured locally (linux) at 29,782 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-01, over next @ 39f951b: #4549, #4551, #4550, #4578; #4549's observe/attribution growth approved by the maintainer by merge, #4578 accepted at review): 29.80 KB -> 29.88 KB, recorded minified 88,335 -> 88,348 B (+13 B), measured at 29,865 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-02, over next @ 97e1826, size job 125171473550: #4611): 29.88 KB -> 29.93 KB, recorded minified 88,348 -> 88,386 B (+38 B), measured at 29,914 B brotli. #4611's growth was accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-02, over next @ f8080f3, size job 125582643125: #4620, #4621, #4604, #4630): 29.93 KB -> 29.94 KB, recorded minified 88,386 -> 88,422 B (+36 B), measured at 29,923 B brotli. #4620 and #4621 were accepted by the maintainer; #4604 and #4630 are size-neutral on the gated rows. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-03, over next @ 885b99b, size job 125684994005: #4633, #4634, #4637): 29.94 KB -> 30.03 KB, recorded minified 88,422 -> 88,582 B (+160 B), measured at 30,015 B brotli. #4633, #4634 and #4637 were accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-03, over next @ 6e569c7, size job 125766182293: #4639, #4641): cap unchanged at 30.03 KB, recorded minified 88,582 -> 88,656 B (+74 B), measured at 30,012 B brotli. #4639 and #4641 were accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-03, over next @ ccfc7ea, size job 125848841075: #4653, #4655, #4657, #4659): 30.03 KB -> 30.12 KB, recorded minified 88,656 -> 88,842 B (+186 B), measured at 30,109 B brotli. The growth of #4653, #4655 and #4659 was accepted by the maintainer; #4657 and #4654 are size-neutral on the gated rows. Re-recorded once after the batch, per the batch process.
    // 2026-11-09 (store guess carrier, over next @ eef34fd9d): `OPTIMISTIC_REVERTED` fans a store's guess carrier out per guessed key (attribution.ts, S-59/#4724): measured 30,148 B / 88,918 B minified (+28 B brotli, +76 B minified over the record). 0 B on the core floor and the compiled floor.
    // 2026-11-18 (#5011, #5017 from #5013: a delegated container's capture listener clears the event-owner mark so a re-dispatched Event runs its handlers again; +89 B minified on every bundle with delegation; CI Size run 44281451857, over main @ e57fc3f): cap 30.16 KB -> 30.22 KB, recorded minified 88,918 -> 88,919 B, measured at 30,201 B brotli. Growth accepted by the maintainer (2026-11-18: "We shouldn't block a good pr on size").
    // 2026-12-19 (#5162: a first load under an open action waits for the commit while a render effect outside its boundary still shows the frame before the write (F-1, F-4); boundaries.ts shownOutside, carries #5227; Loading bundles only; growth accepted by the maintainer 2026-12-19, PR #5477): cap 30.22 -> 30.28 KB, recorded minified 88,919 -> 89,176 B, measured 30,264 B brotli.
    // 2026-12-25 (batch for #5633-#5639, #5651, #5652: optimistic updates beside held changes, refreshes and errors (#5641-#5647, #5654) and a held error kept past `equals` (#5655, the only one outside the optimistic code, +16 B minified); all nine merged over main @ 9f98d758a, 0 B brotli, +16 B minified; the rest is drift of earlier merges; growth accepted by the maintainer 2026-12-25): cap 30.28 -> 30.31 KB, recorded minified 89,176 -> 89,198 B, measured 30,294 B brotli.
    // 2026-12-25 (batch for #5547, #5118, #5608, #5610, #5614 and two linked guesses in one action (#5657-#5660, #5615, #5611): most of it is the re-ask check that refresh() loads (#5659) and the hydration snapshot read (#5615); measured locally on all six merged together over main @ f3aaac803, +23 B brotli, +23 B minified; growth accepted by the maintainer 2026-12-25): cap 30.31 -> 30.33 KB, recorded minified 89,198 -> 89,208 B, measured 30,314 B brotli.
    limit: "30.33 KB",
    capMinified: 89208,
    alias: observeAlias
  },
  // Compiled-template scenarios (2026-10-05): the four `app:` fixtures above
  // are hand-written runtime calls that return the flow components as
  // values; none of them compiles a template, so the attribute runtime
  // (`spread`, `className`, `style`, `setAttribute`, `addEvent`,
  // `delegateEvents`) and the hydratable walk helpers (`getNextElement`,
  // `getNextMarker`, `runHydrationEvents`, `scope`) were never on the gate
  // (documentation/archive/plans/solid-web-size-audit.md §1.3, §2.4). These three are
  // JSX under fixtures/compiled/, compiled by the measured checkout's native
  // @solidjs/compiler at measure time (bundle.mjs, `compile`) and bundled
  // like every other scenario. The compiled app's own modules report as the
  // `app` package, so the runtime's bytes are separable. Not frozen floors
  // yet: their caps are inline, measured + 10 B rounded up to 0.01 KB.
  {
    name: "app: compiled floor (one template, one text hole, one delegated click)",
    // The compiled counterpart of the "render + one signal" floor: a
    // counter button through `template`, a text-hole `insert`, a delegated
    // `_$$click` and `delegateEvents`. Its delta against that floor is what
    // the first real template costs over a hand-written app.
    //
    // Added 2026-10-05: first compiled-template scenarios; CI-measured on
    // next @ a8c98bd2e (Linux): 10,033 B (28,188 B minified; signals=21,602
    // web=6,099 solid=260 app=229) — +187 B brotli / +531 B minified over
    // the hand-written floor's 9,846: `template`, `delegateEvents` and the
    // delegated-handler branch of the dispatcher, and the compiled
    // component itself. (Measured locally at 10,019 / 28,184 on next @
    // b07fed550 before #3806's +4 B minified in the signals scheduler
    // landed; the compiled app's own bytes are identical on both.) Cap at
    // CI-measured + 10 B rounded up to 0.01 KB.
    path: "fixtures/compiled/floor.jsx",
    compile: { hydratable: false },
    // Ratchet (2026-10-06, seed, next @ fff1615ee, Size run 37443080193): cap
    // unchanged at 10.05 KB, recorded minified 28,218 B (first record);
    // CI-measured at 10,031 B (28,218 B minified). Lower only: cap at measured
    // + 10 B rounded up to 0.01 KB; recorded minified never raised.
    // Size-Exception (first-pass lane seating, #3869 — #3835/#3851,
    // 2026-10-07): 10.05 KB -> 10.07 KB, measured at 10,058 B by CI (Size run
    // 37642512669) against `next` @ 53ef0e69e's 10,042 (+16 B; 8 B over the
    // cap; +32 B minified, 28,229 -> 28,261; recorded 28,218 -> 28,261) — the
    // signals core: a first pass seated in its creator's guess lane, the
    // verdict-lane filter, lane work over a pending flight entering (#3843), a
    // verdict lane's mount born held for a staged read, and verdict-lane
    // stagedReaders. Cap set at measured + 10 B rounded up to 0.01 KB.
    // Accepted by the maintainer 2026-10-07.
    // Size-Exception (a new async memo created over a hold lands its first
    // answer into it, #3800, 2026-10-07): 10.07 KB -> 10.13 KB, measured at
    // 10,118 B by CI (Size run 37684843282) against `next` @ dafad1db3's 10,068
    // (+50 B; 48 B over the cap; +143 B minified, 28,260 -> 28,403; recorded
    // 28,261 -> 28,403) — the signals core: a pending first pass records the
    // transaction it was born into (`_bornIn`), and its first landing stages
    // into it while it is live (`liveTx`, `holdNode`). Cap set at measured + 10
    // B rounded up to 0.01 KB. Accepted by the maintainer 2026-10-07 on the
    // condition hello world stays under 10 KB.
    // #3928 merged with next @ 617d19511 (2026-10-09): measured at 10,134 B
    // (28,443 B minified). Cap set to that brotli, not above it.
    // Size-Exception (a Show branch mounted by a held write reads its own
    // transaction, #4010, 2026-10-13): 10.134 -> 10.17 KB, measured at 10,151 B
    // against `next` @ be845cb9's 10,135 (+16 B; 17 B over the cap; +89 B
    // minified) — the signals core: `holdFrame` tags a held frame's members
    // (CONFIG_HELD_FRAME) so `recompute`, `frameRead` and `stagedScreen` serve
    // them their transaction instead of the committed screen. Cap set at
    // measured + 10 B rounded up to 0.01 KB. Accepted by the maintainer
    // 2026-10-13.
    // Size-Exception (createDeferred, D-40, #4067, 2026-10-14): 10.17 -> 10.21 KB
    // (28,475 -> 28,507 B minified), measured at 10.19 KB in CI against `next`
    // @ 0109a56 — +14 B minified: the D11 check in `recompute`'s held-node
    // arm (a held deferred re-pass joins nothing, 12 B) and the
    // `REACTIVE_REASK` mask (2 B); `next` already sat 18-19 B over the
    // recorded minified. Cap set at measured + 10 B rounded up to 0.01 KB.
    // Accepted by the maintainer 2026-10-14.
    // Size-Exception (a held error waits for its frame, D-41, #4085, 2026-10-15):
    // 10.21 -> 10.36 KB, measured locally at 10341 B against `next` @
    // 4a1ed17's 10178 (+163 B; +438 B minified, 28507 ->
    // 28945) — the signals core: an error a held node finds is staged like a
    // value and published at its frame's commit, a shown error stays the
    // display through its retry, `latest` throws a staged error. Cap set at
    // measured + 10 B rounded up to 0.01 KB. Accepted by the maintainer
    // 2026-10-15 (golf first, then raise by what is left).
    // Ratchet (2026-10-15): 10.36 KB -> 9.77 KB, recorded minified 28,945 ->
    // 27,194 B; measured locally (linux) at 9,752 B (27,194 B minified). Lower
    // only: cap at measured + 10 B rounded up to 0.01 KB; recorded minified
    // never raised.
    // Stale staged error cleared on re-run (#4109, 2026-10-19, over next @ fda29a4c): 9.77 KB -> 9.79 KB, measured in CI at 9,775 B brotli / 27,247 B minified (+38 B minified over next): a re-run pass drops an earlier pass's staged error before it computes, so a recompute that no longer throws does not publish the old one. Correctness; Size-Exception accepted by the maintainer (2026-10-19). Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Lazy memo read through a rebuilt child memo (#4142, 2026-10-19, over next @ a9b9f9e4, accepted by the maintainer): 9.79 -> 9.86 KB, recorded minified 27,247 -> 27,356 B, measured locally (linux) at 9,849 B brotli / 27,356 B minified (+109 B minified over the recorded size): a disposal during a pending pass defers releasing lazy memos until the pass ends, so a memo the rebuilt child reads again is not released and re-run. Correctness; CI re-bases.
    // Every comparator call guarded, default comparators on a fast path (#4111, 2026-10-20, over next @ 6371b910): cap 9.86 KB unchanged, recorded minified 27,356 -> 27,383 B (+27 B), measured in CI at 9,846 B brotli. `isSame` is the one guarded comparator call (a NotReady read is a change, any other throw goes to the node's boundary, A3), with `isEqual` on a fast path so the propagation benches keep next's speed. Size-Exception accepted by the maintainer (2026-10-19). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // Writable memo write clears its error without a torn read (#4110, 2026-10-20, over next @ 7014aca4, accepted by the maintainer): 9.86 -> 9.89 KB, recorded minified 27,383 -> 27,442 B, measured locally (linux) at 9,879 B brotli / 27,442 B minified (+59 B minified over the recorded size), which includes #4163's +9 B merged without re-recording: a write to an errored writable memo recovers it at commit and keeps the error shown until then, and clears an error a pass staged under the same hold. Correctness; matches CI's numbers.
    // Verdict-mount lane provenance for nested first passes (#4166, 2026-10-20, over next @ 5a4b2e85): cap 9.89 KB unchanged, recorded minified 27,442 -> 27,412 B (-30 B), measured in CI at 9,873 B brotli. A module-local laneRoot carries the mount's lane through nested first passes, gated on the lane engine, so bundles without it shrink. Size-Exception accepted by the maintainer (2026-10-20). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // Throwing cleanups no longer abort teardown (#4213, 2026-10-21, over next @ a2a5b6f8): 9.89 KB -> 9.93 KB, recorded minified 27,412 -> 27,560 B (+148 B), measured in CI at 9,919 B brotli. Every onCleanup and effect cleanup runs when one throws; the first error is rethrown by a root's dispose() or at the end of the flush. Size-Exception accepted by the maintainer (2026-10-21). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // A frame node re-run outside its hold re-derives the readers of the staging it replaces (#4378, 2026-10-28, over next @ b68942ca): cap unchanged, recorded minified 27,560 B unchanged, measured locally (linux) at 9,962 B brotli / 27,351 B minified (+16 B minified over next). A held boundary output, and the boundary trees and outputs above it, re-run outside the hold published the committed fallback back unchanged, so their readers kept the hold's stale run of the content and the landing applied it: an empty hole. The re-derive sits in recompute's mainline-publish arm, the one place every frame node drops a staging. Correctness.
    // Batch re-record (2026-10-29, over next @ 3b7ea81c): 9.93 -> 10.07 KB, recorded minified 27,560 -> 27,555 B (-5 B), measured in CI at 10,059 B brotli. Growth is the 2026-10-29 bug-fix batch (#4401, #4397, #4383, #4393, #4406); the maintainer asked for one re-record on next after it (2026-10-29). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // Ratchet (2026-10-29, next @ 5d57e12, after the 2026-10-29 afternoon batch
    // (#4418, #4414)): 10.07 KB -> 9.98 KB, recorded minified 27,555 -> 27,270
    // B; CI-measured at 9,967 B (27,270 B minified). Lower only: cap at
    // measured + 10 B rounded up to 0.01 KB; recorded minified never raised.
    // Batch re-record (2026-10-30, next @ 32163a9, size job 123956613767): cap unchanged, recorded minified 27,270 -> 27,271 B, measured in CI at 9,961 B brotli. Growth is the 2026-10-30 merges (#4424, #4436, #4416, #4442); #4416's truncation sweep is the +19 B minified on the hydrating scenarios. Cap at measured + 10 B rounded up to 0.01 KB where over; recorded minified = measured.
    // Batch re-record (2026-10-30, over next @ 563b6b0): cap unchanged, recorded minified 27,271 -> 27,284 B (+13 B), measured locally (linux) at 9,963 B brotli. Growth is the 2026-10-30 merges (#4454, #4457, #4461). Recorded minified = measured.
    // 2026-11-09 (#4727, over next @ ebd6283, size job 129310970054): a root ternary under a guess (#3835 shape, lane engine only) and an Errored fallback's isPending ternary after a reset (+8 B minified): 9.98 KB -> 9.99 KB, recorded minified 27,284 B unchanged, measured in CI at 9,988 B brotli / 27,056 B minified. Growth accepted by the maintainer (2026-11-09); held at 9.99 KB, under the 10 KB stop.
    // 2026-11-16 (#4908 perf follow-up: the T1 commit drop moved to a cold helper so the commit loop keeps commitPendingNode inlined, CodSpeed update1to1; measured locally, matching CI): 9.99 KB -> 10.00 KB, recorded minified unchanged at 27,284 B, measured at 9,994 B brotli. Cap set to the 10 KB stop itself (10,000 B): the maintainer's call (2026-11-16, "The real hello world cap is 10kb. So paying a couple bytes for perf is worth it").
    // 2026-11-18 (#5011, #5017 from #5013: a delegated container's capture listener clears the event-owner mark so a re-dispatched Event runs its handlers again; +89 B minified on every bundle with delegation; CI Size run 44281451857, over main @ e57fc3f): cap 10.00 KB -> 10.03 KB, recorded minified 27,284 B unchanged, measured at 10,015 B brotli. Growth accepted by the maintainer (2026-11-18: "We shouldn't block a good pr on size").
    limit: "10.03 KB",
    capMinified: 27284,
    alias
  },
  {
    name: "app: compiled CSR (JSX todo app: spread/merge/omit, events, class/style, keyed For, Show, Loading + lazy, store)",
    // fixtures/compiled/app.jsx through render(), compiled in client DOM
    // mode: the production build of a plain SPA. What it adds over the
    // hand-written CSR app is the DOM attribute runtime — and the store
    // view machinery (`merge`/`omit` views in signals' store/utils) that
    // `spread` reads a source through, whether or not the app calls
    // `merge` itself (audit §1.3 finding 2).
    //
    // Added 2026-10-05: first compiled-template scenarios; CI-measured on
    // next @ a8c98bd2e (Linux): 25,070 B (78,807 B minified; signals=62,632
    // web=12,167 app=2,575 solid=1,431; lazy stats.js 182 B brotli). (Locally
    // 25,128 / 78,803 on next @ b07fed550, before #3806's +4 B minified in
    // the signals scheduler; the brotli layout moved -58 B over it.) The
    // store engine is ~24 KB minified of the signals figure (the app uses
    // createStore, as the `+ createStore` scenario measures); the same app
    // on signals alone measures 54,467 / 18,097 — the audit's §1.3 fixture,
    // compiled by the Babel plugin, measured 51,898 / 17,498. The props machinery —
    // element spread + the compiler's mergeProps + merge/omit — retains
    // 14,751 B minified / 3,918 B brotli of this scenario (measured on
    // edited copies of the compiled output: spread alone 6,390 / 1,877 with
    // merge still used; merge/omit/mergeProps alone 5,139 / 1,171; the
    // spread alone retains 9.6 KB minified when nothing else uses merge,
    // because it reads sources through the merge/omit view records). Cap at
    // CI-measured + 10 B rounded up to 0.01 KB.
    // Bumped 2026-10-05: #3807 (a retained projection draft row resolves to
    // its store proxy) moved signals bytes between the PR's measurement and
    // its merge (signals 62,632 -> 62,699 minified; +61 B minified and
    // +44 B brotli on the bundle); CI-measured on next @ a52615c53: 25,114 B
    // (78,868 B minified; signals=62,699 web=12,164 app=2,574 solid=1,431).
    // Cap at CI-measured + 10 B rounded up to 0.01 KB.
    path: "fixtures/compiled/csr.jsx",
    compile: { hydratable: false },
    // Ratchet (2026-10-06, seed, next @ fff1615ee, Size run 37443080193): cap
    // unchanged at 25.13 KB, recorded minified 78,898 B (first record);
    // CI-measured at 25,129 B (78,898 B minified). Lower only: cap at measured
    // + 10 B rounded up to 0.01 KB; recorded minified never raised.
    // Size-Exception (first-pass lane seating, #3869 — #3835/#3851,
    // 2026-10-07): 25.13 KB -> 25.22 KB, measured at 25,207 B by CI (Size run
    // 37642512669) against `next` @ 53ef0e69e's 25,197 (+10 B; 77 B over the
    // cap; +33 B minified, 78,913 -> 78,946; recorded 78,898 -> 78,946) — the
    // signals core: a first pass seated in its creator's guess lane, the
    // verdict-lane filter, lane work over a pending flight entering (#3843), a
    // verdict lane's mount born held for a staged read, and verdict-lane
    // stagedReaders. Cap set at measured + 10 B rounded up to 0.01 KB.
    // Accepted by the maintainer 2026-10-07.
    // Size-Exception (a new async memo created over a hold lands its first
    // answer into it, #3800, 2026-10-07): 25.22 KB -> 25.24 KB, measured at
    // 25,222 B by CI (Size run 37684843282) against `next` @ dafad1db3's 25,187
    // (+35 B; 2 B over the cap; +141 B minified, 78,944 -> 79,085; recorded
    // 78,946 -> 79,085) — the signals core: a pending first pass records the
    // transaction it was born into (`_bornIn`), and its first landing stages
    // into it while it is live (`liveTx`, `holdNode`). Cap set at measured + 10
    // B rounded up to 0.01 KB. Accepted by the maintainer 2026-10-07 on the
    // condition hello world stays under 10 KB.
    // #3892 (2026-10-08): measured at 25,263 B brotli / 79,149 B minified by CI
    // (Size run 37873440136). Cap set to that brotli size, rounded up to 0.01 KB.
    // #3884 stacked on next (2026-10-08): measured at 25,293 B brotli / 79,170 B minified
    // by CI (Size run 37877131031). Cap set to that brotli size, rounded up to 0.01 KB.
    // #3898 stacked on this cap (Size run 37878629674) and stayed under it.
    // #3928 (2026-10-09): a select value is reapplied when its options arrive,
    // including multiple. Merged with next @ 617d19511: 25,465 B brotli
    // (79,753 B minified). Cap set to that brotli, not above it.
    // Size-Exception (#3991, 2026-10-12; the CSR note): the todo app's
    // Loading pays the once-per-show fallback — 25.465 KB -> 25.51 KB,
    // measured locally at 25,491 B against `next`'s 25,424 (+67 B; +186 B
    // minified, 79,719 -> 79,905). Cap set at measured + 10 B rounded up to
    // 0.01 KB. Accepted by the maintainer 2026-10-12.
    // Size-Exception (#3712, 2026-10-12; the `+ createStore` note): the todo
    // app's store pays the held-read pairing — 25.51 KB -> 25.65 KB, measured
    // locally at 25,637 B against `next` @ 49a765cc's 25,492 (+145 B; +586 B
    // minified, 79,919 -> 80,505). Cap set at measured + 10 B rounded up to
    // 0.01 KB.
    // Size-Exception (a Show branch mounted by a held write reads its own
    // transaction, #4010, 2026-10-13): 25.65 -> 25.75 KB, measured at 25,736 B
    // against `next` @ be845cb9's 25,643 (+93 B; 86 B over the cap; +89 B
    // minified) — the signals core: `holdFrame` tags a held frame's members
    // (CONFIG_HELD_FRAME) so `recompute`, `frameRead` and `stagedScreen` serve
    // them their transaction instead of the committed screen. Cap set at
    // measured + 10 B rounded up to 0.01 KB. Accepted by the maintainer
    // 2026-10-13.
    // Size-Exception (an outer `on`-reset boundary does not wait for a flight
    // its nested boundary catches, D-14/U-4, #4031, 2026-10-13): 25.75 ->
    // 25.79 KB, CI measured 25,778 B against `next` @ eae6e038's 25,736
    // (+42 B; 28 B over the cap; +59 B minified, 80,664 -> 80,723) — the
    // signals core: `arm` takes what a re-armed boundary collects off the
    // boundaries above it; a `record` helper folds the four reader-record
    // sites to pay for most of it. Cap set at measured + 10 B rounded up to
    // 0.01 KB. Accepted by the maintainer 2026-10-13 (the floors unchanged).
    // Size-Exception (a re-armed boundary owns content another hold staged,
    // D-14/D-16/U-9, #4059, 2026-10-14): 25.79 -> 25.92 KB, CI measured
    // 25,904 B against `next` @ c818604's 25,802 (+102 B; 114 B over the
    // cap; +417 B minified) — the signals boundaries: `arm` records what an
    // earlier hold staged under a re-armed boundary (`heldUnder`), `_fresh`
    // keeps a pass under it the boundary's, and the seam folds a re-arm
    // whose own flush joins that hold back into it. Cap set at measured +
    // 10 B rounded up to 0.01 KB. Accepted by the maintainer 2026-10-14
    // (the floors unchanged, 0 B minified).
    // Size-Exception (a held error waits for its frame, D-41, #4085, 2026-10-15):
    // 25.92 -> 26.12 KB, measured locally at 26104 B against `next` @
    // 4a1ed17's 25934 (+170 B; +443 B minified, 81005 ->
    // 81448) — the signals core: an error a held node finds is staged like a
    // value and published at its frame's commit, a shown error stays the
    // display through its retry, `latest` throws a staged error. Cap set at
    // measured + 10 B rounded up to 0.01 KB. Accepted by the maintainer
    // 2026-10-15 (golf first, then raise by what is left).
    // Ratchet (2026-10-15): 26.12 KB -> 25.66 KB, recorded minified 81,448 ->
    // 80,206 B; measured locally (linux) at 25,646 B (80,206 B minified). Lower
    // only: cap at measured + 10 B rounded up to 0.01 KB; recorded minified
    // never raised.
    // mapArray window-staged commit (perf, #4114, 2026-10-16, merged over next @ dbc5d0005 after #4104's ratchet and #4108's observe raises): 25.66 -> 25.95 KB, measured at 25,940 B brotli / 80,846 B minified (+280 B brotli over the cap, +640 B minified over the recorded size): updateKeyedMap stages only the changed window, commits its bookkeeping arrays in place and takes a Map-free pure-removal path. Local measurement; CI's bytes re-base this cap.
    // store delete key-count fix (#4132, 2026-10-17): 25.95 -> 26.03 KB, measured at 26,011 B brotli / 80,879 B minified (+61 B brotli over the cap, +33 B minified over the recorded size): deleteProperty decrements `kc` for a draft's own key, so a keyed store that deletes keys no longer drifts into overlay rebuilds. Correctness; local measurement, CI re-bases.
    // Re-recorded on next @ fb6006eb (2026-10-19, accepted by the maintainer): recorded minified 80,879 -> 80,929 B, measured locally (linux) at 25,989 B brotli. #4156 grew this scenario without re-recording it, so next sat past the 20 B minified allowance and brotli noise failed unrelated PRs. Cap unchanged.
    // Unread key beside a held sibling publishes at flush (#4146), re-measured after merging next @ 8c75f82f (2026-10-19): 26.03 KB (unchanged), recorded minified 80,929 -> 80,977 B, measured locally (linux) at 26,025 B brotli / 80,977 B minified (+48 B minified over next).
    // Lazy memo read through a rebuilt child memo (#4142, 2026-10-19, over next @ a9b9f9e4, accepted by the maintainer): 26.03 -> 26.10 KB, recorded minified 80,977 -> 81,083 B, measured locally (linux) at 26,089 B brotli / 81,083 B minified (+106 B minified over the recorded size): a disposal during a pending pass defers releasing lazy memos until the pass ends, so a memo the rebuilt child reads again is not released and re-run. Correctness; CI re-bases.
    // Every comparator call guarded, default comparators on a fast path (#4111, 2026-10-20, over next @ 6371b910): cap 26.10 KB unchanged, recorded minified 81,083 -> 81,112 B (+29 B), measured in CI at 26,086 B brotli. `isSame` is the one guarded comparator call (a NotReady read is a change, any other throw goes to the node's boundary, A3), with `isEqual` on a fast path so the propagation benches keep next's speed. Size-Exception accepted by the maintainer (2026-10-19). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // Writable memo write clears its error without a torn read (#4110, 2026-10-20, over next @ 7014aca4, accepted by the maintainer): 26.10 KB (unchanged), recorded minified 81,112 -> 81,172 B, measured locally (linux) at 26,087 B brotli / 81,172 B minified (+60 B minified over the recorded size), which includes #4163's +9 B merged without re-recording: a write to an errored writable memo recovers it at commit and keeps the error shown until then, and clears an error a pass staged under the same hold. Correctness; matches CI's numbers.
    // Verdict-mount lane provenance for nested first passes (#4166, 2026-10-20, over next @ 5a4b2e85): 26.10 KB -> 26.11 KB, recorded minified 81,172 -> 81,138 B (-34 B), measured in CI at 26,092 B brotli. A module-local laneRoot carries the mount's lane through nested first passes, gated on the lane engine, so bundles without it shrink. Size-Exception accepted by the maintainer (2026-10-20). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // Re-recorded on next @ 0222d684 (2026-10-21, accepted by the maintainer): 26.11 KB -> 26.14 KB, recorded minified 81,138 -> 81,159 B (+21 B), measured in CI at 26,123 B brotli. #4188 (reaction arms captured before tracking reads), #4207 (#4203, unread pending memo under a verdict mount) and #4176 (deferred releases restored after a throwing cleanup) each passed alone and together put next 1 B past the 20 B minified allowance. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Throwing cleanups no longer abort teardown (#4213, 2026-10-21, over next @ a2a5b6f8): 26.14 KB -> 26.23 KB, recorded minified 81,159 -> 81,283 B (+124 B), measured in CI at 26,214 B brotli. Every onCleanup and effect cleanup runs when one throws; the first error is rethrown by a root's dispose() or at the end of the flush. Size-Exception accepted by the maintainer (2026-10-21). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // Keyed optimistic guess folds a correction (D-34, #4210, 2026-10-21, accepted by the maintainer 2026-10-22, re-measured over next @ db8241ce): cap 26.23 KB unchanged, recorded minified 81,283 -> 81,327 B (+44 B: the app's store pays the birth check under a folded guess), measured locally (linux) at 26,216 B brotli, under the cap.
    // Off-screen fallback disposed in the pass that picks content (#4282 / #4268, 2026-10-26, over next @ fbd375d1): 26.23 KB -> 26.27 KB, recorded minified 81,327 -> 80,502 B (-825 B; +24 B over next), measured in CI at 26,257 B brotli. A re-armed Loading disposes a fallback its committed output does not show in that pass, so the fallback's pending render effects stop holding the frame. Size-Exception accepted by the maintainer (2026-10-26). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // A projection unchained from a store proxy tells its readers (#4361, 2026-10-28, over next @ ffe0c1c5): cap 26.27 KB unchanged, recorded minified 80,502 B unchanged, measured locally (linux) at 26,214 B brotli / 79,952 B minified (+14 B minified over next). A keyed projection whose derive returned another store's proxy, then a plain array, reconciled the array against the live proxy, which already read the source's next frame, so no leaf or container heard the change and the frame stalled; a live chained base now writes every node (node equality judges each) and its container. Correctness.
    // Derived-store leaf served its staging while the derive has never committed (#4355, 2026-10-28, over next @ 6b7e34a5): cap 26.27 KB unchanged, recorded minified 80,502 B unchanged, measured locally (linux) at 26,178 B brotli / 79,894 B minified (+19 B over next). A verdict reader (a memo over a derive that reads `latest()`) was served a never-landed derived store's seed for one pass; the store's `nodeValue` now serves the leaf's staging while the family's derive is uninitialized (+19 B minified, store engine only). Correctness.
    // A derived store's landing wakes a reader parked on its error (async-gen campaign 1, E3 store twin, 2026-10-28, over next @ 6b792a95): cap 26.27 KB unchanged, recorded minified 80,502 B unchanged, measured locally (linux) at 26,221 B brotli / 79,914 B minified (+6 B over next). A render effect that met a derived store's error in the derive's pull observes the derive only; when the derive recovered through `latest()` into a new flight, its landing pass began from a cleared status and woke no one. `settleFamily` (a landing after the family's wake) now also notifies the derive's own subscribers (store engine only). Correctness.
    // A derived store's first landing is loading, not pending (async-gen campaign 1, E3 store twin, 2026-10-28, over next @ 6b792a95, after the landing wake): cap 26.27 KB unchanged, recorded minified 80,502 B unchanged, measured locally (linux) at 26,199 B brotli / 79,936 B minified (+22 B over the wake, +28 B over next). A leaf born staged at a never-committed derive's landing answered `isPending` true for one pass; `nodeValue` now links such a leaf and serves its staging with no verdict, as for a memo born staged (F-9, D-30), and the get trap's absent-key path no longer reads the node before `nodeValue` does. Correctness.
    // A frame node re-run outside its hold re-derives the readers of the staging it replaces (#4378, 2026-10-28, over next @ b68942ca): cap unchanged, recorded minified 80,502 B unchanged, measured locally (linux) at 26,190 B brotli / 79,907 B minified (+16 B minified over next). A held boundary output, and the boundary trees and outputs above it, re-run outside the hold published the committed fallback back unchanged, so their readers kept the hold's stale run of the content and the landing applied it: an empty hole. The re-derive sits in recompute's mainline-publish arm, the one place every frame node drops a staging. Correctness.
    // Batch re-record (2026-10-29, over next @ 3b7ea81c): 26.27 -> 26.40 KB, recorded minified 80,502 -> 80,249 B (-253 B), measured in CI at 26,381 B brotli. Growth is the 2026-10-29 bug-fix batch (#4401, #4397, #4383, #4393, #4406); the maintainer asked for one re-record on next after it (2026-10-29). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // Ratchet (2026-10-29, next @ 5d57e12, after the 2026-10-29 afternoon batch
    // (#4418, #4414)): 26.40 KB -> 26.31 KB, recorded minified 80,249 -> 79,985
    // B; CI-measured at 26,294 B (79,985 B minified). Lower only: cap at
    // measured + 10 B rounded up to 0.01 KB; recorded minified never raised.
    // Ratchet (2026-10-30, next @ 32163a9, size job 123956613767): 26.31 KB ->
    // 26.27 KB, recorded minified 79,985 -> 79,986 B; CI-measured at 26,257 B
    // (79,986 B minified). Lower only: cap at measured + 10 B rounded up to
    // 0.01 KB; recorded minified never raised.
    // A tick whose writes net to the committed value pends no errored re-run (D-8, async-gen rerun on 5e68925c) (2026-10-30, over next @ 7135a77a): 26.27 -> 26.31 KB, recorded minified 79,986 -> 79,999 B (+13 B), measured locally (linux) at 26,294 B brotli. A signal read whose staging equals its committed value is not a read of the frame's future (`read`): +13 B minified, the rest brotli layout. Correctness. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Batch re-record after the 2026-10-30 merges (#4454, #4457, #4461; over next @ 563b6b0): 26.31 KB -> 26.33 KB, recorded minified 79,999 -> 80,035 B (+36 B), measured locally (linux) at 26,312 B brotli. Growth is #4454's `stagedScreen` held-node check (+20 B minified in core.js) and #4457's same-error skip in `errorFamily`; together they put next over this cap. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Batch re-record (2026-10-30, over next @ b5077ea: #4499, #4500, #4493, #4488, #4498): 26.33 KB -> 26.36 KB, recorded minified 80,035 -> 80,074 B (+39 B), measured at 26,346 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-10-31, over next @ 6bde511: #4511 after #4514): cap unchanged at 26.36 KB, recorded minified 80,074 -> 80,106 B (+32 B), measured at 26,303 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-10-31, over next @ ab3e844: #4519, #4523, #4450, #4522 after #4521): cap unchanged at 26.36 KB, recorded minified 80,106 -> 80,127 B (+21 B), measured at 26,311 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-02, over next @ 97e1826, size job 125171473550: #4611): 26.36 KB -> 26.41 KB, recorded minified 80,127 -> 80,107 B (-20 B), measured at 26,396 B brotli. #4611's growth was accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-03, over next @ 885b99b, size job 125684994005: #4633, #4634, #4637): 26.41 KB -> 26.51 KB, recorded minified 80,107 -> 80,240 B (+133 B), measured at 26,493 B brotli. #4633, #4634 and #4637 were accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-03, over next @ 6e569c7, size job 125766182293: #4639, #4641): 26.51 KB -> 26.54 KB, recorded minified 80,240 -> 80,314 B (+74 B), measured at 26,525 B brotli. #4639 and #4641 were accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-03, over next @ ccfc7ea, size job 125848841075: #4653, #4655, #4657, #4659): 26.54 KB -> 26.57 KB, recorded minified 80,314 -> 80,500 B (+186 B), measured at 26,557 B brotli. The growth of #4653, #4655 and #4659 was accepted by the maintainer; #4657 and #4654 are size-neutral on the gated rows. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-03, over next @ 061b013, size job 126059550469: #4656, #4658, #4663): 26.57 KB -> 26.61 KB, recorded minified 80,500 -> 80,484 B (-16 B), measured at 26,597 B brotli. The growth of #4656, #4658 and #4663 was accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-03, over next @ ab5b5cb, measured locally: #4667, #4669): cap unchanged at 26.61 KB, recorded minified 80,484 -> 80,493 B (+9 B), measured at 26,597 B brotli. The growth of #4667 and #4669 was accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-04, over next @ e704cfc, measured locally: #4674, #4676): 26.61 KB -> 26.67 KB, recorded minified 80,493 -> 80,558 B (+65 B), measured at 26,651 B brotli. The growth of #4674 and #4676 was accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // 2026-11-07: the producer clause (M1 lanes + S-51..S-57, S-46's plain row,
    // #4689): measured 26,734 B / 80,605 B minified; the cap raised in
    // its PR with the growth accepted (the rulings' cost on this chunk).
    // 2026-11-26 (re-record on main @ 5420b4a, after the 11-24 fix batch and 2.0.4): measured 26,784 B brotli / 80,414 B minified (was over its cap with the minified allowance nearly spent). Cap at measured + 10 B; recorded minified reset to the measure.
    // 2026-12-27 (#5707: a projection's row keeps its proxy, and the views below it, when its source record is replaced; measured locally over main @ f1563ff7f, +224 B brotli, +527 B minified; growth accepted by the maintainer 2026-12-27): cap 26.80 -> 26.93 KB, recorded minified 80,414 -> 79,238 B, measured 26,914 B brotli.
    // 2027-01-01 (#5200: a store proxy read inside an open setter shows the last committed value until flush (F-10); the setter's draft still sees staged writes; measured locally over main @ df916827, +208 B brotli, +451 B minified): cap 26.93 -> 27.08 KB, recorded minified 79,238 -> 79,493 B, measured 27,063 B brotli.
    limit: "27.08 KB",
    capMinified: 79493,
    alias
  },
  {
    name: "app: compiled hydrating (the same JSX todo app through hydrate(), compiled hydratable)",
    // The same app.jsx entered through hydrate(), compiled with
    // `hydratable: true`: the client half of an SSR build. The delta against
    // the compiled CSR scenario is hydration's cost on a compiled app — the
    // runtime's claim walk and adapters (as the hand-written hydrating
    // scenario measures) plus the compiled output's own growth
    // (`getNextElement`/`getNextMarker` destructures, `scope()` wrappers,
    // `runHydrationEvents()` calls, `addEvent` in place of the `_$$click`
    // property form).
    //
    // Added 2026-10-05: first compiled-template scenarios; CI-measured on
    // next @ a8c98bd2e (Linux): 30,899 B (99,068 B minified; signals=62,815
    // solid=16,600 web=16,594 app=3,058; lazy stats.js 195 B brotli):
    // +5,829 B brotli / +20,261 B minified over the compiled CSR scenario —
    // solid +15,169 (client/hydration.ts, including the store adapters the
    // store import reaches), web +4,427 (`hydrate`, the claim walk,
    // `getNextElement`/`getNextMarker`/`runHydrationEvents`/`setProperty`),
    // app +483 (the compiled output's own growth). (Locally 30,898 / 99,064
    // on next @ b07fed550, before #3806.) Cap at CI-measured + 10 B rounded
    // up to 0.01 KB.
    // Bumped 2026-10-05: #3807 moved signals bytes between the PR's
    // measurement and its merge (signals 62,815 -> 62,880 minified; +61 B
    // minified and +19 B brotli on the bundle); CI-measured on next @
    // a52615c53: 30,918 B (99,129 B minified; signals=62,880 solid=16,597
    // web=16,591 app=3,058). Cap at CI-measured + 10 B rounded up to 0.01 KB.
    path: "fixtures/compiled/hydrating.jsx",
    compile: { hydratable: true },
    // Ratchet (2026-10-06, seed, next @ fff1615ee, Size run 37443080193): cap
    // unchanged at 30.93 KB, recorded minified 99,198 B (first record);
    // CI-measured at 30,957 B (99,198 B minified). Lower only: cap at measured
    // + 10 B rounded up to 0.01 KB; recorded minified never raised.
    // Size-Exception (frames A0 correctness pass, 2026-10-06): 30.93 -> 31.03 KB,
    // measured at 31,023 B against `next` @ 49a8dca84's 30,957 (+66 B; 93 B
    // over the cap; +59 B minified, 99,198 -> 99,257) — the C3 hold
    // (frames-rulings 3.1): `sharedConfig.holdBoundary` in solid-js (the
    // hydrating floor's note). Cap set at the 0.01 KB step at or below
    // measured + 10 B; recorded minified 99,257 B. Accepted by the maintainer
    // (2026-10-06, "pay the cost for correctness"). The cap is frozen again
    // at 31.03 KB.
    // Size-Exception (first-pass lane seating, #3869 — #3835/#3851,
    // 2026-10-07): 31.03 KB -> 31.06 KB, measured at 31,050 B by CI (Size run
    // 37642512669) against `next` @ 53ef0e69e's 30,958 (+92 B; 20 B over the
    // cap; +33 B minified, 99,272 -> 99,305; recorded 99,257 -> 99,305) — the
    // signals core: a first pass seated in its creator's guess lane, the
    // verdict-lane filter, lane work over a pending flight entering (#3843), a
    // verdict lane's mount born held for a staged read, and verdict-lane
    // stagedReaders. Cap set at measured + 10 B rounded up to 0.01 KB.
    // Accepted by the maintainer 2026-10-07.
    // Size-Exception (frames A0 correctness pass, part 2, #3849, 2026-10-07):
    // 31.06 -> 31.09 KB, measured at 31,079 B by CI (Size run 37666601776)
    // against `next` @ 3c7631a0e's 31,027 (+52 B; 19 B over the cap; +174 B
    // minified, 99,303 -> 99,477; recorded 99,305 -> 99,477) —
    // `sharedConfig.hydrateWindow` (A2b, frames-rulings 3.2) and `_$HY.fa`
    // (A5′, rulings 3.3) in solid-js (the hydrating floor's note). Cap set at
    // measured + 10 B rounded up to 0.01 KB. Accepted by the maintainer
    // (2026-10-06).
    // Size-Exception (a new async memo created over a hold lands its first
    // answer into it, #3800, 2026-10-07): 31.09 KB -> 31.12 KB, measured at
    // 31,105 B by CI (Size run 37684843282) against `next` @ dafad1db3's 31,079
    // (+26 B; 15 B over the cap; +140 B minified, 99,477 -> 99,617; recorded
    // 99,477 -> 99,617) — the signals core: a pending first pass records the
    // transaction it was born into (`_bornIn`), and its first landing stages
    // into it while it is live (`liveTx`, `holdNode`). Cap set at measured + 10
    // B rounded up to 0.01 KB. Accepted by the maintainer 2026-10-07 on the
    // condition hello world stays under 10 KB.
    // Size-Exception (an optimistic view reads a property its inner store
    // removed as undefined, #3883, 2026-10-07): 31.12 KB -> 31.17 KB, measured
    // at 31,155 B by CI (Size run 37704068417) against `next` @ 3086f1b77's
    // 31,155 (+0 B; 35 B over the cap; +40 B minified, 99,632 -> 99,672;
    // recorded 99,617 -> 99,672) — the store `get` trap: an absent key on a
    // chained target reads through to the inner store (`serveDataKey`). Cap
    // set at measured + 10 B rounded up to 0.01 KB. Accepted by the maintainer
    // 2026-10-07: store scenarios only, hello world unchanged.
    // #3884 (2026-10-08): measured at 31,195 B brotli / 99,702 B minified by CI
    // (Size run 37873447222). Cap set to that brotli size, rounded up to 0.01 KB.
    // #3928 (2026-10-09): a select value is reapplied when its options arrive,
    // including multiple. Merged with next @ 617d19511: 31,386 B brotli
    // (100,248 B minified). Cap set to that brotli, not above it.
    // Size-Exception (#3712, 2026-10-12; the `+ createStore` note): 31.386 KB
    // -> 31.48 KB, measured locally at 31,466 B against `next` @ 49a765cc's
    // 31,215 (+251 B; +587 B minified, 99,808 -> 100,395). Cap set at measured
    // + 10 B rounded up to 0.01 KB.
    // Size-Exception (#4002, 2026-10-13): 31.48 -> 31.53 KB, measured by CI at
    // 31,511 B against `next` @ 4f8daa2d (+45 B; 31 B over the cap; +298 B
    // minified, 100,395 -> 100,693). The same #3971 park block in `hydrate()`
    // as the store-family note. Cap set at measured + 10 B rounded up to
    // 0.01 KB. Accepted by the maintainer (2026-10-13).
    // Size-Exception (#4009, 2026-10-13): 31.53 -> 31.58 KB, measured by CI at
    // 31,561 B on `next` @ d8ba741d after #4009 merged against an older cap
    // (+50 B over #4002's 31,511; +145 B minified, 100,693 -> 100,838). The
    // hydratable checkbox/radio `checked`/`value` runtime handling. Cap set at
    // measured + 10 B rounded up to 0.01 KB. Accepted by the maintainer
    // (2026-10-13).
    // Size-Exception (a Show branch mounted by a held write reads its own
    // transaction, #4010, 2026-10-13): 31.58 -> 31.62 KB, measured at 31,610 B
    // against `next` @ be845cb9's 31,561 (+49 B; 30 B over the cap; +89 B
    // minified) — the signals core: `holdFrame` tags a held frame's members
    // (CONFIG_HELD_FRAME) so `recompute`, `frameRead` and `stagedScreen` serve
    // them their transaction instead of the committed screen. Cap set at
    // measured + 10 B rounded up to 0.01 KB. Accepted by the maintainer
    // 2026-10-13.
    // Size-Exception (a lazy() load started during the hydration trace is not
    // cached, #4013, 2026-10-13): 31.62 -> 31.64 KB, measured at 31,622 B
    // against `next` @ c9027a90's 31,610 (+12 B; 2 B over the cap; +34 B
    // minified, 100,927 -> 100,961) — `lazy()`/`lazyModule()` drop a loader
    // promise built from the trace's never-settling Promise stub. Cap set at
    // measured + 10 B rounded up to 0.01 KB. Accepted by the maintainer
    // 2026-10-13.
    // Size-Exception (a re-armed boundary owns content another hold staged,
    // D-14/D-16/U-9, #4059, 2026-10-14): 31.64 -> 31.78 KB, CI measured
    // 31,765 B against `next` @ c818604's 31,694 (+71 B; 125 B over the
    // cap; +418 B minified) — the signals boundaries: `arm` records what an
    // earlier hold staged under a re-armed boundary (`heldUnder`), `_fresh`
    // keeps a pass under it the boundary's, and the seam folds a re-arm
    // whose own flush joins that hold back into it. Cap set at measured +
    // 10 B rounded up to 0.01 KB. Accepted by the maintainer 2026-10-14
    // (the floors unchanged, 0 B minified).
    // Size-Exception (a fragment revealed before its _fr settles hydrates the
    // revealed content, #4074, #4075, 2026-10-15): 31.78 -> 31.89 KB, CI measured
    // 31,871 B (+30 B minified, 101,338 -> 101,369) — the still-streaming
    // branch of hydratedCreateLoadingBoundary skips the fallback when `$df`
    // already swapped the content in. Cap set at measured + 10 B rounded up
    // to 0.01 KB. Accepted by the maintainer 2026-10-15.
    // createDeferred (D-40, 2026-10-15): recorded minified 101,369 -> 101,387
    // (+18 B, measured at 31,821 B, under the cap) with
    // `next` @ eb4e0192 merged in. #4067's core share (the D11 check
    // in `recompute`, the REACTIVE_REASK mask) plus #4075's still-streaming
    // branch, each inside the 20 B allowance alone, together pass it.
    // Cap set at measured + 10 B rounded up to 0.01 KB. Accepted by the
    // maintainer (2026-10-14).
    // Size-Exception (a held error waits for its frame, D-41, #4085, 2026-10-15):
    // 31.89 -> 32.03 KB, measured locally at 32014 B against `next` @
    // 4a1ed17's 31891 (+123 B; +440 B minified, 101393 ->
    // 101833) — the signals core: an error a held node finds is staged like a
    // value and published at its frame's commit, a shown error stays the
    // display through its retry, `latest` throws a staged error. Cap set at
    // measured + 10 B rounded up to 0.01 KB. Accepted by the maintainer
    // 2026-10-15 (golf first, then raise by what is left).
    // Ratchet (2026-10-15): 32.03 KB -> 31.72 KB, recorded minified 101,833 ->
    // 100,760 B; measured locally (linux) at 31,705 B (100,760 B minified).
    // Lower only: cap at measured + 10 B rounded up to 0.01 KB; recorded
    // minified never raised.
    // mapArray window-staged commit (perf, #4114, 2026-10-16, merged over next @ dbc5d0005 after #4104's ratchet and #4108's observe raises): 31.72 -> 31.96 KB, measured at 31,950 B brotli / 101,408 B minified (+230 B brotli over the cap, +648 B minified over the recorded size): updateKeyedMap stages only the changed window, commits its bookkeeping arrays in place and takes a Map-free pure-removal path. Local measurement; CI's bytes re-base this cap.
    // store delete key-count fix (#4132, 2026-10-17): 31.96 -> 31.98 KB, measured at 31,962 B brotli / 101,441 B minified (+2 B brotli over the cap, +33 B minified over the recorded size; CI and local agree): deleteProperty decrements `kc` for a draft's own key, so a keyed store that deletes keys no longer drifts into overlay rebuilds. Correctness.
    // Re-recorded on next @ fb6006eb (2026-10-19, accepted by the maintainer): recorded minified 101,441 -> 101,500 B, measured locally (linux) at 31,972 B brotli. #4156 grew this scenario without re-recording it, so next sat past the 20 B minified allowance and brotli noise failed unrelated PRs. Cap unchanged.
    // Unread key beside a held sibling publishes at flush (#4146, 2026-10-19, over next @ 2aa9e86a): 31.98 -> 32.01 KB, measured in CI at 31,998 B brotli / 101,499 B minified (+48 B minified over this PR's base; the store bytes the compiled app retains): a mainline write to a held container creates that key's leaf instead of writing into the held staging, so whether the write is held no longer depends on a live reader (R1). Correctness; only runs when the container is held. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Unread key beside a held sibling publishes at flush (#4146), re-measured after merging next @ 8c75f82f (2026-10-19): 31.98 -> 32.02 KB, measured locally (linux) at 32,002 B brotli / 101,548 B minified (+48 B minified over next).
    // Lazy memo read through a rebuilt child memo (#4142, 2026-10-19, over next @ a9b9f9e4, accepted by the maintainer): 32.02 -> 32.13 KB, recorded minified 101,548 -> 101,651 B, measured locally (linux) at 32,111 B brotli / 101,651 B minified (+103 B minified over the recorded size): a disposal during a pending pass defers releasing lazy memos until the pass ends, so a memo the rebuilt child reads again is not released and re-run. Correctness; CI re-bases.
    // Every comparator call guarded, default comparators on a fast path (#4111, 2026-10-20, over next @ 6371b910): cap 32.13 KB unchanged, recorded minified 101,651 -> 101,677 B (+26 B), measured in CI at 32,067 B brotli. `isSame` is the one guarded comparator call (a NotReady read is a change, any other throw goes to the node's boundary, A3), with `isEqual` on a fast path so the propagation benches keep next's speed. Size-Exception accepted by the maintainer (2026-10-19). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // Writable memo write clears its error without a torn read (#4110, 2026-10-20, over next @ 7014aca4, accepted by the maintainer): 32.13 KB (unchanged), recorded minified 101,677 -> 101,737 B, measured locally (linux) at 32,091 B brotli / 101,737 B minified (+60 B minified over the recorded size), which includes #4163's +9 B merged without re-recording: a write to an errored writable memo recovers it at commit and keeps the error shown until then, and clears an error a pass staged under the same hold. Correctness; matches CI's numbers.
    // Verdict-mount lane provenance for nested first passes (#4166, 2026-10-20, over next @ 5a4b2e85): 32.13 KB -> 32.20 KB, recorded minified 101,737 -> 101,703 B (-34 B), measured in CI at 32,182 B brotli. A module-local laneRoot carries the mount's lane through nested first passes, gated on the lane engine, so bundles without it shrink. Size-Exception accepted by the maintainer (2026-10-20). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // Throwing cleanups no longer abort teardown (#4213, 2026-10-21, over next @ a2a5b6f8): 32.20 KB (unchanged), recorded minified 101,703 -> 101,848 B (+145 B), measured in CI at 32,174 B brotli. Every onCleanup and effect cleanup runs when one throws; the first error is rethrown by a root's dispose() or at the end of the flush. Size-Exception accepted by the maintainer (2026-10-21). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // Keyed optimistic guess folds a correction (D-34, #4210, 2026-10-21, accepted by the maintainer 2026-10-22, re-measured over next @ db8241ce): 32.20 -> 32.23 KB, recorded minified 101,848 -> 101,892 B (+44 B: the app's store pays the birth check under a folded guess), measured locally (linux) at 32,215 B brotli. Correctness. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Off-screen fallback disposed in the pass that picks content (#4282 / #4268, 2026-10-26, over next @ fbd375d1): 32.23 KB -> 32.25 KB, recorded minified 101,892 -> 101,044 B (-848 B; +24 B over next), measured in CI at 32,235 B brotli. A re-armed Loading disposes a fallback its committed output does not show in that pass, so the fallback's pending render effects stop holding the frame. Size-Exception accepted by the maintainer (2026-10-26). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // A projection unchained from a store proxy tells its readers (#4361, 2026-10-28, over next @ ffe0c1c5): cap 32.25 KB unchanged, recorded minified 101,044 B unchanged, measured locally (linux) at 32,288 B brotli / 100,561 B minified (+14 B minified over next). A keyed projection whose derive returned another store's proxy, then a plain array, reconciled the array against the live proxy, which already read the source's next frame, so no leaf or container heard the change and the frame stalled; a live chained base now writes every node (node equality judges each) and its container. Correctness.
    // Derived-store leaf served its staging while the derive has never committed (#4355, 2026-10-28, over next @ 6b7e34a5): cap 32.25 KB unchanged, recorded minified 101,044 B unchanged, measured locally (linux) at 32,359 B brotli / 100,506 B minified (+19 B over next; brotli is CI's to judge, the local base measures 32,369 B). A verdict reader (a memo over a derive that reads `latest()`) was served a never-landed derived store's seed for one pass; the store's `nodeValue` now serves the leaf's staging while the family's derive is uninitialized (+19 B minified, store engine only). Correctness.
    // A derived store's landing wakes a reader parked on its error (async-gen campaign 1, E3 store twin, 2026-10-28, over next @ 6b792a95): cap 32.25 KB unchanged (brotli already over it on next at 32,338 B; judged on recorded minified), recorded minified 101,044 B unchanged, measured locally (linux) at 32,358 B brotli / 100,526 B minified (+6 B over next). A render effect that met a derived store's error in the derive's pull observes the derive only; when the derive recovered through `latest()` into a new flight, its landing pass began from a cleared status and woke no one. `settleFamily` (a landing after the family's wake) now also notifies the derive's own subscribers (store engine only). Correctness.
    // A derived store's first landing is loading, not pending (async-gen campaign 1, E3 store twin, 2026-10-28, over next @ 6b792a95, after the landing wake): cap 32.25 KB unchanged (brotli already over it on next at 32,338 B; judged on recorded minified), recorded minified 101,044 B unchanged, measured locally (linux) at 32,402 B brotli / 100,545 B minified (+19 B over the wake, +25 B over next). A leaf born staged at a never-committed derive's landing answered `isPending` true for one pass; `nodeValue` now links such a leaf and serves its staging with no verdict, as for a memo born staged (F-9, D-30), and the get trap's absent-key path no longer reads the node before `nodeValue` does. Correctness.
    // A frame node re-run outside its hold re-derives the readers of the staging it replaces (#4378, 2026-10-28, over next @ b68942ca): cap unchanged, recorded minified 101,044 B unchanged, measured locally (linux) at 32,364 B brotli / 100,519 B minified (+16 B minified over next). A held boundary output, and the boundary trees and outputs above it, re-run outside the hold published the committed fallback back unchanged, so their readers kept the hold's stale run of the content and the landing applied it: an empty hole. The re-derive sits in recompute's mainline-publish arm, the one place every frame node drops a staging. Correctness.
    // Batch re-record (2026-10-29, over next @ 3b7ea81c): 32.25 -> 32.58 KB, recorded minified 101,044 -> 100,886 B (-158 B), measured in CI at 32,567 B brotli. Growth is the 2026-10-29 bug-fix batch (#4401, #4397, #4383, #4393, #4406); the maintainer asked for one re-record on next after it (2026-10-29). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // Ratchet (2026-10-29, next @ 5d57e12, after the 2026-10-29 afternoon batch
    // (#4418, #4414)): 32.58 KB -> 32.46 KB, recorded minified 100,886 ->
    // 100,729 B; CI-measured at 32,449 B (100,729 B minified). Lower only: cap
    // at measured + 10 B rounded up to 0.01 KB; recorded minified never raised.
    // Ratchet (2026-10-30, next @ 32163a9, size job 123956613767): 32.46 KB ->
    // 32.43 KB, recorded minified 100,729 -> 100,748 B; CI-measured at 32,419 B
    // (100,748 B minified). Lower only: cap at measured + 10 B rounded up to
    // 0.01 KB; recorded minified never raised.
    // A tick whose writes net to the committed value pends no errored re-run (D-8, async-gen rerun on 5e68925c) (2026-10-30, over next @ 7135a77a): 32.43 -> 32.52 KB, recorded minified 100,748 -> 100,761 B (+13 B), measured locally (linux) at 32,508 B brotli. A signal read whose staging equals its committed value is not a read of the frame's future (`read`): +13 B minified, the rest brotli layout. Correctness. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Batch re-record (2026-10-30, over next @ 563b6b0): cap unchanged, recorded minified 100,761 -> 100,797 B (+36 B), measured locally (linux) at 32,473 B brotli. Growth is the 2026-10-30 merges (#4454, #4457, #4461). Recorded minified = measured.
    // A propagated error reaches a derived store's readers once (#4463, 2026-10-30, over next @ 131ceb8c): 32.52 KB -> 32.54 KB, recorded minified 100,797 -> 100,803 B (+6 B), measured locally (linux) at 32,522 B brotli. familyStatus hands the error to errorFamily so a reader its derive's pass already handed it is skipped; the brotli move is layout from +2 B minified. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Batch re-record (2026-10-30, over next @ b5077ea: #4499, #4500, #4493, #4488, #4498): cap unchanged at 32.54 KB, recorded minified 100,803 -> 100,836 B (+33 B), measured at 32,484 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-10-31, over next @ 6bde511: #4511 after #4514): cap unchanged at 32.54 KB, recorded minified 100,836 -> 100,868 B (+32 B), measured at 32,498 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-10-31, over next @ ab3e844: #4519, #4523, #4450, #4522 after #4521): 32.54 KB -> 32.56 KB, recorded minified 100,868 -> 100,886 B (+18 B), measured at 32,542 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-10-31, over next @ 3a73a36: #4529, #4533, #4494, #4534, #4532): 32.56 KB -> 32.61 KB, recorded minified 100,886 -> 100,851 B (-35 B), measured locally (linux) at 32,591 B brotli. Minified fell; the brotli rise is mangle-props layout from #4494's renamed store fields, not new code. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-02, over next @ 97e1826, size job 125171473550: #4611): 32.61 KB -> 32.66 KB, recorded minified 100,851 -> 100,825 B (-26 B), measured at 32,647 B brotli. #4611's growth was accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-03, over next @ 885b99b, size job 125684994005: #4633, #4634, #4637): 32.66 KB -> 32.79 KB, recorded minified 100,825 -> 100,960 B (+135 B), measured at 32,774 B brotli. #4633, #4634 and #4637 were accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-03, over next @ 6e569c7, size job 125766182293: #4639, #4641): cap unchanged at 32.79 KB, recorded minified 100,960 -> 101,034 B (+74 B), measured at 32,761 B brotli. #4639 and #4641 were accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-03, over next @ ccfc7ea, size job 125848841075: #4653, #4655, #4657, #4659): 32.79 KB -> 32.87 KB, recorded minified 101,034 -> 101,221 B (+187 B), measured at 32,856 B brotli. The growth of #4653, #4655 and #4659 was accepted by the maintainer; #4657 and #4654 are size-neutral on the gated rows. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-04, over next @ e704cfc, measured locally: #4674, #4676): 32.87 KB -> 32.95 KB, recorded minified 101,221 -> 101,278 B (+57 B), measured at 32,932 B brotli. The growth of #4674 and #4676 was accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // 2026-11-07: the producer clause (M1 lanes + S-51..S-57, S-46's plain row,
    // #4689): measured 32,988 B / 101,325 B minified; the cap raised in
    // its PR with the growth accepted (the rulings' cost on this chunk).
    // 2026-11-26 (re-record on main @ 5420b4a, after the 11-24 fix batch and 2.0.4): measured 33,083 B brotli / 101,333 B minified (was over its cap with the minified allowance nearly spent). Cap at measured + 10 B; recorded minified reset to the measure.
    // 2026-12-25 (batch for #5633-#5639, #5651, #5652: optimistic updates beside held changes, refreshes and errors (#5641-#5647, #5654) and a held error kept past `equals` (#5655, the only one outside the optimistic code, +16 B minified); all nine merged over main @ 9f98d758a, -5 B brotli, +16 B minified; the rest is drift of earlier merges; growth accepted by the maintainer 2026-12-25): cap 33.10 -> 33.14 KB, recorded minified 101,333 -> 100,042 B, measured 33,129 B brotli.
    // 2026-12-25 (batch for #5547, #5118, #5608, #5610, #5614 and two linked guesses in one action (#5657-#5660, #5615, #5611): most of it is the re-ask check that refresh() loads (#5659) and the hydration snapshot read (#5615); measured locally on all six merged together over main @ f3aaac803, -99 B brotli, +65 B minified; growth accepted by the maintainer 2026-12-25): cap 33.14 -> 33.16 KB, recorded minified 100,042 -> 100,094 B, measured 33,143 B brotli.
    // 2026-12-27 (#5707: a projection's row keeps its proxy, and the views below it, when its source record is replaced; measured locally over main @ f1563ff7f, +143 B brotli, +528 B minified; growth accepted by the maintainer 2026-12-27): cap 33.16 -> 33.43 KB, recorded minified 100,094 -> 100,542 B, measured 33,415 B brotli.
    // 2027-01-01 (#5200: a store proxy read inside an open setter shows the last committed value until flush (F-10); the setter's draft still sees staged writes; measured locally over main @ df916827, +201 B brotli, +451 B minified): cap 33.43 -> 33.53 KB, recorded minified 100,542 -> 100,778 B, measured 33,519 B brotli.
    limit: "33.53 KB",
    capMinified: 100778,
    alias
  },
  {
    name: "frames: eager client consumer (frames client + transport, lazy codec)",
    // 10.37 KB measured after Stage 5 (container tier): the eager halves
    // are deliberately tiny — the trace materializer install + the
    // document-face marker reviver + the WeakSet container probe guarding
    // the props proxy and the host's identity-only compare hook. The
    // seroval trace plugin itself rides the codec's DEFAULT plugin set in
    // dom-expressions, so its weight stays in the lazy codec chunk this
    // scenario excludes.
    //
    // 10.4 -> 11.1 KB, measured at 10.87: the settled dom-expressions batch
    // — §9.1 Stage 6 (behavior props / client-component kill) in the frames
    // client plus server-function call observers (pr-570) in the transport.
    // Verified via metafile that the bundle is still exactly the two dist
    // files (no seroval creep — the regression this scenario guards).
    //
    // Typed preload links: 11.06 -> 11.27 KB measured on the rc.5 base
    // (~210 B). Frames now preserve request metadata (ensurePreload +
    // qualifier-aware head matching), adopt matching document links, and
    // retain every late root asset record for mounts that register after
    // the stream arrives.
    //
    // Responsive image preloads (2026-09-01): 11.34 -> 11.37 KB, measured at
    // 11.360 (+40 B on top of the identity commit). Frame consumers locate
    // and create a source-set link with no href — adoption matches on a null
    // href — and the wire entry drops the key when there is none.
    //
    // Canonical qualifier matching (2026-09-01): 11.37 -> 11.38 KB, measured
    // at 11.374 (+14 B). The frame client's mirrored `qualifierValue` folds
    // `as` and reads an empty source set or size as absent, so a document
    // link spelled `as="IMAGE"` or carrying `imagesrcset=""` adopts instead
    // of duplicating — the same rules head.ts applies.
    //
    // Rebased onto next after the patch-channel removal (2026-09-02):
    // 11.30 -> 11.40 KB, measured at 11.372 against next's 11.266 — +106 B
    // for the whole branch (identity canonicalization, the source-set form,
    // and the mirrored qualifier folding above). The per-commit notes were
    // measured on the pre-removal base, so their absolutes no longer line
    // up with this file's floor, but their deltas do.
    //
    // Seams behind `solid-js/internal` (#3470, 2026-09-15): 11.40 -> 11.45 KB,
    // measured at 11442 B against `next`'s 11370 (+72 brotli on +31 minified).
    // Nothing in this bundle changed but one import's SPECIFIER:
    // `materializeContainerTrace` used to fold into the single
    // `from "solid-js"` statement and is now its own `from "solid-js/internal"`
    // statement, which brotli cannot share with the first; the module is
    // external either way. The price of taking the view protocol and the
    // server-scope seams off the public `solid-js` surface.
    //
    // One shared single-flight delivery path (#3638, 2026-09-24): 11.45 ->
    // 11.50 KB, measured at 11484 B against `next`'s 11384 (+100 B). The
    // frames transport used to carry its own two-line consumer hand-off
    // (`consumer(envelope.data)` + a `Location`/`X-Revalidate` peek) and
    // never retained the plain client's per-source routing loop, which
    // lives on `dispatchServerFunction`; this scenario does not import it.
    // The loop now lives once in shared.ts (`deliverFlightData` +
    // `hasFlightMetadata`) and both transports call it, so this bundle
    // newly retains the loop, the folded-header split, and the
    // `X-Server-Function-Redirect` header name. An app that imports both
    // transports carries one copy instead of two — the growth is this
    // scenario's accounting, not the app's. The `consumer`/`codec` handler
    // hooks and their defaults left with it.
    //
    // Stage 8 Phase A live transport (#3653, 2026-09-25): 11.50 -> 11.67 KB,
    // measured at 11,651 B against `next`'s 11,484 (+167 B; 151 B over the
    // cap). +316 B minified, all of it in the slice of the server-function
    // transport this bundle retains (3,845 -> 4,161); the frames client is
    // byte-identical. The bytes are `deserializeStream`, which the frames
    // transport reads bodies through: the reader is now chosen off the
    // content type when a live loop's wire slot is present
    // (`isEventStream`), and the body's end is reported to that slot as a
    // lifetime signal (`connection.ended`, the `end` closure with the
    // decoder's `open()` count, `sweep` and `close`) instead of swept
    // outright. The `live` loop itself, `EventStreamReader`,
    // `positionDigest`, the live address and the dev HTTP/1.1 warning are
    // NOT retained — `live` is what carries them (`wire.open` installs the
    // reader) — verified on the bundle text. What this scenario pays is the
    // live-aware branch inside the shared decode path, with `wire`
    // undefined here; a consumer that never imports `live` still carries
    // it. Dev-only pieces (the chaos knob is server-side; the HTTP/1.1
    // warning is behind `IS_DEV`) are 0 B in this artifact.
    //
    // Stage 8 Part B live server components (#3660, 2026-09-25): 11.67 ->
    // 12.40 KB, measured at 12,367 B against `next`'s 11,651 (+716 B; 697 B
    // over the cap). +2,343 B minified: frames client +2,275 (29,752 ->
    // 32,027) and the retained transport slice +68 (4,161 -> 4,229). The
    // frames bytes are the feature: (B2) the handler resolving a `live`
    // loop's binding and hanging the response's end on the loop's wire slot
    // — `connections` per address with join/hold, supersession `cancel`, the
    // open-frame census that makes a body end before `complete` a death;
    // (B3) the intercept answering a still-streaming boundary with a
    // promise of the binding; (B4) the mount's ledger (`have()`,
    // `#recordHave` at reveal/hole/attr apply, reset on a digest-carrying
    // root), the `hole`/`attr` chunk records, `encodeHaveList` /
    // `decodeHaveList` and `resume()` (version ordinal + have-list header),
    // and `#applyAttrs` matching the element to the whole attribute text.
    // The transport's +68 B is `createRequest` applying `wire.headers` and
    // the loop's per-connect `resume` ask. Conscious bump: a consumer that
    // never calls `live` still carries the ledger and the resume path —
    // they hang off `FrameImpl` and the handler, not the loop. Candidate
    // for a later split behind the wire slot like the reader was.
    //
    // Async dynamic() serializes and adopts (#3671, 2026-09-26): 12.40 ->
    // 12.42 KB, measured at 12,410 B against `next`'s 12,367 (+43 B; 10 B
    // over the cap). +98 B minified, all in the frames client's fallback
    // `_$SC` bootstrap: an addressed reference `r(id, address)` now returns
    // the call's COMPONENT_BINDING-branded binding (the `b` cache and the
    // `Object.assign` brand) instead of the bare component, so a landing the
    // hydration record carries passes `sameInstance` against the binding a
    // later live run mints and a mount from it carries the address. The
    // document's own bootstrap (frame-sink) carries the same text server-side.
    path: "../../packages/web/frames/dist/client.js",
    // Bundler switch, esbuild -> Rolldown 1.2.11 (2026-09-26): 12410 -> 11768 B
    // on the same artifacts (next @ cad2ce724); cap re-based to 11.77 KB, measured
    // rounded up to the next 0.01 kB. Deltas across this line are not comparable.
    // Rebased onto `next` @ ee49b3eee (2026-09-28): 11768 -> 11768 B, unchanged
    // by the three signals fixes that landed since (#3678, #3684, #3682); cap stays.
    //
    // Attribute slots, second form (#3704, 2026-09-28): 11.77 ->
    // 12.70 KB, measured at 12,693 B against `next` @ 695836771's 11,768
    // (+925 B; 923 B over the cap). +3,259 B minified: frames client +3,225
    // (32,610 -> 35,835), the retained transport slice +34. The frames bytes
    // are the feature replacing behavior claims: `_s:<position>` markers
    // parsed per element (`slotPositions`, `ownedPositions`), a data
    // occurrence's consumer set bound per position with a render effect per
    // element (`bindDataOccurrence`, `consumersEqual`) — value positions
    // diffed through `assign` with released positions pruned from the diff
    // state, one listener per element fanning out to every key bound at an
    // event, one stable ref per key set, a final empty write for an element
    // the rebind dropped — the owned positions held through every morph
    // path (`applyOwned` + the class/style splitters, in `morphAttributes`
    // and `#applyAttrs`), and `#syncSlots` resolving fills by occurrence and
    // args records by id. The `_bnd` claim path it retires (`bndMap`,
    // `sweepBound`, `fireRefs`, `claimFn`, `clientProp`, ~1.8 KB
    // unminified) is the offset already in the number. Dev-only (the
    // `BINDING_SLOT_POSITION` orphan and fill-shape reporters) is 0 B
    // here: module functions behind the flag, not methods. Conscious bump: a
    // consumer that never binds a slot still carries the position parser
    // and the owned-attribute morph; a split behind the marker is the
    // candidate follow-up, like the live reader's split behind the wire slot.
    // Review fixes (#3704, same day): 12,693 -> 12,695 B (+2 B; +35 B
    // minified, frames client 35,835 -> 35,870): an occurrence's `onCleanup`
    // detaching the listeners it attached (a kept un-keyed element carried
    // one per occurrence that ever bound it and fired twice; a dropped
    // occurrence's handler ran through its disposed fill). Cap unchanged.
    // Boundary primitives and `sharedConfig` behind `solid-js/internal`
    // (#3709, fb4e637ad, 2026-09-29): 12.70 -> 12.71 KB, measured at 12,704 B
    // against `next` @ ad1ecc577's 12,695 (+9 B; 4 B over the cap; 0 B
    // minified, 40,215 both). #3709 moved `createLoadingBoundary` from the
    // `from "solid-js"` statement to the `from "solid-js/internal"` one
    // (12,695 -> 12,708), fb4e637ad moved `sharedConfig` after it (12,708 ->
    // 12,704); both modules are external, so the bytes are brotli layout
    // across the two import statements, as in the #3470 note above.
    // Size-Exception (#3714, 2026-09-29): 12.71 ->
    // 12.98 KB, measured at 12,963 B against #3713 @ 73640f5cd's 12,694
    // (+269 B; 253 B over the cap; +760 B minified, 40,194 -> 40,954). A
    // binding-slot value placed as a child is a position the client owns:
    // `collectSlots` registers each `<!--_s:t=…-->` pair on its parent
    // element's consumer entry for the occurrence, `consumersEqual` compares
    // the start marker, the occurrence's render effect writes the one text
    // node between the markers (creating it when absent), and
    // `reconcileChildren` keeps a pair it meets again. Dev-only (the
    // `text-shape` reporter) is 0 B here. Trimmed before accepting (entry
    // parsing shared with `slotPositions`, one consumer-list helper, the end
    // walk shared with `afterRange`); discovering pairs from `slotPositions`
    // over an element's direct children was weighed and rejected (~100 B
    // for a new rule: no text position at a component's top level).
    // Accepted by the maintainer. The cap is frozen again at 12.98 KB.
    // Size-Exception (#3774, 2026-10-04): 12.98 -> 13.00 KB, measured at
    // 12,997 B against `next` @ 41fdf9696's 12,977 (+20 B; +75 B minified,
    // 40,973 -> 41,048).
    // An address switch re-arms the shell gate and rebinds the frame in the
    // pass that sees the new address (the follow's compute), not in an
    // effect's run: under the hold model the run was stashed behind the
    // gate it would release, so a second switch mid-flight never bound to
    // the live call (`call-driven-lifecycle`). The gate signal takes
    // `ownedWrite`; the bytes are the two `bound` locals and the option.
    // Accepted by the maintainer. The cap is frozen again at 13.00 KB.
    // Size-Exception (#3759, 2026-10-04): 13.00 ->
    // 13.78 KB, measured at 13,770 B against `next` @ bde429992's 12,997
    // (+773 B; 770 B over the cap; +2,262 B minified, 41,048 -> 43,310:
    // frames client +2,255, sf client slice +7). A refetch or single-flight
    // region for a call a mount is showing is staged instead of written, so
    // it lands in the commit of the transaction that read it: the handler's
    // staged entries (chunks, deferred `onStream`, a content token per
    // version, single-flight regions routed by root), the staged data tables
    // (`stageTables`), and the two halves of the mount's follow effect
    // (`followAddress`) — `FrameImpl.preview` pushing the staged slot args
    // into live fills from the compute half (held with the transaction, so
    // optimistic intent never reads the old args: the lane's guesses
    // dissolve at the landing, and an effect-run write would land a flush
    // behind), `stagedContent.commit` replaying the rest from the effect
    // half. On L2 the switch's rebind moves to the effect half too (the
    // switch is display, one reveal — ruling 2026-10-04) and a frameless
    // waiter registered on the host settles the gate on the new address's
    // first write, so a second switch mid-flight still binds. First measured
    // pre-L2 at 13,726 B against `next` @ 9338c00c5's 12,977 (+749; a 12.98
    // -> 13.73 KB raise); the L2 port adds the waiter and shares the follow
    // effect (-21 B minified against the PR; brotli layout +24 B). Dropping
    // either half was weighed and rejected: without the preview the
    // one-flush optimistic gap returns (verified on L2: `false/false` in all
    // three multi-flight specs), without staged tables the shown content
    // reads the new response's refs before the commit. Accepted by the
    // maintainer (2026-10-04). The cap is frozen again at 13.78 KB (head +
    // 10 B).
    // Ratchet (2026-10-06, seed, next @ fff1615ee, Size run 37443080193): cap
    // unchanged at 13.78 KB, recorded minified 43,310 B (first record);
    // CI-measured at 13,770 B (43,310 B minified). Lower only: cap at measured
    // + 10 B rounded up to 0.01 KB; recorded minified never raised.
    // Size-Exception (frames A0 correctness pass, 2026-10-06): 13.78 -> 13.79 KB,
    // measured at 13,787 B against `next` @ 49a8dca84's 13,770 (+17 B; 7 B
    // over the cap; +104 B minified, 43,310 -> 43,414). The pass's net on the
    // frames client: S-flush −187 B min (the address is an async source —
    // `FrameHost.landing`; the store is one response's; `boundaryComponent`'s
    // and `adoptBoundary`'s hand-rolled gates, `followAddress`'s re-arm +
    // frameless waiter, `argsEquivalent` and `clearStreamRecords` deleted),
    // the C3 hold and C5's data guard +291 together (`FrameOptions.hold`,
    // `#syncSlots`' waiting flag, `adoptBoundary`'s `sharedConfig.holdBoundary`
    // wiring — frames-rulings 3.1, ruled; `chunk.version < store.version` on
    // the data path). Cap set at the 0.01 KB step at or below measured +
    // 10 B; recorded minified 43,414 B. Accepted by the maintainer
    // (2026-10-06, "pay the cost for correctness"). The cap is frozen again
    // at 13.79 KB.
    // Size-Exception (#3846, 2026-10-07): 13.79 -> 13.98 KB, measured at
    // 13,969 B against `next` @ 721eb0676's 13,787 (+182 B; 179 B over the
    // cap; +518 B minified, 43,414 -> 43,932; sf shared slice +597, frames
    // client -79). The server-function/frames `ChunkReader` hardening:
    // cancel ends a read mid-frame and is rechecked after every read, strict
    // `;0x` + 8 hex digit headers, a fatal UTF-8 decoder, the body cancelled
    // on a failed drain or first frame, the store released after a large
    // frame, and `createChunk`'s 4 GiB `RangeError`. Measured after a shave
    // (regex header check, one `try/catch` in `deserializeStream`, inlined
    // store release, shared done result) that took the PR from +849 B
    // minified to +518. Cap set at measured + 10 B rounded up to 0.01 KB;
    // recorded minified 43,932 B. Accepted by the maintainer (2026-10-07:
    // server-function/frames reader correctness). The cap is frozen again at
    // 13.98 KB.
    // Size-Exception (single-flight slices settle before delivery, #3865,
    // 2026-10-07): 13.98 -> 14.02 KB, measured at 14,003 B by CI (Size run
    // 37605412983) against `next` @ fa371c3e7's 13,969 (+34 B; 23 B over the
    // cap; +100 B minified, 43,932 -> 44,032) — `deliverFlightData` awaits
    // `Promise.allSettled` over every slice entry before running consumers,
    // so a mutation call resolves only after the values its collector folded
    // still pending have streamed in. Folded into one expression (from a
    // helper) before measuring. Cap set at measured + 10 B rounded up to
    // 0.01 KB. Accepted by the maintainer 2026-10-07.
    // Frames savings pass C3 — the traces tier (2026-10-06): measured at
    // 13,866 B against the Phase B head e05ba0283's 13,949 (-83 B; -484 B
    // minified, 43,452 -> 42,968) and `next` @ 9d89df731's 13,787 (+79 B;
    // -446 B minified). The container tier's client half left for the lazy
    // `@solidjs/web/frames/trace` chunk (solid's materializer + the plugin's
    // revive walk, memo and marker test: -951 B minified / -239 B brotli,
    // measured on an edited dist copy); the trigger left behind — the loader
    // entry and the container probe, the held-set predicate (`needsTrace`:
    // the marker walk while the tier is absent), the `claiming` thread and
    // the held-record mount — costs +467 / +156. Still 76 B over the 13.79 KB
    // cap by Phase A's and B's own bytes (their notes); the minified size is
    // below the recorded 43,414 B, so the gate passes by its minified rule.
    // Cap unchanged (over it); recorded minified lowered to 42,968 B (the
    // ratchet: a cap not lowered only ever has its recorded minified
    // lowered).
    // Frames savings pass C4 — the regions tier (2026-10-06): 13.79 -> 13.64 KB,
    // measured at 13,629 B against the C3 head 89954fa1b's 13,866 (-237 B;
    // -1,078 B minified, 42,968 -> 41,890) and `next` @ 9d89df731's 13,787
    // (-158 B; -1,524 B minified). Nested server-content regions left for the
    // lazy `@solidjs/web/frames/regions` chunk (the per-frame region cache,
    // discovery in an adopted interior, the `{$frame}` arm of arg
    // resolution with the wire-name rename, the bind of a frame over each
    // region element, disposal: -1,596 B minified / -423 B brotli, measured
    // on an edited dist copy); the glue left behind — the installed-module
    // table, the loader entry, the `needsRegions` wait at the fresh-mount
    // and update sites, the tier calls at bind / resolve / unmount / the
    // staged preview, the `options` getter and the `parent` thread-up —
    // costs +518 / +186. First time under the cap since Phase A: cap set at
    // measured + 10 B at the 0.01 KB step (the ratchet); recorded minified
    // 41,890 B.
    // Frames savings pass C5 — the assets tier (2026-10-06, measured on its
    // own branch off the C3 head): 13,332 B against 89954fa1b's 13,866
    // (-534 B; -1,913 B minified, 42,968 -> 41,055) and `next` @ 9d89df731's
    // 13,787 (-455 B; -2,359 B minified). The head mirror a segment's assets
    // record drives (the stylesheet gate, module / typed preloads, inline
    // styles) left for the lazy `@solidjs/web/frames/assets` chunk (2,040 B
    // minified / 783 B brotli); the whole group measured -2,419 / -666 on an
    // edited dist copy, and what stays eager — the record cases (+208 min),
    // the reveal-readiness term with the load trigger and the assets walk's
    // dispatch (+300 min) — costs +508 / +131.
    // C5 follow-up (2026-10-06): the readiness term holds a segment whose
    // record carries INLINE styles too while the tier is absent (its
    // `<style>` is the tier's to land — revealing before the install was the
    // unstyled window the term exists to prevent). Measured on the edited
    // dist first: +22 min / +14 br; built the same on C5's branch, 13,346 B
    // (41,077 B minified).
    // Frames savings pass — Phases B + C3 + C4 + C5 integrated
    // (2026-10-06, `wip/frames-tiers-integration`): 13.35 -> 13.10 KB,
    // measured at 13,083 B (40,000 B minified) against the Phase A base
    // 0aab93230's 13,804 (-721 B; -2,979 B minified, 42,979 -> 40,000) and
    // `next` @ 9d89df731's 13,787 (-704 B; -3,414 B minified). The four
    // steps' minified deltas sum to -2,980; the integration's one byte is
    // the dispatch unification (C4's installed-module table folded into
    // C5's resident stamp, `tierLoads[name].r = module`). Cap set at
    // measured + 10 B at the 0.01 KB step (the ratchet); recorded minified
    // 40,000 B.
    // Frames savings pass C6 (2026-10-06, the bind tier): 13.10 -> 11.92 KB,
    // measured at 11,901 B (36,007 B minified) against the integration base
    // 6b7213d64's 13,086 (-1,185 B; -4,005 B minified, 40,012 -> 36,007)
    // and `next` @ 9d89df731's 13,787 (-1,886 B; -7,407 B minified).
    // Binding-slot positions — the consumer walk, the per-frame consumer
    // sets and rebinders, the owned-position arms of the morph, the fill's
    // bind (`assign` with it) — are `bind.js` (4,771 B minified / 1,844 B
    // brotli, lazy, not counted). The eager client keeps the marker
    // detection at the walk (`hasSlotMarker` → the 3.1 hold), the text-pair
    // arm of `reconcileChildren` (a client-owned text node must survive a
    // morph the tier has not seen — the pin at frames-binding-slots "a
    // refetch re-sends the empty pairs"), `isAsyncValue` (shared with the
    // tier through the entry) and the loader entry. The delegated-event
    // replay window is the server's ` _hk` stamp on event-slot consumers
    // (0 eager bytes; +106 min / +48 br in the chunk). Cap set at measured
    // + 10 B at the 0.01 KB step (the ratchet); recorded minified 36,007 B.
    // Frames residue pass, step 1 (2026-10-06): 11.92 -> 11.67 KB, measured
    // at 11,654 B (35,250 B minified): the D list without the mirror
    // (`documentAddress`, one dispose map, the zombie heuristic + `#slotNodes`,
    // the default reveal seam, `showing`'s brand), `FRAME_HAVE_*` off the
    // entry's export list, and the lean re-ask (`ctx.retry` from the sf
    // client in place of the RPC-seam re-ask) — −757 min / −247 br. The
    // capture arm stays (pinned by `lifecycle-matrix/remount`). Cap set at
    // measured + 10 B at the 0.01 KB step (the ratchet); recorded minified
    // 35,250 B.
    // Frames residue pass, step 3 (2026-10-06): 11.67 -> 11.38 KB, measured
    // at 11,367 B (34,272 B minified): every fill through `insert` — the
    // Solid binding's static path (`normalizeSlotContent`,
    // `isReactiveContent`, `settle`) and the runtime's own range writer
    // (`#replaceRange`, the returned-nodes path) gone, the fill owns its
    // range through `ctx.range`; the runtime's never-used comment-marker
    // range mode (`#start` / `#end`) gone, the frame element IS the range —
    // −978 min / −287 br. Cap set at measured + 10 B at the 0.01 KB step
    // (the ratchet); recorded minified 34,272 B.
    // Frames residue pass, step 4 (2026-10-06): 11.38 -> 11.21 KB, measured
    // at 11,193 B (33,767 B minified): S-ref's pending read moved into the
    // lazy decode table — a `{$ref}` to a key the response has not
    // delivered is answered by the table with a promise it settles at the
    // key's `data` chunk and rejects when the response ends (`closeData`);
    // the host's `pendingRef` / `settleWait` / per-store waits are gone,
    // what stays eager is the `record.pending` count and one fan-out
    // helper — −505 min / −174 br (the decode chunk, lazy, +420 / +161).
    // Cap set at measured + 10 B at the 0.01 KB step (the ratchet);
    // recorded minified 33,767 B.
    // Frames savings pass, C2 (2026-10-07): 11.21 -> 10.90 KB, measured at
    // 10,888 B (32,802 B minified): the live wire moved into a lazy tier
    // (`wire.js`, 1,922 / 934, reported not counted) — the connection
    // bookkeeping (open-frame count, join of two loops on one address,
    // supersession cancel), the have-list ledger and its encoder, the
    // resume shape; what stays eager is the arm that awaits the tier's
    // residency and the preload-at-call hook (`responseHandler.onLive`),
    // ≈ +467 min / +162 br of carrier over the −1,432 / −472 ceiling —
    // −965 min / −305 br. Cap set at measured + 10 B at the 0.01 KB step
    // (the ratchet); recorded minified 32,802 B.
    // Frames tiers, merged onto `next` @ 3c1d51267 (#3860, 2026-10-07):
    // `next`'s 14.02 KB -> 11.13 KB, measured at 11,112 B by CI (Size run
    // 37671002618) against `next`'s 14,012 (-2,900 B; -10,178 B minified,
    // 43,596 -> 33,418). The branch's own ratchets above were measured on
    // its pre-merge base; `next`'s bytes since (#3846's ChunkReader, #3865,
    // #3874) land under them (+616 B minified, +224 B brotli over the C2
    // note's 32,802 / 10,888). Cap set at measured + 10 B rounded up to
    // 0.01 KB; recorded minified 33,418 B.
    // Size-Exception (frames: announcement-gated slot/region scans, one
    // TreeWalker pass for `collectSlots`, #3913, 2026-10-08): 11.13 -> 11.28 KB,
    // measured at 11,264 B by CI (Size run 37756065705) against `next` @
    // 8d23a5a13's 11,112 (+152 B; 134 B over the cap; +333 B minified,
    // 33,418 -> 33,751; recorded 33,418 -> 33,751) — the adopt-time walk's
    // `_s:` marker scan gated on the page's `sc:tiers` announcement (an
    // announced page that did not name `bind` is never scanned for binding
    // slots, never loads the tier), and the recursive per-node walk replaced
    // by one `TreeWalker` by `whatToShow` (comments; elements only when
    // markers may exist) with a `startsWith("slot:")` test before the regex.
    // The gate expression alone is ≈ 75 B minified, so no variant of the
    // change fit the 20 B allowance; the gate-only variant (+94 B minified,
    // under the cap) was measured at 9.92 ms against this one's 5.35 ms on
    // the HN twins' story page (`next`: 14.23 ms). Cap set at measured + 10 B
    // rounded up to 0.01 KB. Accepted by the maintainer (2026-10-08, "perf is
    // important enough — it's the point here": the full walker variant).
    // Size-Exception (hydration: gather hydratable nodes once per adoption,
    // #3916, 2026-10-08, stacked on #3913): 11.28 -> 11.39 KB, measured at
    // 11,375 B by CI (Size run 37765150570) against #3913's e9c233c81's
    // 11,264 (+111 B; 95 B over the cap; +361 B minified, 33,751 -> 34,112;
    // recorded 33,751 -> 34,112; the two PRs together: +263 B brotli / +694 B
    // minified over `next` @ 8d23a5a13's 11,112 / 33,418) — `adoptBoundary`
    // builds the boundary's claim index at adoption (one `[_hk]` query over
    // the adopted element, every keyed node bucketed by its occurrence
    // prefix — the key's last dash), the window's `gather(id)` is a map
    // lookup narrowed by `startsWith` to nodes still in the document, and
    // the fragment-reveal callback extends the index with the revealed
    // parent before the apply — in place of one `querySelectorAll('[_hk^=…]')`
    // over the whole hydration root per occurrence (652 on the HN twins'
    // story page: `gatherHydratable` 42–52 ms -> < 1 ms, total hydration
    // ≈ 77 -> ≈ 42 ms). The `[_hk^=…]` selector path stays for the streamed
    // boundary's resume at page level, so the index is additive. Cap set at
    // measured + 10 B rounded up to 0.01 KB. Accepted by the maintainer
    // (2026-10-08, "perf is important enough — it's the point here").
    // #3889 (2026-10-08): measured at 11,406 B brotli / 34,172 B minified by CI
    // (Size run 37873449521). Cap set to that brotli size, rounded up to 0.01 KB.
    // #3904 (2026-10-09): measured at 11,426 B brotli / 34,211 B minified by CI
    // (Size run 37980542815) against the 11.41 KB / 34,172 B cap — 16 B over
    // the brotli cap, +39 B minified (19 B past the 20 B allowance), +44 B
    // minified over the PR base. The frames client calls
    // installServerComponentHydration from installRevealHook. Cap set to that
    // measurement, not above it.
    // Nested-region claim dedupe (2026-10-14): measured at 11,461 B brotli /
    // 34,318 B minified locally against the 11.426 KB / 34,211 B cap (+35 B
    // brotli, +107 B minified). Adopting a slot region swept every claimable
    // element inside it, and each enclosing region's frame swept it again,
    // so a link N regions deep was claimed N + 1 times (the router re-parses
    // and re-matches its URL on every claim: ~116 ms at 4x CPU on the HN
    // story page with a client toggle per comment). `adoptedBy` records
    // which live frame's adoption claimed an element; other adoption sweeps
    // skip it. Cap set to that measurement, not above it.
    // #4042 (2026-10-14): measured at 11,495 B brotli / 34,411 B minified
    // locally on top of the claim dedupe (+34 B brotli, +93 B minified). A
    // document mount picks the unclaimed site whose `data-fa` matches its
    // call's arguments, so sites minted out of mount order bind their own
    // frames. Cap set to that measurement, not above it. Accepted by the
    // maintainer (2026-10-14).
    // #4033 (2026-10-14): measured at 11,522 B brotli / 34,465 B minified
    // locally (+27 B brotli, +54 B minified). A boundary wait made under a
    // hydration trace is not cached, and waits are released when hydration
    // ends as well as on reveals, so a data server function called during
    // hydration reaches the network. Cap set to that measurement, not above
    // it. Accepted by the maintainer (2026-10-14).
    // Bind-tier single scan (2026-10-14): measured at 11,509 B brotli /
    // 34,449 B minified locally (+14 B brotli, +38 B minified). While the bind
    // tier is loading but not resident, the slot sync marks the frame held
    // and walks comments only instead of scanning every element for `_s:*`
    // attributes; the install's flush does the one scan with the tier in
    // place (HN story page with binding slots: 20,750 -> 10,375 elements
    // visited, 15,308 -> 7,658 attribute reads). Cap set to that
    // measurement, not above it. Accepted by the maintainer (2026-10-14).
    // The final shape (the check moved into the sync, leaving the walk as it
    // was) measures 11,515 B brotli / 34,445 B minified: within the minified
    // allowance, so the cap stays. On top of #4033 (merged first): measured
    // at 11,540 B brotli / 34,499 B minified (+18 B brotli, +34 B minified
    // over 11,522 / 34,465). Accepted by the maintainer (2026-10-14).
    // Scoped slot sync for live writes (2026-10-14): measured at 11,715 B
    // brotli / 35,056 B minified locally (+175 B brotli, +557 B minified).
    // Every write re-walked the whole frame and re-parsed every binding
    // marker, and every live-hole apply searched the frame for its marker,
    // so a live stream's per-write client cost grew with everything the
    // frame showed. Now a write that is not a root morph, a reveal or an
    // empty write walks only the ranges its holes morphed (the reuse itself
    // is the lazy bind tier's), and hole markers are cached between applies.
    // Chat example, 12 KB replies at 4x CPU, walk self time per reply:
    // 0.34 / 0.78 / 1.03 / 1.58 s with 0-3 prior replies -> 0.18 / 0.22 /
    // 0.19 / 0.28 s. Cap set to that measurement, not above it.
    // Row ops for live `For` holes (#4064, 2026-10-14): measured at 11,838 B
    // brotli / 35,395 B minified (+123 B brotli, +339 B minified). On a live
    // response, a sweep that changed some rows of a `For` hole sends just
    // those rows, against the digest of what the client shows; the eager
    // client checks the range shows that base and hands the rows to the
    // lazy wire tier, which morphs only their ranges. A range showing
    // anything else resumes the live connection, which re-sends the hole
    // whole. server-dbmon, 4x CPU, 5 ticks/s, main-thread busy ms/s with
    // 10% of rows changing: 100 rows 305-319 -> 231-342; 400 rows 933-1001
    // (saturated) -> 551-825. Wire (brotli q5) 1.7-1.9 -> 1.5-1.6 KB/s at
    // 100 rows, 6.8-8.1 -> 5.1-6.0 KB/s at 400. Cap set to that measurement.
    // Morph drops a stale text node (2026-10-15): +71 B minified. When a
    // text hole empties (`<!--$--><!--/-->` has no text node), the reconcile
    // removed nothing and relocated the next element in front of the stale
    // text, so every cell that emptied re-inserted its following subtree.
    // server-dbmon, 400 rows, 10% changing, 4x CPU: 28 popover subtrees
    // re-inserted per tick -> 0; main-thread busy 771-910 -> 571-705 ms/s.
    // Measured at 11,856 B brotli / 35,466 B minified. Cap set to that
    // measurement.
    // Morph skips an identical subtree (2026-10-15): +28 B minified. A
    // whole-range morph walked every unchanged element in JS; one native
    // `isEqualNode` compare now skips it. server-dbmon, row ops off, 4x CPU:
    // busy 340-429 -> 214-339 ms/s at 100 rows / 10%; 400 rows no longer
    // saturates. Measured at
    // 11,873 B brotli / 35,494 B minified; cap set to that measurement. Accepted by the maintainer (2026-10-15).
    // Size-Exception (deferred hydration of slot occurrences, #4120, 2026-10-16):
    // 11.873 -> 12.80 KB, measured at 12,790 B brotli / 38,500 B minified
    // (recorded 35,494). The adoption pass mounts no slot occurrence; an event,
    // a write or idle slices after load mount them. HN story page, 4x CPU: script
    // blocking at load 178 -> 22 ms (binding slots 78, SPA 301). Cap at measured
    // + 10 B rounded up to 0.01 KB. Accepted by the maintainer (2026-10-16).
    // Binding slots removed (2026-10-16): 12.80 KB -> 12.16 KB, measured
    // locally (linux) at 12,149 B brotli / 36,598 B minified
    // (-641 B brotli / -1,902 B minified against the
    // #4120 head's 12,790 / 38,500).
    // Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Size-Exception (slots in live holes, merged onto the binding-slot removal,
    // 2026-10-17): 12.16 -> 12.23 KB, measured at 12,216 B brotli / 36,842 B
    // minified against this branch's 12,149 / 36,598 (+67 B; +244 B minified). A
    // re-run live hole's markup is morphed against the displaced-range index, so
    // slot occurrences that survive stay mounted, new ones mount and dropped
    // ones dispose; deferred, an occurrence not mounted yet keeps the record its
    // markup was rendered from. Cap at measured + 10 B rounded up to 0.01 KB.
    // Size-Exception (nested slot fills see the enclosing fill's context,
    // 2026-10-17, over next @ 7010268d): 12.23 -> 12.25 KB, measured at
    // 12,235 B brotli / 36,845 B minified (+19 B brotli, +3 B minified). A fill
    // in a region mounts under the owner that placed it (the regions tier's
    // placement), and a fill's two claim windows share one claim owner. Cap at
    // measured + 10 B rounded up to 0.01 KB.
    // record-only writes mount from the last slot walk (#4139, 2026-10-18): 12.25 -> 12.37 KB, measured locally at 12,359 B brotli / 37,310 B minified (+465 B minified over the recorded size): a write carrying only slot records mounts the occurrences it names from the frame's cached walk instead of walking the frame again (eager hydration of a 400-slot page walked it 401 times). Accepted by the maintainer (2026-10-18). Cap at measured + 10 B rounded up to 0.01 KB.
    // Flush content passes walk only non-slot keys (#4139, 2026-10-18): 12.37 KB -> 12.46 KB, measured locally at 12,445 B brotli / 37,516 B minified (+206 B minified over the recorded size): a document's slot record writes no longer each enumerate the whole record store; shop page JS at 4x, eager 564 -> 361 ms, deferred 516 -> 375. Accepted by the maintainer (2026-10-18). Cap at measured + 10 B rounded up to 0.01 KB.
    // Size-Exception (dependency edges for deferred hydration, 2026-10-17, over
    // next @ fb498491): 12.25 -> 12.80 KB, measured locally (linux) at 12,784 B
    // brotli / 38,793 B minified against next's 12,235 / 36,845 (+549 B; +1948
    // B minified). Deferred hydration mounts only the slot occurrences the
    // server recorded as readers of the written signal or store (an index built
    // from the per-frame `sc:deps` records), falling back to mounting
    // everything on an unnamed, wide or unrecorded write; a dev-only check
    // warns when a mount reads a signal its record lacks. The plain-signal
    // namer (`<owner id>~<n>`, restarted on each owner pass) ships with the
    // frames client, which installs it into a null-checked slot in
    // createSignal; a plain store goes by its root's name on the same count
    // (createStore calls the same slot, and the write hook resolves a store
    // proxy or property node to it); signals and app scenarios keep their
    // minified size, except the compiled hydrating app (+3 B: a store setter
    // hands its proxy to the write hook). Cap at measured + 10 B rounded up to
    // 0.01 KB; recorded minified = measured.
    // Re-measured after merging next @ ed51af36 (#4139 landed first): 12.80 KB -> 12.99 KB, measured locally (linux) at 12,980 B brotli / 39,466 B minified; the edges growth over that next is unchanged in kind. Accepted by the maintainer (2026-10-19). Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Live holes into the lazy `wire` tier (2026-10-19, over next @ a9f7e2d7): 12.99 KB -> 12.72 KB, measured locally (linux) at 12,704 B brotli / 38,357 B minified. The hole and attr-hole appliers move out of the eager frames client into `wire`, which loads only when a response or document has a live hole. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Morph into the lazy `wire` tier (2026-10-19, over the live-holes cut): 12.72 KB -> 11.96 KB, measured locally (linux) at 11,943 B brotli / 35,581 B minified. The range morph (`reconcileChildren`, grafts, keyed range moves) leaves the eager frames client; it runs only when content lands over content, and a frame call on a page that shows frames starts the tier load with its request. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Records on the wire (2026-10-19, over next @ 2aa9e86a): 11.96 KB -> 11.76 KB, measured locally (linux) at 11,745 B brotli / 34,852 B minified. The frames stream carries versioned record batches (`{ id, version, r }`) the host writes as they arrive; the client's chunk-to-record translation (`chunkToRecords`) moves to the server's encoder. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Re-recorded on next @ 7ad2342c (2026-10-19, accepted by the maintainer): recorded minified 34,852 -> 34,886 B, measured locally (linux) at 11,754 B brotli. #4154 recorded its sizes one commit before its final head, so next sat 34 B or more over the recorded minified and brotli noise failed unrelated PRs. Cap unchanged.
    // Batch re-record (2026-10-29, over next @ 3b7ea81c): 11.76 -> 11.77 KB, recorded minified 34,886 -> 34,886 B (+0 B), measured in CI at 11,754 B brotli. Growth is the 2026-10-29 bug-fix batch (#4401, #4397, #4383, #4393, #4406); the maintainer asked for one re-record on next after it (2026-10-29). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // 2026-11-13 (the frames client parses server HTML through the app's Trusted Types policy, over next @ f00ce6f52, measured locally): 11.77 KB -> 11.80 KB, recorded minified 34,886 -> 34,948 B (+62 B), measured at 11,784 B brotli. `parseFragment` assigns what an installed wrap returns (frame-client.ts `setTrustedHTML`), and the client entry installs `trustedHTML` from `@solidjs/web`, which is the policy `setTrustedTypesPolicy` set. Every page scenario carries the same wiring (+62 to +76 B minified); the frozen floors stay under their caps and the compiled live page is re-recorded with this; a compiled page with no server components is unchanged (0 B). Cap at measured + 10 B rounded up to 0.01 KB.
    // 2026-12-04 (#5319 for #5284: the frame-address argument digest quotes strings and keys, names a class instance by its own string form, and folds with FNV-1a, so different arguments no longer share an address; +110 B minified on every page with the frames client; CI size head job 144913328286 on 4a37e13, over main @ 6e6963b): 11.80 KB -> 11.82 KB, recorded minified 34,948 -> 35,078 B, measured at 11,809 B brotli. Accepted by the maintainer (2026-12-04, decision card "Accept and raise the cap"). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // 2026-12-22 (#5544 for #5282: a server component's root-level stylesheets are inserted and gate the root's reveal on a frame-stream mount, as a segment's do; frame-client.ts `unstyled`, shared with #segmentReady; +37 B minified on every page with the frames client; CI size check job 157581970724 on f37ba15, over main @ 3f71998; accepted by the maintainer 2026-12-22, decision card "Accept and raise caps"): 11.82 KB -> 11.84 KB, recorded minified 35,078 -> 35,115 B, measured at 11,825 B brotli. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    limit: "11.84 KB",
    capMinified: 35115,
    alias: framesAlias,
    external: framesExternal
  },
  {
    name: "page: base server components (hydrating + dynamic + frames + sf reference)",
    // Size-reduction audit baseline (2026-09-26, next @ 3af4696fb): the
    // whole eager graph of a server-component page with no client stores.
    // Per-package (minified, attribute.mjs): signals 64.8K, frames client
    // 31.8K, web 20.2K, solid-js 15.8K, sf client 12.7K. Two of those are known
    // eager costs the audit's packaging tier removes — the frames client
    // installing the container-trace materializer at load (the store engine,
    // ~7.1 KB brotli of this number) and dynamic()'s string-tag branch
    // retaining the spread attribute runtime (~4.3 KB). This cap is a
    // baseline to cut from, not headroom to grow into.
    // Rebased onto `next` @ 3af4696fb (2026-09-26): 46,757 -> 46,852 B
    // (+95 B) — #3671's async dynamic() landing serialization/adoption in
    // web and solid-js, and #3670's draft-visibility twin in the store.
    // Size-Exception (#3678, 2026-09-26): 46.86 -> 46.88 KB, measured at
    // 46,872 B against `next`'s 46,852 (+20 B) — the F3/F5 correctness fix
    // (untracked store reads honour #3331 supersession); accepted by the
    // maintainer. The cap is frozen again at 46.88 KB.
    // Size-Exception (#3684, 2026-09-27): 46.88 -> 46.90 KB, measured at
    // 46,885 B against `next`'s 46,872 (+13 B; 5 B over the cap) — the F6
    // scheduler correctness fix (the full pass's idle test counts staged
    // pending nodes, so a woken transaction cannot adopt another action's
    // bump; +22 B minified in the core); accepted by the maintainer. The cap
    // is frozen again at 46.90 KB.
    // Size-Exception (#3682, 2026-09-27): 46.90 -> 46.95 KB, measured at
    // 46,936 B against `next`'s 46,885 (+51 B; 36 B over the cap) — F1,
    // index-mode mapArray publishes the optimistic frame: `mapArray`'s
    // per-pass pick of the slot writer (+53 B minified in map.js, ~17 B
    // compressed; this page retains no engine). The rest is the signals
    // prop-mangler's per-file name reorder — the same code measured -19 B on
    // this page against the pre-#3684 `next`. Accepted by the maintainer.
    // The cap is frozen again at 46.95 KB.
    path: "sc-base-app.js",
    // Bundler switch, esbuild -> Rolldown 1.2.11 (2026-09-26): 46852 -> 44635 B
    // on the same artifacts (next @ cad2ce724); cap re-based to 44.64 KB, measured
    // rounded up to the next 0.01 kB. Deltas across this line are not comparable.
    // Rebased onto `next` @ ee49b3eee (2026-09-28): 44635 -> 44726 B (+91 B) — the
    // three signals fixes that landed since the switch was measured (#3678 F3/F5,
    // #3684 F6, #3682 F1; the esbuild notes above record them), now Rolldown-measured;
    // cap 44.73 KB, measured rounded up to the next 0.01 kB.
    // Size-Exception (#3689, 2026-09-28): 44.73 -> 44.89 KB, measured at
    // 44,890 B against `next` @ 61a33af5a's 44,726 (+164 B) — wide overlay
    // folds that change the key set rebuild the backing instead of mutating
    // a V8 prototype object (a 400-key record churning 100 keys: 4.7 ms ->
    // 0.22 ms per commit). The store engine reaches this page through the
    // frames client's container-trace materializer (see the baseline note);
    // the `+ createStore` scenario carries the same change at +123 B. The cap
    // is frozen again at 44.89 KB.
    // Size-Exception (#3675, 2026-09-28): 44.89 -> 44.93 KB, measured at
    // 44,929 B against `next` @ fe1eb684f's 44,890 (+39 B; +38 B minified) —
    // `lazy()` renders through `createComponent` instead of a bare `untrack`
    // so its body is labeled for STRICT_READ_UNTRACKED; the hydrating scenario
    // carries the same change at +50 B. Accepted by the maintainer. The cap
    // is frozen again at 44.93 KB.
    // Store key-precision at the held-fold gate (#3688, 2026-09-28): cap
    // unchanged at 44.93 KB, measured at 44,919 B against `next` @
    // b10c8249d's 44,929 (-10 B; +119 B minified). Same store change as the
    // `+ createStore` note, reaching this page through the frames client's
    // container-trace materializer; brotli layout turns the +119 B minified
    // into a saving here. Not ratcheted.
    // Memo lane passes park a lane frame (#3698, 2026-09-28): cap unchanged at
    // 44.93 KB, measured at 44,865 B against `next` @ f1b07761f's 44,919 (-54 B;
    // -3 B minified). The same parking-gate change as the hydrating (no
    // stores) note; brotli layout turns the -3 B minified into a saving on
    // this page. Not ratcheted.
    // Size-Exception (#3704, 2026-09-28): 44.93 -> 45.76 KB,
    // measured at 45,756 B against `next` @ 695836771's 44,865 (+891 B;
    // +3,165 B minified, all of it the frames client) — attribute slots,
    // second form: the per-position binding of a slot's props on server
    // elements, held through the morph paths, replacing the `_bnd` claim
    // sweep (the frames scenario note itemizes it). Accepted by the
    // maintainer. Review fixes, same PR: 45,756 -> 45,761 B (+5 B; +35 B
    // minified — the occurrence's listener detach, frames note), over the
    // rounded cap by 1 B; 45.76 -> 45.77 KB under the same exception. The
    // cap is frozen again at 45.77 KB.
    // Size-Exception (#3706, 2026-09-29): 45.77 -> 45.91 KB, measured at
    // 45,904 B against `next` @ 7f9bd7a6d's 45,761 (+143 B; 134 B over the
    // cap; +582 B minified). Same adoption-hold change as the `+ createStore`
    // note, reaching this page through the frames client's container-trace
    // materializer. Accepted by the maintainer. The cap is frozen again at
    // 45.91 KB.
    // Size-Exception (hydration latch fix, 2026-09-29): 45.91 -> 45.95 KB,
    // measured at 45,943 B against `next` @ bf87f27de's 45,904 (+39 B; +105 B
    // minified). Same latch change as the `+ every store` note. Accepted by
    // the maintainer. The cap is frozen again at 45.95 KB.
    // Size-Exception (fake Promise statics, 2026-09-30): 45.95 -> 46.04 KB,
    // measured at 46,036 B against `next` @ cce43eb44's 45,937 (+99 B; 86 B
    // over the cap; +67 B minified). The hydration trace's fake `Promise`
    // gains `withResolvers` and `try`, so a traced compute calling them
    // adopts the server value instead of throwing out of hydration. About
    // 60 B of the minified cost is the property names. None of ~90
    // equivalent encodings fit the two hydrating and two page caps at once
    // (brotli layout moved each by up to ±100 B); this is the smallest
    // minified form. Accepted by the maintainer. The cap is frozen again at
    // 46.04 KB.
    // Size-Exception (#3714, 2026-09-30): 46.04 ->
    // 46.20 KB, measured at 46,193 B against `next` @ ecb68a18e's 45,934
    // (+259 B; 153 B over the cap; +760 B minified). The frames client's
    // text-position bytes (the frames note, +269 B there); nothing of this
    // page's own. First measured at 46,204 B against #3713 @ 73640f5cd (a
    // 45.95 -> 46.21 KB raise); the base moved under the PR (the fake-
    // `Promise` cap above). Size vetted by the maintainer. The cap is frozen
    // again at 46.20 KB.
    // Size-Exception (#3733, 2026-10-01): 46.20 -> 46.23 KB, measured at
    // 46,227 B against `next` @ 309b08730's 46,193 (+34 B; +52 B minified).
    // Same frame-scoped mask as the core floor note. Accepted by the
    // maintainer. The cap is frozen again at 46.23 KB.
    // Rule B (#3733, 2026-10-01): 46.23 -> 46.20 KB, measured at 46,165 B
    // against `next` @ 3ed381009's 46,227 (-62 B; -80..-82 B minified). Derived
    // writes apply first, then derivations re-run: the frame-scoped mask
    // above is gone (no heap refusal, no `_manualWriteTime`, no
    // `deleteFromHeap` in the setter). Reverts the #3740 raise. The cap is
    // frozen again at 46.20 KB.
    // Size-Exception (#3741, 2026-10-02): 46.20 -> 46.24 KB, measured at
    // 46,240 B against `next` @ 98d35b9bc's 46,181 (+59 B; +1 B minified).
    // `spread` runs its attribute effect before its children insert (the
    // two blocks swap places; no code is added), so a prop getter's
    // hydration id lands where the server's attribute walk takes it. Brotli
    // layout only: three equivalent encodings measured +59..+129 B here and
    // -21..+13 B on the live page; this is the smallest. Accepted by the
    // maintainer. The cap is frozen again at 46.24 KB.
    // Size-Exception (#3749, 2026-10-02): 46.24 -> 46.25 KB, measured at
    // 46,249 B against `next` @ 9e85a092d's 46,240 (+9 B; +92 B minified).
    // While hydrating, an untracked region whose incoming nodes are already
    // children of its parent leaves them in place: a <Loading> claiming its
    // server nodes on a late lazy() resume no longer moves them (focus loss).
    // Twelve equivalent encodings measured; this is the only one over by
    // page base alone. Accepted by the maintainer. The cap is frozen again
    // at 46.25 KB.
    // Lowered (#3774, 2026-10-04): 46.25 -> 44.03 KB (floor-caps.json; the
    // hold model, measured by CI at 22c3d3e14).
    // Size-Exception (#3743, 2026-10-04): 44.03 -> 44.05 KB, measured at
    // 44,031 B against `next` @ 1a3f87fd1's 44,029 (+2 B; 1 B over the cap;
    // -97 B minified). +2 B br / -97 B min — #3743 fold presence diff;
    // brotli layout on the 150 KB bundle. The store engine reaches this
    // page through the frames client's container-trace materializer; the
    // `+ createStore` scenario carries the same change at +5 B / -97 B
    // minified, the live page at -5 B. Cap set at measured + 10 B rounded
    // up to 0.01 KB. Accepted by the maintainer (2026-10-04). The cap is
    // frozen again at 44.05 KB.
    // Size-Exception (#3759, 2026-10-04): 44.05 -> 44.78 KB, measured at
    // 44,762 B against `next` @ bde429992's 44,048 (+714 B; 712 B over the
    // cap; +2,265 B minified, frames client +2,055). The frames client's
    // staging and two-phase landing (the frames note); the frames client
    // imports nothing new, so the remaining ~210 B minified across signals,
    // solid, web and the sf client is attribution drift. Accepted by the
    // maintainer (2026-10-04). The cap is frozen again at 44.78 KB (head +
    // 10 B).
    // Size-Exception (fuzzer F7/F12 fixes, 2026-10-05): 44.78 -> 44.84 KB
    // (floor-caps.json), measured at 44,829 B against `next` @ 6f77b1bde's
    // 44,762 (+67 B; 49 B over the cap; +16 B minified on this page) —
    // fuzzer F7/F12 fixes, +33 B minified in signals (holdFrame lane gate
    // +16, observeFlight first-observer hold +17); brotli layout. Cap set at
    // measured + 10 B rounded up to 0.01 KB. Accepted by the maintainer
    // (2026-10-05). The cap is frozen again at 44.84 KB.
    // Ratchet (2026-10-06, seed, next @ fff1615ee, Size run 37443080193): cap
    // unchanged at 44.84 KB, recorded minified 145,599 B (first record);
    // CI-measured at 44,864 B (145,599 B minified). Lower only: cap at measured
    // + 10 B rounded up to 0.01 KB; recorded minified never raised.
    // Size-Exception (frames A0 correctness pass, 2026-10-06): 44.84 -> 44.89 KB
    // (floor-caps.json), measured at 44,882 B against `next` @ 49a8dca84's
    // 44,864 (+18 B; 42 B over the cap; +158 B minified, 145,599 -> 145,757)
    // — the frames client's net +104 (the frames note: S-flush −187, the C3
    // hold and C5 +291) and the C3 hold's `sharedConfig.holdBoundary` in
    // solid-js (+59, the hydrating floor's note). Cap set at the 0.01 KB step
    // at or below measured + 10 B; recorded minified 145,757 B. Accepted by
    // the maintainer (2026-10-06, "pay the cost for correctness"). The cap is
    // frozen again at 44.89 KB.
    // Size-Exception (#3846, 2026-10-07): 44.89 -> 45.12 KB
    // (floor-caps.json), measured at 45,102 B against `next` @ 721eb0676's
    // 44,968 (+134 B; 212 B over the cap; +519 B minified, 145,757 recorded
    // -> 146,295) — the `ChunkReader` hardening (the frames note). Cap set
    // at measured + 10 B rounded up to 0.01 KB; recorded minified 146,295 B.
    // Accepted by the maintainer (2026-10-07: server-function/frames reader
    // correctness). The cap is frozen again at 45.12 KB.
    // Size-Exception (first-pass lane seating, #3869 — #3835/#3851,
    // 2026-10-07): 45.12 KB -> 45.14 KB (floor-caps.json), measured at 45,130
    // B by CI (Size run 37642512669) against `next` @ 53ef0e69e's 45,117 (+13
    // B; 10 B over the cap; +33 B minified, 146,391 -> 146,424; recorded
    // 146,295 -> 146,424) — the signals core: a first pass seated in its
    // creator's guess lane, the verdict-lane filter, lane work over a pending
    // flight entering (#3843), a verdict lane's mount born held for a staged
    // read, and verdict-lane stagedReaders. Cap set at measured + 10 B rounded
    // up to 0.01 KB. Accepted by the maintainer 2026-10-07. The cap is frozen
    // again at 45.14 KB.
    // Frames savings pass C3 — the traces tier (2026-10-06): 44.89 -> 38.61 KB
    // (floor-caps.json), measured at 38,598 B against the Phase B head
    // e05ba0283's 45,210 (-6,612 B; -24,069 B minified, 146,097 -> 122,028)
    // and `next` @ 9d89df731's 44,882 (-6,284 B). The store engine (signals
    // `store/*`), solid's container-trace materializer (its own entry,
    // `solid-js/internal/container-trace`) and the plugin's client half leave
    // this page's eager chunk for `trace.js` — reported above as lazy, not
    // counted, 25,409 B minified / 8,170 B brotli — which the frames client
    // fetches when the document announces the tier (`_$HY.r["sc:tiers"]`) or
    // an adopt-time record's args carry a trace. What stays: the store
    // hydration adapters (`enableHydration`'s on every hydrating page, as
    // before), the store symbols the chunk shares with the eager one, and
    // the tier's trigger in the frames client (its note). Cap set at measured
    // + 10 B at the 0.01 KB step (the ratchet); recorded minified 122,028 B.
    // Frames savings pass C4 — the regions tier (2026-10-06): 38.61 -> 38.33 KB
    // (floor-caps.json), measured at 38,317 B against the C3 head
    // 89954fa1b's 38,598 (-281 B; -1,083 B minified, 122,028 -> 120,945) and
    // `next` @ 9d89df731's 44,882 (-6,565 B). Nested server-content regions
    // leave this page's eager chunk for `regions.js` — reported above as
    // lazy, not counted, 1,872 B minified / 805 B brotli — which the frames
    // client fetches when the document announces the tier or a record names
    // a `{$frame}` region (the frames note). Cap set at measured + 10 B at
    // the 0.01 KB step (the ratchet); recorded minified 120,945 B.
    // Frames savings pass C5 — the assets tier (2026-10-06, measured on its
    // own branch off the C3 head): 37,970 B (120,102 B minified): -628 /
    // -1,926 against the C3 head, -6,912 / -25,655 against `next` @
    // 9d89df731. The head mirror leaves for the lazy `assets.js` chunk
    // (783 B brotli, reported, not counted). The C5 follow-up (inline styles
    // hold while the tier is absent): 37,969 B (120,124 B minified), +22 min
    // / -1 br.
    // Frames savings pass — Phases B + C3 + C4 + C5 integrated
    // (2026-10-06, `wip/frames-tiers-integration`): 37.98 -> 37.79 KB
    // (floor-caps.json), measured at 37,772 B (119,044 B minified) against
    // the Phase A base 0aab93230's 45,033 (-7,261 B; -26,575 B minified)
    // and `next` @ 9d89df731's 44,882 (-7,110 B; -26,713 B minified). The
    // three tier chunks ride beside the eager one — reported above as lazy,
    // not counted: `trace.js` 25,419 B minified / 8,176 B brotli,
    // `regions.js` 1,872 / 805, `assets.js` 2,040 / 783. Cap set at measured
    // + 10 B at the 0.01 KB step (the ratchet); recorded minified 119,044 B.
    // Frames savings pass C6 (2026-10-06, the bind tier): 37.79 -> 36.66 KB
    // (floor-caps.json), measured at 36,647 B (115,087 B minified) against
    // the integration base 6b7213d64's 37,747 (-1,100 B; -3,969 B minified)
    // and `next` @ 9d89df731's 44,882 (-8,235 B; -30,670 B minified). The
    // fourth tier chunk rides beside the eager one — reported above as
    // lazy, not counted: `bind.js` 4,771 B minified / 1,844 B brotli. Cap
    // set at measured + 10 B at the 0.01 KB step (the ratchet); recorded
    // minified 115,087 B.
    // Frames residue pass, step 1 (2026-10-06): 36.66 -> 36.50 KB, measured
    // at 36,488 B (114,422 B minified): the frames client's D list, the lean
    // re-ask (the sf client carries the `retry` thunks, +≈ 80 B minified,
    // and the page still shrinks) — −665 min / −159 br. Cap set at measured
    // + 10 B at the 0.01 KB step (the ratchet); recorded minified 114,422 B.
    // Frames residue pass, step 3 (2026-10-06): 36.50 -> 36.29 KB, measured
    // at 36,271 B (113,443 B minified): every fill through `insert`, the
    // frame element as the range — −979 min / −217 br. Cap set at measured
    // + 10 B at the 0.01 KB step (the ratchet); recorded minified 113,443 B.
    // Frames residue pass, step 4 (2026-10-06): 36.29 -> 36.09 KB, measured
    // at 36,071 B (112,938 B minified): S-ref's pending read in the decode
    // table (lazy `decode.js` +420 / +161) — −505 min / −200 br. Cap set at
    // measured + 10 B at the 0.01 KB step (the ratchet); recorded minified
    // 112,938 B.
    // Frames savings pass, C2 (2026-10-07): 36.09 -> 35.74 KB, measured at
    // 35,722 B (112,003 B minified): the live wire in a lazy tier (`wire.js`
    // 1,922 / 934, reported not counted) — −935 min / −349 br. Cap set at
    // measured + 10 B at the 0.01 KB step (the ratchet); recorded minified
    // 112,003 B.
    // `dynamicComponent` (B.3-sync, 2026-10-07): 35.74 -> 33.58 KB, measured
    // at 33,570 B (104,586 B minified): the fixture mounts its server
    // component through `dynamicComponent`, the component-only sibling of
    // `dynamic` (documentation/archive/plans/frames-b3-sync.md), so `dynamic`'s
    // string-tag arm — `staticElement`, `createElement`, `spread`, the
    // prop-collection helpers, the SVG/MathML tables — is no longer
    // reachable from this page: −7,417 min / −2,152 br (the edited-dist
    // model said −7,423 / −2,158). `assign` and below stay for the lazy bind
    // chunk. Cap set at measured + 10 B at the 0.01 KB step (the ratchet);
    // recorded minified 104,586 B.
    // Frames tiers, merged onto `next` @ 3c1d51267 (#3860, 2026-10-07):
    // `next`'s 45.14 KB -> 33.92 KB (floor-caps.json), measured at 33,908 B
    // by CI (Size run 37671002618) against `next`'s 45,291 (-11,383 B;
    // -41,032 B minified, 146,284 -> 105,252). `next`'s bytes since the
    // branch's base land under the `dynamicComponent` note's 33,570 /
    // 104,586 (+666 B minified, +338 B brotli). Cap set at measured + 10 B
    // rounded up to 0.01 KB; recorded minified 105,252 B.
    // Size-Exception (frames: announcement-gated slot/region scans, one
    // TreeWalker pass for `collectSlots`, #3913, 2026-10-08): 33.92 -> 34.06 KB
    // (floor-caps.json), measured at 34,047 B by CI (Size run 37756065705)
    // against `next` @ 8d23a5a13's 33,910 (+137 B; 127 B over the cap; +334 B
    // minified, 105,413 -> 105,747; recorded 105,252 -> 105,747) — the frames
    // client's bytes from the frames eager note above (the `sc:tiers`-gated
    // marker scan, the `TreeWalker` walk); this page carries the client
    // whole. Cap set at measured + 10 B rounded up to 0.01 KB. Accepted by
    // the maintainer (2026-10-08, "perf is important enough — it's the point
    // here"): `collectSlots` 14.23 -> 5.35 ms on the HN twins' story page.
    // The cap is frozen again at 34.06 KB.
    // Size-Exception (hydration: gather hydratable nodes once per adoption,
    // #3916, 2026-10-08, stacked on #3913): 34.06 -> 34.22 KB
    // (floor-caps.json), measured at 34,209 B by CI (Size run 37765150570)
    // against #3913's e9c233c81's 34,047 (+162 B; 149 B over the cap; +360 B
    // minified, 105,747 -> 106,107; recorded 105,747 -> 106,107; the two PRs
    // together: +299 B brotli / +694 B minified over `next` @ 8d23a5a13's
    // 33,910 / 105,413) — the adoption-time claim index from the frames
    // eager note (the frames client carries the index; `@solidjs/web`'s
    // page-level gather and resume path are unchanged, comments only — the
    // non-SC hydrating scenarios measure 0). Cap set at
    // measured + 10 B rounded up to 0.01 KB. Accepted by the maintainer
    // (2026-10-08, "perf is important enough — it's the point here"): total
    // hydration ≈ 77 -> ≈ 42 ms on the HN twins' story page. The cap is
    // frozen again at 34.22 KB.
    // Size-Exception (#3928, 2026-10-09): 34.22 -> 34.334 KB (floor-caps.json),
    // merged with next @ 617d19511 and measured at 34,334 B (106,704 B
    // minified). A select value is reapplied when its options arrive,
    // including multiple. Cap set to that brotli, not above it. Hello world
    // on this merge is 9,939 B, under the 9.94 KB floor and under 10 KB.
    // Size-Exception (morph drops a stale text node, 2026-10-15): +71 B
    // minified on the frozen page floor. When a
    // text hole empties (`<!--$--><!--/-->` has no text node), the reconcile
    // removed nothing and relocated the next element in front of the stale
    // text, so every cell that emptied re-inserted its following subtree.
    // server-dbmon, 400 rows, 10% changing, 4x CPU: 28 popover subtrees
    // re-inserted per tick -> 0; main-thread busy 771-910 -> 571-705 ms/s.
    // Recorded minified (floor-caps.json) 106,704 -> 106,772; the brotli cap
    // is unchanged. Accepted by the maintainer (2026-10-15).
    // Ratchet up (2026-10-15, merged with next @ b8617ecd): 106,772 -> 106,786
    // recorded minified (floor-caps.json; the brotli cap is unchanged), re-recorded at what the tree measures after
    // createDeferred (#4067) landed in the signals core. Accepted by the
    // maintainer (2026-10-15, "Ratchet up").
    // Morph skips an identical subtree (2026-10-15): +28 B minified. A
    // whole-range morph walked every unchanged element in JS; one native
    // `isEqualNode` compare now skips it. server-dbmon, row ops off, 4x CPU:
    // busy 340-429 -> 214-339 ms/s at 100 rows / 10%; 400 rows no longer
    // saturates. Size-Exception:
    // recorded minified (floor-caps.json) 106,786 -> 106,814; brotli cap unchanged. Accepted by the maintainer (2026-10-15).
    // Size-Exception (a held error waits for its frame, D-41, #4085, 2026-10-15):
    // 34.33 -> 34.89 KB, measured locally at 34875 B against `next` @
    // 4a1ed17's 34745 (+130 B; +432 B minified, 106814 ->
    // 107246) — the signals core: an error a held node finds is staged like a
    // value and published at its frame's commit, a shown error stays the
    // display through its retry, `latest` throws a staged error. Cap set at
    // measured + 10 B rounded up to 0.01 KB. Accepted by the maintainer
    // 2026-10-15 (golf first, then raise by what is left).
    // Ratchet (2026-10-15): 34.89 KB -> 34.62 KB, recorded minified 107,246 ->
    // 106,175 B; measured locally (linux) at 34,601 B (106,175 B minified).
    // Lower only: cap at measured + 10 B rounded up to 0.01 KB; recorded
    // minified never raised.
    // Size-Exception (deferred hydration of slot occurrences, #4120, 2026-10-16):
    // 34.620 -> 35.43 KB, measured at 35,418 B brotli / 109,143 B minified
    // (recorded 106,175). The adoption pass mounts no slot occurrence; an event,
    // a write or idle slices after load mount them. HN story page, 4x CPU: script
    // blocking at load 178 -> 22 ms (binding slots 78, SPA 301). Cap at measured
    // + 10 B rounded up to 0.01 KB. Accepted by the maintainer (2026-10-16).
    // Binding slots removed (2026-10-16): 35.43 KB -> 33.04 KB, measured
    // locally (linux) at 33,027 B brotli / 101,716 B minified
    // (-2,391 B brotli / -7,427 B minified against the
    // #4120 head's 35,418 / 109,143). The lazy `bind.js` (6,859 B minified / 2,544 B brotli) is gone too.
    // Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Size-Exception (slots in live holes, merged onto the binding-slot removal,
    // 2026-10-17): 33.04 -> 33.08 KB, measured at 33,070 B brotli / 101,960 B
    // minified against this branch's 33,027 / 101,716 (+43 B; +244 B minified).
    // A re-run live hole's markup is morphed against the displaced-range index,
    // so slot occurrences that survive stay mounted, new ones mount and dropped
    // ones dispose; deferred, an occurrence not mounted yet keeps the record its
    // markup was rendered from. Cap at measured + 10 B rounded up to 0.01 KB.
    // Ratchet (2026-10-17, binding slots removed, #4124, merged over next @
    // 01270641): 35.85 KB -> 33.44 KB, recorded minified 110,156 -> 102,617 B;
    // measured locally (linux) at 33,421 B (102,617 B minified). Lower only:
    // cap at measured + 10 B rounded up to 0.01 KB; recorded minified never
    // raised.
    // Size-Exception (nested slot fills see the enclosing fill's context,
    // 2026-10-17, over next @ 7010268d): 33.44 -> 33.46 KB, measured at
    // 33,441 B brotli / 102,629 B minified (+20 B brotli, +12 B minified). A fill
    // in a region mounts under the owner that placed it (the regions tier's
    // placement), and a fill's two claim windows share one claim owner. Cap
    // (floor-caps.json) at measured + 10 B rounded up to 0.01 KB.
    // Size-Exception (record-only writes mount from the last slot walk,
    // #4139, 2026-10-18): 33.46 -> 33.57 KB, measured locally at 33,555 B
    // brotli / 103,102 B minified (+465 B minified): a write carrying only
    // slot records mounts the occurrences it names from the frame's cached
    // walk instead of walking the frame again. Accepted by the maintainer.
    // Flush content passes walk only non-slot keys (#4139, 2026-10-18): 33.57 KB -> 33.62 KB (floor-caps.json), measured locally at 33,608 B brotli / 103,298 B minified (+196 B minified over the recorded size): a document's slot record writes no longer each enumerate the whole record store; shop page JS at 4x, eager 564 -> 361 ms, deferred 516 -> 375. Accepted by the maintainer (2026-10-18). Cap at measured + 10 B rounded up to 0.01 KB.
    // Size-Exception (dependency edges for deferred hydration, 2026-10-17, over
    // next @ fb498491): 33.46 -> 34.08 KB, measured locally (linux) at 34,065 B
    // brotli / 105,105 B minified against next's 33,441 / 102,629 (+624 B;
    // +2476 B minified). Deferred hydration mounts only the slot occurrences
    // the server recorded as readers of the written signal or store (an index
    // built from the per-frame `sc:deps` records), falling back to mounting
    // everything on an unnamed, wide or unrecorded write; a dev-only check
    // warns when a mount reads a signal its record lacks. The plain-signal
    // namer (`<owner id>~<n>`, restarted on each owner pass) ships with the
    // frames client, which installs it into a null-checked slot in
    // createSignal; a plain store goes by its root's name on the same count
    // (createStore calls the same slot, and the write hook resolves a store
    // proxy or property node to it); signals and app scenarios keep their
    // minified size, except the compiled hydrating app (+3 B: a store setter
    // hands its proxy to the write hook). Cap at measured + 10 B rounded up to
    // 0.01 KB; recorded minified = measured.
    // Re-measured after merging next @ ed51af36 (#4139 landed first): 34.08 KB -> 34.28 KB (floor-caps.json), measured locally (linux) at 34,270 B brotli / 105,776 B minified; the edges growth over that next is unchanged in kind. Accepted by the maintainer (2026-10-19). Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Live holes into the lazy `wire` tier (2026-10-19, over next @ a9f7e2d7): 34.28 KB -> 34.00 KB (floor-caps.json), measured locally (linux) at 33,985 B brotli / 104,663 B minified. The hole and attr-hole appliers move out of the eager frames client into `wire`, which loads only when a response or document has a live hole. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Morph into the lazy `wire` tier (2026-10-19, over the live-holes cut): 34.00 KB -> 33.31 KB (floor-caps.json), measured locally (linux) at 33,294 B brotli / 101,886 B minified. The range morph (`reconcileChildren`, grafts, keyed range moves) leaves the eager frames client; it runs only when content lands over content, and a frame call on a page that shows frames starts the tier load with its request. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Records on the wire (2026-10-19, over next @ 2aa9e86a): 33.31 KB -> 33.12 KB (floor-caps.json), measured locally (linux) at 33,107 B brotli / 101,166 B minified. The frames stream carries versioned record batches (`{ id, version, r }`) the host writes as they arrive; the client's chunk-to-record translation (`chunkToRecords`) moves to the server's encoder. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Re-recorded on next @ 7ad2342c (2026-10-19, accepted by the maintainer): recorded minified 101,166 -> 101,200 B, measured locally (linux) at 33,059 B brotli. #4154 recorded its sizes one commit before its final head, so next sat 34 B or more over the recorded minified and brotli noise failed unrelated PRs. Cap unchanged.
    // Re-recorded on next @ fb6006eb (2026-10-19, accepted by the maintainer): recorded minified 101,200 -> 101,246 B, measured locally (linux) at 33,107 B brotli. #4156 grew this scenario without re-recording it, so next sat past the 20 B minified allowance and brotli noise failed unrelated PRs. Cap unchanged.
    // Lazy memo read through a rebuilt child memo (#4142, 2026-10-19, over next @ a9b9f9e4, accepted by the maintainer): 33.12 -> 33.16 KB, recorded minified 101,246 -> 101,352 B, measured locally (linux) at 33,149 B brotli / 101,352 B minified (+106 B minified over the recorded size): a disposal during a pending pass defers releasing lazy memos until the pass ends, so a memo the rebuilt child reads again is not released and re-run. Correctness; CI re-bases.
    // Every comparator call guarded, default comparators on a fast path (#4111, 2026-10-20, over next @ 6371b910): 33.16 KB -> 33.18 KB, recorded minified 101,352 -> 101,384 B (+32 B), measured in CI at 33,166 B brotli. `isSame` is the one guarded comparator call (a NotReady read is a change, any other throw goes to the node's boundary, A3), with `isEqual` on a fast path so the propagation benches keep next's speed. Size-Exception accepted by the maintainer (2026-10-19). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // Writable memo write clears its error without a torn read (#4110, 2026-10-20, over next @ 7014aca4, accepted by the maintainer): 33.18 -> 33.20 KB, recorded minified 101,384 -> 101,444 B, measured locally (linux) at 33,190 B brotli / 101,444 B minified (+60 B minified over the recorded size), which includes #4163's +9 B merged without re-recording: a write to an errored writable memo recovers it at commit and keeps the error shown until then, and clears an error a pass staged under the same hold. Correctness; matches CI's numbers.
    // Verdict-mount lane provenance for nested first passes (#4166, 2026-10-20, over next @ 5a4b2e85): cap 33.20 KB unchanged, recorded minified 101,444 -> 101,429 B (-15 B), measured in CI at 33,170 B brotli. A module-local laneRoot carries the mount's lane through nested first passes, gated on the lane engine, so bundles without it shrink. Size-Exception accepted by the maintainer (2026-10-20). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // Throwing cleanups no longer abort teardown (#4213, 2026-10-21, over next @ a2a5b6f8): 33.20 KB -> 33.27 KB, recorded minified 101,429 -> 101,526 B (+97 B), measured in CI at 33,255 B brotli. Every onCleanup and effect cleanup runs when one throws; the first error is rethrown by a root's dispose() or at the end of the flush. Size-Exception accepted by the maintainer (2026-10-21). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // Bug-fix batch (2026-10-26, over next @ 95dd480f): frozen floor 33.27 -> 33.36 KB, recorded minified 101,526 -> 101,535 B (+9 B), measured in CI at 33,343 B brotli. Re-recorded with the live-page raise so later PRs measure against next; growth is the 2026-10-26 bug-fix batch (#4279 hydrated Errored, #4281, #4280, #4277, #4278; net of #4261 moveBefore). Size-Exception accepted by the maintainer (2026-10-26). Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Off-screen fallback disposed in the pass that picks content (#4282 / #4268, 2026-10-26, over next @ fbd375d1): 33.36 KB -> 33.37 KB, recorded minified 101,535 -> 101,559 B (+24 B; +24 B over next), (floor-caps.json) measured in CI at 33,359 B brotli. A re-armed Loading disposes a fallback its committed output does not show in that pass, so the fallback's pending render effects stop holding the frame. Size-Exception accepted by the maintainer (2026-10-26). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // A derived store's first landing is loading, not pending (async-gen campaign 1, E3 store twin, 2026-10-28, over next @ 6b792a95, after the landing wake): cap 33.37 KB unchanged (brotli already over it on next at 33,569 B; judged on recorded minified), recorded minified 101,559 B unchanged (frozen floor, floor-caps.json untouched), measured locally (linux) at 33,650 B brotli / 101,392 B minified (+17 B over the wake, +17 B over next). A leaf born staged at a never-committed derive's landing answered `isPending` true for one pass; `nodeValue` now links such a leaf and serves its staging with no verdict, as for a memo born staged (F-9, D-30), and the get trap's absent-key path no longer reads the node before `nodeValue` does. Correctness.
    // A frame node re-run outside its hold re-derives the readers of the staging it replaces (#4378, 2026-10-28, over next @ b68942ca): cap unchanged, recorded minified 101,559 B unchanged, measured locally (linux) at 33,565 B brotli / 101,374 B minified (+16 B minified over next). A held boundary output, and the boundary trees and outputs above it, re-run outside the hold published the committed fallback back unchanged, so their readers kept the hold's stale run of the content and the landing applied it: an empty hole. The re-derive sits in recompute's mainline-publish arm, the one place every frame node drops a staging. Correctness.
    // Batch re-record (2026-10-29, over next @ 3b7ea81c): 33.37 -> 33.78 KB, recorded minified 101,559 -> 101,744 B (+185 B), measured in CI at 33,769 B brotli. Growth is the 2026-10-29 bug-fix batch (#4401, #4397, #4383, #4393, #4406); the maintainer asked for one re-record on next after it (2026-10-29). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // Ratchet (2026-10-29, next @ 5d57e12, after the 2026-10-29 afternoon batch
    // (#4418, #4414)): 33.78 KB -> 33.68 KB, recorded minified 101,744 ->
    // 101,586 B; CI-measured at 33,662 B (101,586 B minified). Lower only: cap
    // at measured + 10 B rounded up to 0.01 KB; recorded minified never raised.
    // Ratchet (2026-10-30, next @ 32163a9, size job 123956613767): 33.68 KB ->
    // 33.66 KB, recorded minified 101,586 -> 101,605 B; CI-measured at 33,645 B
    // (101,605 B minified). Lower only: cap at measured + 10 B rounded up to
    // 0.01 KB; recorded minified never raised.
    // A verdict reader born into a hold reads it whichever flush runs it (#4426, D-25/D-27; re-measured over next @ 9c4e4a8): 33.66 KB -> 33.77 KB, recorded minified 101,605 -> 101,638 B, measured locally (linux) at 33,755 B brotli. `stagedScreen`'s held-node check (+20 B minified in core.js) on top of next's +13 B over this floor's record (#4452); the brotli is layout. Correctness; a frozen floor, Size-Exception in the PR body. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Batch re-record (2026-10-30, over next @ 643a7a7: #4473, #4475, #4478, #4459): cap unchanged at 33.77 KB, recorded minified 101,638 -> 101,675 B (+37 B), measured at 33,735 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-10-30, over next @ b5077ea: #4499, #4500, #4493, #4488, #4498): cap unchanged at 33.77 KB, recorded minified 101,675 -> 101,706 B (+31 B), measured at 33,719 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-10-31, over next @ 6bde511: #4511 after #4514): 33.77 KB -> 33.81 KB, recorded minified 101,706 -> 101,710 B (+4 B), measured at 33,799 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-10-31, over next @ ab3e844: #4519, #4523, #4450, #4522 after #4521): cap unchanged at 33.81 KB, recorded minified 101,710 -> 101,740 B (+30 B), measured at 33,752 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-10-31, over next @ 3a73a36: #4529, #4533, #4494, #4534, #4532): cap unchanged at 33.81 KB, recorded minified 101,740 -> 101,748 B (+8 B), measured locally (linux) at 33,793 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-01, over next @ 77be406, size job 124886513372: #4582, #4583, #4586, #4572, #4567, #4585, #4581): 33.81 KB -> 33.83 KB, recorded minified 101,748 -> 101,539 B (-209 B), measured at 33,818 B brotli. Minified fell 209 B; the brotli over the cap is mangle layout; a frozen floor, Size-Exception in this PR's body. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-01, over next @ 25fb7be, size job 125017213350: #4594): cap unchanged at 33.83 KB, recorded minified 101,539 -> 101,569 B (+30 B), measured at 33,752 B brotli. #4594 (accepted by the maintainer); a frozen floor, Size-Exception in this PR's body. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-02, over next @ a56b10b, size job 125156290178: #4596, #4601, #4602, #4603, #4608): cap unchanged at 33.83 KB, recorded minified 101,569 -> 101,612 B (+43 B), measured at 33,759 B brotli. A frozen floor, Size-Exception in this PR's body. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-02, over next @ 97e1826, size job 125171473550: #4611): 33.83 KB -> 33.91 KB, recorded minified 101,612 -> 101,762 B (+150 B), measured at 33,893 B brotli. A frozen floor, Size-Exception in this PR's body; #4611 (accepted by the maintainer). #4611's growth was accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-02, over next @ f8080f3, size job 125582643125: #4620, #4621, #4604, #4630): cap unchanged at 33.91 KB, recorded minified 101,762 -> 101,797 B (+35 B), measured at 33,866 B brotli. A frozen floor, Size-Exception in this PR's body. #4620 and #4621 were accepted by the maintainer; #4604 and #4630 are size-neutral on the gated rows. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-03, over next @ 885b99b, size job 125684994005: #4633, #4634, #4637): 33.91 KB -> 33.92 KB, recorded minified 101,797 -> 101,947 B (+150 B), measured at 33,901 B brotli. A frozen floor, Size-Exception in this PR's body. #4633, #4634 and #4637 were accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-03, over next @ 6e569c7, size job 125766182293: #4639, #4641): 33.92 KB -> 33.95 KB, recorded minified 101,947 -> 102,026 B (+79 B), measured at 33,932 B brotli. A frozen floor, Size-Exception in this PR's body. #4639 and #4641 were accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-03, over next @ ccfc7ea, size job 125848841075: #4653, #4655, #4657, #4659): 33.95 KB -> 34.11 KB, recorded minified 102,026 -> 102,212 B (+186 B), measured at 34,096 B brotli. A frozen floor, Size-Exception in this PR's body. The growth of #4653, #4655 and #4659 was accepted by the maintainer; #4657 and #4654 are size-neutral on the gated rows. Re-recorded once after the batch, per the batch process.
    // 2026-11-14 (#4850, #4848: when adjustHeight raises a node, liftOwned lifts the computations it owns (through roots) above it, so a binding under a raised branch no longer runs before the branch closes; over next @ ddf8281, size job 132361468878 on 57776c4): frozen floor 34.11 KB -> 34.14 KB (floor-caps.json, Size-Exception in the PR body), recorded minified 102,212 -> 102,003 B, measured at 34,127 B brotli. +102 B minified in every signals bundle. The first version's per-insert owner walk cost 5-7% on CodSpeed; this one benches like next. Growth accepted by the maintainer (2026-11-14).
    // 2026-11-16 (#4908, Milo's lean.test.ts repros: sync glitches S0-S4, netted ticks, held user effects, T1/E1/K1; over next @ 221b5f9, measured locally with the native compiler, which matched CI's size check to the byte on this branch): cap unchanged at 34.14 KB, recorded minified 102,003 -> 102,187 B (+184 B), measured at 34,125 B brotli. Frozen floor (floor-caps.json, Size-Exception in the PR body). Growth accepted by the maintainer (2026-11-16). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // 2026-11-16 (#4908 perf follow-up: the T1 commit drop moved to a cold helper so the commit loop keeps commitPendingNode inlined, CodSpeed update1to1; measured locally, matching CI): cap unchanged at 34.14 KB, recorded minified 102,187 -> 102,220 B (+33 B), measured at 34,107 B brotli. Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // Batch re-record (2026-11-16, over next @ f57cc89, Size run 43933689471: #4930, #4933, #4934, #4942, #4943, #4944, #4945, #4946, #4947, #4948): 34.14 KB -> 34.20 KB, recorded minified 102,220 -> 102,276 B (+56 B), measured in CI at 34,182 B brotli. A frozen floor, Size-Exception in this PR: #4948 (#4927) lane growth plus brotli layout over the batch. Each fix was accepted by the maintainer (2026-11-16). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // 2026-11-18 (#5011, #5017 from #5013: a delegated container's capture listener clears the event-owner mark so a re-dispatched Event runs its handlers again; +89 B minified on every bundle with delegation; CI Size run 44281451857, over main @ e57fc3f): frozen floor 34.20 KB -> 34.21 KB, recorded minified 102,276 -> 102,359 B, measured at 34,199 B brotli. Frozen floor in floor-caps.json, Size-Exception in the PR body. Growth accepted by the maintainer (2026-11-18: "We shouldn't block a good pr on size").
    // 2026-11-26 (re-record on main @ 50a4bfd, CI size job 139854329831 on #5218 (71c1e57), whose tree is main @ 50a4bfd; growth from #4906 (thin store engine), #5209 (prod effect cleanup check) and #5218 (re-park drops a disposed source)): frozen floor 34.21 KB -> 34.24 KB, recorded minified 102,359 -> 102,403 B, measured at 34,225 B brotli. Frozen floor in floor-caps.json, Size-Exception in the PR body. Accepted by the maintainer (2026-11-26). Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Nested Errored release (#5269, 2026-12-02, over main @ a88836f, measured locally with the CI gate): 34.24 KB -> 34.25 KB, recorded minified 102,403 -> 102,498 B (+57 B minified over base, the parent walk in `keeps()`), measured at 34,239 B brotli. A frozen floor, Size-Exception in this PR. Accepted by the maintainer (2026-12-02, "Fine raise cap"; three trims measured, none smaller). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // 2026-12-02 (#5177: a GET server function throws a clear error when its codec arguments encode to multipart (a file among them), and its long-argument POST fallback sends the encoding it already made instead of encoding the arguments again; +106 B minified on every server-function page; re-recorded over main @ 9f7d51d, measured locally with the CI gate): frozen floor 34.25 KB -> 34.31 KB, recorded minified 102,498 -> 102,604 B, measured at 34,295 B brotli (Size-Exception). Accepted by the maintainer (2026-12-02, "as is and we can revisit"). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // 2026-12-04 (#5319 for #5284: the frame-address argument digest quotes strings and keys, names a class instance by its own string form, and folds with FNV-1a, so different arguments no longer share an address; +110 B minified on every page with the frames client; CI size head job 144913328286 on 4a37e13, over main @ 6e6963b): frozen floor 34.31 KB -> 34.36 KB, recorded minified 102,604 -> 102,661 B, measured at 34,343 B brotli. Size-Exception in this PR. Accepted by the maintainer (2026-12-04, decision card "Accept and raise the cap"). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // Hydration completion and resume fixes (#5320 from #5310/#5312, 2026-12-04, over main @ 5a729a9 after #5319, CI Size run 47317857105): 34.36 KB -> 34.42 KB, recorded minified 102,661 -> 102,890 B, measured at 34,407 B brotli. A pending sibling <Loading> boundary keeps its server elements when another resumes first (+146 B minified), and a root waiting on its module preload holds hydration open (GH5, +83 B). Accepted by the maintainer 2026-12-04. A frozen floor, Size-Exception in this PR's body. Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // Re-record after optimism batch 1 (2026-12-15: #5352, #5213, #5421, #5193, #5364, and #5422 carrying #5272 and #5333; CI size head job 152482524015 on 6e32771, over main @ 19c38aa; the maintainer agreed to the re-record 2026-12-15): frozen floor (floor-caps.json) 34.42 -> 34.47 KB, recorded minified 102,890 -> 102,944 B, measured 34,451 B brotli. Size-Exception in the PR.
    // #5448 (2026-12-17, same change, +12 B minified; CI size head job 154661160484 on 87aeb74): frozen floor 34.47 -> 34.49 KB, recorded minified 102,944 -> 102,956 B, measured 34,479 B brotli. Size-Exception in the PR body.
    // #5460 (2026-12-18, carries #5332: a sync optimistic memo's input change holds with its guess, +9 B minified on every bundle; CI size head job 155009722262 on ce7bb68): frozen floor 34.49 -> 34.52 KB, recorded minified 102,956 -> 102,978 B, measured 34,503 B brotli. Size-Exception in the PR body.
    // 2026-12-19 (#5162: a first load under an open action waits for the commit while a render effect outside its boundary still shows the frame before the write (F-1, F-4); boundaries.ts shownOutside, carries #5227; Loading bundles only; growth accepted by the maintainer 2026-12-19, PR #5477): cap 34.52 -> 34.62 KB, recorded minified 102,978 -> 103,451 B, measured 34,607 B brotli.
    // 2026-12-21 (#5523 for #5517/#5519: an Errored keeps its fallback while the reader's source still shows the error (D-41), a Loading while a reader's first run is held (F-4, F-7); +30 B minified on every boundary bundle, brotli mostly layout; CI size head job 157103934420 on 7d2827d, over main @ 3ac4e7b; growth accepted by the maintainer 2026-12-21): frozen floor (floor-caps.json) 34.62 -> 34.73 KB, recorded minified 103,451 -> 103,489 B, measured 34,713 B brotli. Size-Exception in the PR body.
    // 2026-12-25 (batch for #5633-#5639, #5651, #5652: optimistic updates beside held changes, refreshes and errors (#5641-#5647, #5654) and a held error kept past `equals` (#5655, the only one outside the optimistic code, +16 B minified); all nine merged over main @ 9f98d758a, +84 B brotli, +16 B minified; the rest is drift of earlier merges; growth accepted by the maintainer 2026-12-25): cap 34.73 -> 34.77 KB, recorded minified 103,489 -> 103,532 B, measured 34,751 B brotli.
    // 2026-12-25 (batch for #5547, #5118, #5608, #5610, #5614 and two linked guesses in one action (#5657-#5660, #5615, #5611): most of it is the re-ask check that refresh() loads (#5659) and the hydration snapshot read (#5615); measured locally on all six merged together over main @ f3aaac803, +83 B brotli, +66 B minified; growth accepted by the maintainer 2026-12-25): cap 34.77 -> 34.80 KB, recorded minified 103,532 -> 103,548 B, measured 34,788 B brotli.
    limit: floorCaps["page: base server components (hydrating + dynamic + frames + sf reference)"],
    capMinified:
      floorMinified["page: base server components (hydrating + dynamic + frames + sf reference)"],
    alias: pageAlias
  },
  {
    name: "page: live server components (base + live/GET + action + isPending/latest)",
    // Same baseline for the live page: the base page plus the sf client's
    // live loop and GET, `action`, and the verdict (isPending/latest, which
    // the router retains on every real page anyway). Still no client stores.
    // Rebased onto `next` @ 3af4696fb (2026-09-26): 51,103 -> 51,156 B
    // (+53 B), same two commits as the base page.
    // Size-Exception (#3684, 2026-09-27): 51.16 -> 51.23 KB, measured at
    // 51,220 B against `next`'s 51,156 (+64 B; 60 B over a cap `next` sat 4 B
    // under) — the F6 scheduler fix, same +22 B minified as the base page;
    // brotli layout amplifies it here. Accepted by the maintainer. The cap
    // is frozen again at 51.23 KB.
    // Size-Exception (#3682, 2026-09-27): 51.23 -> 51.27 KB, measured at
    // 51,255 B against `next`'s 51,220 (+35 B; 25 B over the cap) — F1: the
    // base page's per-pass pick plus `landOnOverride`'s slot arm (+144 B
    // minified in optimistic.js, ~46 B compressed), which this page retains
    // through `action`. Measured +104 B on this page against the pre-#3684
    // `next` on the same code — prop-mangler layout. Accepted by the
    // maintainer. The cap is frozen again at 51.27 KB.
    path: "sc-live-app.js",
    // Bundler switch, esbuild -> Rolldown 1.2.11 (2026-09-26): 51156 -> 48802 B
    // on the same artifacts (next @ cad2ce724); cap re-based to 48.81 KB, measured
    // rounded up to the next 0.01 kB. Deltas across this line are not comparable.
    // Rebased onto `next` @ ee49b3eee (2026-09-28): 48802 -> 48976 B (+174 B) — the
    // three signals fixes that landed since the switch was measured (#3678 F3/F5,
    // #3684 F6, #3682 F1; the esbuild notes above record them), now Rolldown-measured;
    // cap 48.98 KB, measured rounded up to the next 0.01 kB.
    // Size-Exception (#3689, 2026-09-28): 48.98 -> 49.02 KB, measured at
    // 49,014 B against `next` @ 61a33af5a's 48,976 (+38 B) — the same store
    // change as the base page's note (+164 B there); brotli layout absorbs
    // most of it on this page. The cap is frozen again at 49.02 KB.
    // Size-Exception (#3675, 2026-09-28): 49.02 -> 49.07 KB, measured at
    // 49,066 B against `next` @ fe1eb684f's 49,014 (+52 B; +38 B minified) —
    // the same `lazy()` change as the base page's note (+39 B there); brotli
    // layout amplifies it on this page. Accepted by the maintainer. The cap
    // is frozen again at 49.07 KB.
    // Store key-precision at the held-fold gate (#3688, 2026-09-28): cap
    // unchanged at 49.07 KB, measured at 49,057 B against `next` @
    // b10c8249d's 49,066 (-9 B; +119 B minified). The same store change as
    // the base page's note (-10 B there); brotli layout absorbs it on this
    // page too. Not ratcheted.
    // Size-Exception (#3698, 2026-09-28): 49.07 -> 49.10 KB, measured at
    // 49,094 B against `next` @ f1b07761f's 49,057 (+37 B; 24 B over the cap;
    // -3 B minified) — the same parking-gate change as the hydrating (no
    // stores) note. The change removes code: the base page measures -54 B
    // and the CSR app +5 B on the identical -3 B minified core; brotli layout
    // amplifies it here as #3684's and #3675's did. Accepted by the
    // maintainer. The cap is frozen again at 49.10 KB.
    // Size-Exception (#3704, 2026-09-28): 49.10 -> 49.96 KB,
    // measured at 49,951 B against `next` @ 695836771's 49,094 (+857 B;
    // +3,165 B minified) — the same attribute-slot bytes as the base page;
    // the live path adds nothing of its own. Accepted by the maintainer. The
    // cap is frozen again at 49.96 KB. Review fixes, same PR: 49,951 ->
    // 49,901 B (-50 B; +35 B minified — brotli layout), under the cap.
    // Size-Exception (#3706, 2026-09-29): 49.96 -> 50.09 KB, measured at
    // 50,085 B against `next` @ 7f9bd7a6d's 49,955 (+130 B; 125 B over the
    // cap; +581 B minified). Same adoption-hold change as the base page's
    // note (+143 B there). Accepted by the maintainer. The cap is frozen
    // again at 50.09 KB.
    // Size-Exception (hydration latch fix, 2026-09-29): 50.09 -> 50.12 KB,
    // measured at 50,115 B against `next` @ bf87f27de's 50,085 (+30 B; +105 B
    // minified). Same latch change as the base page's note. Accepted by the
    // maintainer. The cap is frozen again at 50.12 KB.
    // Size-Exception (fake Promise statics, 2026-09-30): 50.12 -> 50.17 KB,
    // measured at 50,166 B against `next` @ cce43eb44's 50,070 (+96 B; 46 B
    // over the cap; +67 B minified). Same fake-`Promise` change as the base
    // page's note. Accepted by the maintainer. The cap is frozen again at
    // 50.17 KB.
    // #3713 (binding-slot execution, 2026-09-30): no cap change. Measured
    // at 50,150 B against `next` @ cce43eb44's 50,070 (+80 B; -5 B
    // minified), a 50.15 KB raise the maintainer accepted; merged with
    // `next` @ 3c1f809ff it measures 50,125 B against that base's 50,166
    // (-41 B; -5 B minified), under the fake-`Promise` cap above. The fill
    // runs once through `assign` instead of a memo and an own listener; the
    // code shrinks, and brotli layout moves the page either way.
    // Size-Exception (#3714, 2026-09-30): 50.17 ->
    // 50.45 KB, measured at 50,442 B against `next` @ ecb68a18e's 50,125
    // (+317 B; 272 B over the cap; +760 B minified). The same text-position
    // bytes as the base page; brotli layout moves them here. First measured
    // at 50,346 B against #3713 @ 73640f5cd's 50,150 (a 50.15 -> 50.35 KB
    // raise); the base moved under the PR (the fake-`Promise` cap above).
    // Size vetted by the maintainer. The cap is frozen again at 50.45 KB.
    // Lowered (#3774, 2026-10-04): 50.45 -> 47.67 KB (floor-caps.json; the
    // hold model, measured by CI at 22c3d3e14).
    // Size-Exception (#3759, 2026-10-04): 47.67 -> 48.45 KB, measured at
    // 48,436 B against `next` @ bde429992's 47,670 (+766 B; 766 B over the
    // cap; +2,265 B minified, frames client +2,044). The same staging bytes
    // as the base page. Accepted by the maintainer (2026-10-04). The cap is
    // frozen again at 48.45 KB (head + 10 B).
    // Size-Exception (fuzzer F7/F12 fixes, 2026-10-05): 48.45 -> 48.47 KB
    // (floor-caps.json), measured at 48,454 B against `next` @ 6f77b1bde's
    // 48,436 (+18 B; 4 B over the cap; +33 B minified) — fuzzer F7/F12
    // fixes, +33 B minified in signals (holdFrame lane gate +16,
    // observeFlight first-observer hold +17); brotli layout. Cap set at
    // measured + 10 B rounded up to 0.01 KB. Accepted by the maintainer
    // (2026-10-05). The cap is frozen again at 48.47 KB.
    // Size-Exception (fuzz Batch A, #3801, 2026-10-05): 48.47 -> 48.51 KB,
    // measured at 48,495 B by CI against `next` @ b0bad0267's 48,454
    // (+41 B; 25 B over the cap; +59 B minified) — fuzz Batch A
    // F3/F4/F9/F10-11/F13 (+56 B minified batch on the core floor: landing
    // re-judge +11, blockedBy errored tail +16, verdict settle +16, born-held
    // lane re-stage +13, verdict pull +1). Cap set at measured + 10 B rounded
    // up to 0.01 KB. Accepted by the maintainer (2026-10-05). The cap is
    // frozen again at 48.51 KB.
    // Ratchet (2026-10-06, seed, next @ fff1615ee, Size run 37443080193): cap
    // unchanged at 48.51 KB, recorded minified 157,562 B (first record);
    // CI-measured at 48,527 B (157,562 B minified). Lower only: cap at measured
    // + 10 B rounded up to 0.01 KB; recorded minified never raised.
    // Size-Exception (frames A0 correctness pass, 2026-10-06): 48.51 -> 48.60 KB
    // (floor-caps.json), measured at 48,595 B against `next` @ 49a8dca84's
    // 48,527 (+68 B; 85 B over the cap; +158 B minified, 157,562 -> 157,720)
    // — the same bytes as the base page (the frames client's net +104, the
    // C3 hold's `sharedConfig.holdBoundary` +59). Cap set at the 0.01 KB step
    // at or below measured + 10 B; recorded minified 157,720 B. Accepted by
    // the maintainer (2026-10-06, "pay the cost for correctness"). The cap is
    // frozen again at 48.60 KB.
    // Size-Exception (#3846, 2026-10-07): 48.60 -> 48.82 KB
    // (floor-caps.json), measured at 48,803 B against `next` @ 721eb0676's
    // 48,573 (+230 B; 203 B over the cap; +519 B minified, 157,720 recorded
    // -> 158,257) — the same bytes as the base page. Cap set at measured +
    // 10 B rounded up to 0.01 KB; recorded minified 158,257 B. Accepted by
    // the maintainer (2026-10-07: server-function/frames reader
    // correctness). The cap is frozen again at 48.82 KB.
    // Size-Exception (L2 fuzz regressions under existing rules, #3853,
    // 2026-10-07): 48.82 -> 48.89 KB (floor-caps.json), measured at 48,873 B
    // by CI (Size run 37599458941) against `next` @ 2eb6e00c0's 48,803
    // (+70 B; 53 B over the cap; +120 B minified, 158,257 -> 158,377) — the
    // signals fixes of the + isPending/latest note, which this page
    // retains. Cap set at measured + 10 B rounded up to 0.01 KB; recorded
    // minified 158,377 B. Accepted by the maintainer 2026-10-07. The cap is
    // frozen again at 48.89 KB.
    // Size-Exception (first-pass lane seating, #3869 — #3835/#3851,
    // 2026-10-07): 48.89 KB -> 48.91 KB (floor-caps.json), measured at 48,892
    // B by CI (Size run 37642512669) against `next` @ 53ef0e69e's 48,831 (+61
    // B; 2 B over the cap; +60 B minified, 158,477 -> 158,537; recorded
    // 158,377 -> 158,537) — the signals core: a first pass seated in its
    // creator's guess lane, the verdict-lane filter, lane work over a pending
    // flight entering (#3843), a verdict lane's mount born held for a staged
    // read, and verdict-lane stagedReaders. Cap set at measured + 10 B rounded
    // up to 0.01 KB. Accepted by the maintainer 2026-10-07. The cap is frozen
    // again at 48.91 KB.
    // Frames savings pass C3 — the traces tier (2026-10-06): 48.60 -> 42.16 KB
    // (floor-caps.json), measured at 42,147 B against the Phase B head
    // e05ba0283's 48,873 (-6,726 B; -24,161 B minified, 158,060 -> 133,899)
    // and `next` @ 9d89df731's 48,595 (-6,448 B). The same split as the base
    // page (its note): the store engine, the materializer and the plugin's
    // client half leave for `trace.js` (lazy, not counted, 25,409 B minified
    // / 8,158 B brotli); the store hydration adapters stay. Cap set at
    // measured + 10 B at the 0.01 KB step (the ratchet); recorded minified
    // 133,899 B.
    // Frames savings pass C4 — the regions tier (2026-10-06): 42.16 -> 41.90 KB
    // (floor-caps.json), measured at 41,886 B against the C3 head
    // 89954fa1b's 42,147 (-261 B; -1,083 B minified, 133,899 -> 132,816) and
    // `next` @ 9d89df731's 48,595 (-6,709 B). The same split as the base page
    // (its note): regions leave for `regions.js` (lazy, not counted, 1,872 B
    // minified / 802 B brotli). Cap set at measured + 10 B at the 0.01 KB
    // step (the ratchet); recorded minified 132,816 B.
    // Frames savings pass C5 — the assets tier (2026-10-06, measured on its
    // own branch off the C3 head): 41,651 B (131,973 B minified): -496 /
    // -1,926 against the C3 head, -6,944 / -25,747 against `next` @
    // 9d89df731; the same cut as the base page. The C5 follow-up (inline
    // styles hold while the tier is absent): 41,650 B (131,995 B minified),
    // +22 min / -1 br.
    // Frames savings pass — Phases B + C3 + C4 + C5 integrated
    // (2026-10-06, `wip/frames-tiers-integration`): 41.67 -> 41.44 KB
    // (floor-caps.json), measured at 41,427 B (130,915 B minified) against
    // the Phase A base 0aab93230's 48,715 (-7,288 B; -26,667 B minified)
    // and `next` @ 9d89df731's 48,595 (-7,168 B; -26,805 B minified). The
    // same split as the base page (its note); the chunks here: `trace.js`
    // 25,419 / 8,173, `regions.js` 1,872 / 802, `assets.js` 2,040 / 783.
    // Cap set at measured + 10 B at the 0.01 KB step (the ratchet);
    // recorded minified 130,915 B.
    // Frames savings pass C6 (2026-10-06, the bind tier): 41.44 -> 40.30 KB
    // (floor-caps.json), measured at 40,286 B (126,964 B minified) against
    // the integration base 6b7213d64's 41,396 (-1,110 B; -3,963 B minified)
    // and `next` @ 9d89df731's 48,595 (-8,309 B; -30,756 B minified). The
    // chunk here: `bind.js` 4,771 / 1,843 (it imports the eager frames
    // entry, so Rolldown attaches it to the page's graph instead of
    // splitting the shared runtime out of the entry — see bind-tier.ts).
    // Cap set at measured + 10 B at the 0.01 KB step (the ratchet);
    // recorded minified 126,964 B.
    // Frames residue pass, step 1 (2026-10-06): 40.30 -> 40.14 KB, measured
    // at 40,125 B (126,294 B minified): the frames client's D list and the
    // lean re-ask — −670 min / −161 br. Cap set at measured + 10 B at the
    // 0.01 KB step (the ratchet); recorded minified 126,294 B.
    // Frames residue pass, step 3 (2026-10-06): 40.14 -> 39.92 KB, measured
    // at 39,904 B (125,315 B minified): every fill through `insert`, the
    // frame element as the range — −979 min / −221 br. Cap set at measured
    // + 10 B at the 0.01 KB step (the ratchet); recorded minified 125,315 B.
    // Frames residue pass, step 4 (2026-10-06): 39.92 -> 39.76 KB, measured
    // at 39,747 B (124,810 B minified): S-ref's pending read in the decode
    // table (lazy `decode.js` +420 / +161) — −505 min / −157 br. Cap set at
    // measured + 10 B at the 0.01 KB step (the ratchet); recorded minified
    // 124,810 B.
    // Frames savings pass, C2 (2026-10-07): 39.76 -> 39.43 KB, measured at
    // 39,412 B (123,903 B minified): the live wire in a lazy tier (`wire.js`
    // 1,922 / 933, reported not counted — this page LOADS it at its first
    // `live()` call, so its total transfer is 39,412 + 933 = 40,345 br
    // against the base's 39,747) — −907 min / −335 br eager. Cap set at
    // measured + 10 B at the 0.01 KB step (the ratchet); recorded minified
    // 123,903 B.
    // `dynamicComponent` (B.3-sync, 2026-10-07): 39.43 -> 37.26 KB, measured
    // at 37,241 B (116,485 B minified): the fixture mounts through
    // `dynamicComponent`, shedding `dynamic`'s string-tag arm as on the base
    // page — −7,418 min / −2,171 br. Cap set at measured + 10 B at the
    // 0.01 KB step (the ratchet); recorded minified 116,485 B.
    // Frames tiers, merged onto `next` @ 3c1d51267 (#3860, 2026-10-07):
    // `next`'s 48.91 KB -> 37.53 KB (floor-caps.json), measured at 37,512 B
    // by CI (Size run 37671002618) against `next`'s 48,962 (-11,450 B;
    // -41,096 B minified, 158,397 -> 117,301). `next`'s bytes since the
    // branch's base land under the `dynamicComponent` note's 37,241 /
    // 116,485 (+816 B minified, +271 B brotli). Cap set at measured + 10 B
    // rounded up to 0.01 KB; recorded minified 117,301 B.
    // Size-Exception (a new async memo created over a hold lands its first
    // answer into it, #3800, 2026-10-07): 37.53 KB -> 37.59 KB
    // (floor-caps.json), measured at 37,578 B by CI (Size run 37684843282)
    // against `next` @ dafad1db3's 37,512 (+66 B; 48 B over the cap; +140 B
    // minified, 117,301 -> 117,441; recorded 117,301 -> 117,441) — the signals
    // core: a pending first pass records the transaction it was born into
    // (`_bornIn`), and its first landing stages into it while it is live
    // (`liveTx`, `holdNode`). Cap set at measured + 10 B rounded up to 0.01 KB.
    // Accepted by the maintainer 2026-10-07 on the condition hello world stays
    // under 10 KB. The cap is frozen again at 37.59 KB.
    // Size-Exception (frames: announcement-gated slot/region scans, one
    // TreeWalker pass for `collectSlots`, #3913, 2026-10-08): 37.59 -> 37.77 KB
    // (floor-caps.json), measured at 37,759 B by CI (Size run 37756065705)
    // against `next` @ 8d23a5a13's 37,610 (+149 B; 169 B over the cap; +334 B
    // minified, 117,456 -> 117,790; recorded 117,441 -> 117,790) — the frames
    // client's bytes from the frames eager note (the `sc:tiers`-gated marker
    // scan, the `TreeWalker` walk). Cap set at measured + 10 B rounded up to
    // 0.01 KB. Accepted by the maintainer (2026-10-08, "perf is important
    // enough — it's the point here"). The cap is frozen again at 37.77 KB.
    // Size-Exception (hydration: gather hydratable nodes once per adoption,
    // #3916, 2026-10-08, stacked on #3913): 37.77 -> 37.94 KB
    // (floor-caps.json), measured at 37,924 B by CI (Size run 37765150570)
    // against #3913's e9c233c81's 37,759 (+165 B; 154 B over the cap; +360 B
    // minified, 117,790 -> 118,150; recorded 117,790 -> 118,150; the two PRs
    // together: +314 B brotli / +694 B minified over `next` @ 8d23a5a13's
    // 37,610 / 117,456) — the adoption-time claim index from the frames
    // eager note. Cap set at measured + 10 B rounded up to 0.01 KB. Accepted
    // by the maintainer (2026-10-08, "perf is important enough — it's the
    // point here"). The cap is frozen again at 37.94 KB.
    // Size-Exception (#3898 stacked on #3884, 2026-10-08): 37.94 -> 37.98 KB
    // (floor-caps.json), measured at 37,975 B brotli / 118,409 B minified by CI
    // (Size run 37878629674). Cap set to that brotli size, rounded up to 0.01 KB.
    // Hello world stays under 10 KB.
    // Size-Exception (#3928, 2026-10-09): 37.98 -> 38.146 KB (floor-caps.json),
    // merged with next @ 617d19511 and measured at 38,146 B (118,990 B
    // minified). A select value is reapplied when its options arrive,
    // including multiple. Cap set to that brotli, not above it.
    // Ratchet up (2026-10-15, merged with next @ b8617ecd): 118,990 -> 119,009
    // recorded minified (floor-caps.json; the brotli cap is unchanged), re-recorded at what the tree measures after
    // createDeferred (#4067) landed in the signals core. Accepted by the
    // maintainer (2026-10-15, "Ratchet up").
    // Morph skips an identical subtree (2026-10-15): +28 B minified. A
    // whole-range morph walked every unchanged element in JS; one native
    // `isEqualNode` compare now skips it. server-dbmon, row ops off, 4x CPU:
    // busy 340-429 -> 214-339 ms/s at 100 rows / 10%; 400 rows no longer
    // saturates. Size-Exception:
    // recorded minified (floor-caps.json) 119,009 -> 119,037; brotli cap unchanged. Accepted by the maintainer (2026-10-15).
    // Size-Exception (a held error waits for its frame, D-41, #4085, 2026-10-15):
    // 38.15 -> 38.70 KB, measured locally at 38684 B against `next` @
    // 4a1ed17's 38620 (+64 B; +503 B minified, 119037 ->
    // 119540) — the signals core: an error a held node finds is staged like a
    // value and published at its frame's commit, a shown error stays the
    // display through its retry, `latest` throws a staged error. Cap set at
    // measured + 10 B rounded up to 0.01 KB. Accepted by the maintainer
    // 2026-10-15 (golf first, then raise by what is left).
    // Size-Exception (deferred hydration of slot occurrences, #4120, 2026-10-16):
    // 38.700 -> 39.64 KB, measured at 39,623 B brotli / 122,512 B minified
    // (recorded 119,540). The adoption pass mounts no slot occurrence; an event,
    // a write or idle slices after load mount them. HN story page, 4x CPU: script
    // blocking at load 178 -> 22 ms (binding slots 78, SPA 301). Cap at measured
    // + 10 B rounded up to 0.01 KB. Accepted by the maintainer (2026-10-16).
    // Binding slots removed (2026-10-16): 39.64 KB -> 37.23 KB, measured
    // locally (linux) at 37,220 B brotli / 115,083 B minified
    // (-2,403 B brotli / -7,429 B minified against the
    // #4120 head's 39,623 / 122,512). The lazy `bind.js` (6,859 B minified / 2,543 B brotli) is gone too.
    // Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Size-Exception (slots in live holes, merged onto the binding-slot removal,
    // 2026-10-17): 37.23 -> 37.28 KB, measured at 37,269 B brotli / 115,335 B
    // minified against this branch's 37,220 / 115,083 (+49 B; +252 B minified).
    // A re-run live hole's markup is morphed against the displaced-range index,
    // so slot occurrences that survive stay mounted, new ones mount and dropped
    // ones dispose; deferred, an occurrence not mounted yet keeps the record its
    // markup was rendered from. Cap at measured + 10 B rounded up to 0.01 KB.
    // Ratchet (2026-10-17, binding slots removed, #4124, merged over next @
    // 01270641): 40.00 KB -> 37.52 KB, recorded minified 123,516 -> 115,976 B;
    // measured locally (linux) at 37,510 B (115,976 B minified). Lower only:
    // cap at measured + 10 B rounded up to 0.01 KB; recorded minified never
    // raised.
    // Size-Exception (nested slot fills see the enclosing fill's context,
    // 2026-10-17, over next @ 7010268d): 37.52 -> 37.58 KB, measured at
    // 37,565 B brotli / 115,982 B minified (+55 B brotli, +6 B minified). A fill
    // in a region mounts under the owner that placed it (the regions tier's
    // placement), and a fill's two claim windows share one claim owner. Cap
    // (floor-caps.json) at measured + 10 B rounded up to 0.01 KB.
    // Size-Exception (a held error reaches a derivation of `latest`, #4113,
    // #4106, 2026-10-17, merged over next @ fb498491): 37.58 -> 37.65 KB,
    // measured locally at 37,634 B brotli / 116,033 B minified (+51 B
    // minified): `laneRead` and `verdictValue` hand a held error to an
    // override/derived read the way they hand a value, and `stageError`
    // schedules the verdict wake. Cap at measured + 10 B rounded up to
    // 0.01 KB. Accepted by the maintainer (2026-10-17).
    // Size-Exception (record-only writes mount from the last slot walk,
    // #4139, 2026-10-18): 37.65 -> 37.67 KB, measured locally at 37,658 B
    // brotli / 116,502 B minified (+465 B minified). Accepted by the
    // maintainer.
    // Flush content passes walk only non-slot keys (#4139, 2026-10-18): 37.67 KB -> 37.78 KB (floor-caps.json), measured locally at 37,768 B brotli / 116,698 B minified (+196 B minified over the recorded size): a document's slot record writes no longer each enumerate the whole record store; shop page JS at 4x, eager 564 -> 361 ms, deferred 516 -> 375. Accepted by the maintainer (2026-10-18). Cap at measured + 10 B rounded up to 0.01 KB.
    // Size-Exception (dependency edges for deferred hydration, 2026-10-17, over
    // next @ fb498491): 37.58 -> 38.34 KB, measured locally (linux) at 38,322 B
    // brotli / 118,464 B minified against next's 37,565 / 115,982 (+757 B;
    // +2482 B minified). Deferred hydration mounts only the slot occurrences
    // the server recorded as readers of the written signal or store (an index
    // built from the per-frame `sc:deps` records), falling back to mounting
    // everything on an unnamed, wide or unrecorded write; a dev-only check
    // warns when a mount reads a signal its record lacks. The plain-signal
    // namer (`<owner id>~<n>`, restarted on each owner pass) ships with the
    // frames client, which installs it into a null-checked slot in
    // createSignal; a plain store goes by its root's name on the same count
    // (createStore calls the same slot, and the write hook resolves a store
    // proxy or property node to it); signals and app scenarios keep their
    // minified size, except the compiled hydrating app (+3 B: a store setter
    // hands its proxy to the write hook). Cap at measured + 10 B rounded up to
    // 0.01 KB; recorded minified = measured.
    // Re-measured after merging next @ ed51af36 (#4139 landed first): 38.34 KB -> 38.57 KB (floor-caps.json), measured locally (linux) at 38,560 B brotli / 119,182 B minified; the edges growth over that next is unchanged in kind. Accepted by the maintainer (2026-10-19). Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Live holes into the lazy `wire` tier (2026-10-19, over next @ a9f7e2d7): 38.57 KB -> 38.32 KB (floor-caps.json), measured locally (linux) at 38,309 B brotli / 118,069 B minified. The hole and attr-hole appliers move out of the eager frames client into `wire`, which loads only when a response or document has a live hole. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Morph into the lazy `wire` tier (2026-10-19, over the live-holes cut): 38.32 KB -> 37.54 KB (floor-caps.json), measured locally (linux) at 37,523 B brotli / 115,287 B minified. The range morph (`reconcileChildren`, grafts, keyed range moves) leaves the eager frames client; it runs only when content lands over content, and a frame call on a page that shows frames starts the tier load with its request. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Records on the wire (2026-10-19, over next @ 2aa9e86a): 37.54 KB -> 37.37 KB (floor-caps.json), measured locally (linux) at 37,354 B brotli / 114,567 B minified. The frames stream carries versioned record batches (`{ id, version, r }`) the host writes as they arrive; the client's chunk-to-record translation (`chunkToRecords`) moves to the server's encoder. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Re-recorded on next @ 7ad2342c (2026-10-19, accepted by the maintainer): recorded minified 114,567 -> 114,737 B, measured locally (linux) at 37,345 B brotli. #4154 recorded its sizes one commit before its final head, so next sat 34 B or more over the recorded minified and brotli noise failed unrelated PRs. Cap unchanged.
    // Re-recorded on next @ fb6006eb (2026-10-19, accepted by the maintainer): recorded minified 114,737 -> 114,782 B, measured locally (linux) at 37,341 B brotli. #4156 grew this scenario without re-recording it, so next sat past the 20 B minified allowance and brotli noise failed unrelated PRs. Cap unchanged.
    // Lazy memo read through a rebuilt child memo (#4142, 2026-10-19, over next @ a9b9f9e4, accepted by the maintainer): 37.37 -> 37.46 KB, recorded minified 114,782 -> 114,901 B, measured locally (linux) at 37,442 B brotli / 114,901 B minified (+119 B minified over the recorded size): a disposal during a pending pass defers releasing lazy memos until the pass ends, so a memo the rebuilt child reads again is not released and re-run. Correctness; CI re-bases.
    // Every comparator call guarded, default comparators on a fast path (#4111, 2026-10-20, over next @ 6371b910): cap 37.46 KB unchanged, recorded minified 114,901 -> 114,922 B (+21 B), measured in CI at 37,410 B brotli. `isSame` is the one guarded comparator call (a NotReady read is a change, any other throw goes to the node's boundary, A3), with `isEqual` on a fast path so the propagation benches keep next's speed. Size-Exception accepted by the maintainer (2026-10-19). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // Writable memo write clears its error without a torn read (#4110, 2026-10-20, over next @ 7014aca4, accepted by the maintainer): 37.46 -> 37.48 KB, recorded minified 114,922 -> 114,982 B, measured locally (linux) at 37,467 B brotli / 114,982 B minified (+60 B minified over the recorded size), which includes #4163's +9 B merged without re-recording: a write to an errored writable memo recovers it at commit and keeps the error shown until then, and clears an error a pass staged under the same hold. Correctness; matches CI's numbers.
    // Verdict-mount lane provenance for nested first passes (#4166, 2026-10-20, over next @ 5a4b2e85): 37.48 KB -> 37.53 KB, recorded minified 114,982 -> 115,031 B (+49 B), measured in CI at 37,516 B brotli. A module-local laneRoot carries the mount's lane through nested first passes, gated on the lane engine, so bundles without it shrink. Size-Exception accepted by the maintainer (2026-10-20). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // Throwing cleanups no longer abort teardown (#4213, 2026-10-21, over next @ a2a5b6f8): 37.53 KB (unchanged), recorded minified 115,031 -> 115,011 B (-20 B), measured in CI at 37,512 B brotli. Every onCleanup and effect cleanup runs when one throws; the first error is rethrown by a root's dispose() or at the end of the flush. Size-Exception accepted by the maintainer (2026-10-21). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // Keyed optimistic guess folds a correction (D-34, #4210, 2026-10-21, re-measured over next @ db8241ce): frozen floor 37.53 -> 37.64 KB, recorded minified 115,011 -> 115,136 B (+125 B: +110 B the lane engine's fold hooks, as `signals: + isPending/latest`, the rest brotli/mangle layout), measured locally (linux) at 37,627 B brotli. Size-Exception: the maintainer accepted the keyed-fold size cost (2026-10-22). Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Bug-fix batch (2026-10-26, over next @ 95dd480f): frozen floor 37.64 -> 37.72 KB, recorded minified 115,136 -> 115,193 B (+57 B), measured in CI at 37,710 B brotli. Growth is the 2026-10-26 bug-fix batch: #4279 hydrated Errored runs its content in the hydration pass (+82 B minified), #4281 latest()-first throw (+51), #4280 derived store follows a memo's pending/errors (+15), #4277 outer boundary recovers after an inner rethrow (+11), #4278 per-key isPending (+11), net of #4261 moveBefore (-39) and layout. Size-Exception accepted by the maintainer (2026-10-26). Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Off-screen fallback disposed in the pass that picks content (#4282 / #4268, 2026-10-26, over next @ fbd375d1): 37.72 KB -> 37.75 KB, recorded minified 115,193 -> 115,217 B (+24 B; +24 B over next), (floor-caps.json) measured in CI at 37,737 B brotli. A re-armed Loading disposes a fallback its committed output does not show in that pass, so the fallback's pending render effects stop holding the frame. Size-Exception accepted by the maintainer (2026-10-26). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // A derived store's first landing is loading, not pending (async-gen campaign 1, E3 store twin, 2026-10-28, over next @ 6b792a95, after the landing wake): cap 37.75 KB unchanged (brotli already over it on next at 37,978 B; judged on recorded minified), recorded minified 115,217 B unchanged (frozen floor, floor-caps.json untouched), measured locally (linux) at 37,958 B brotli / 115,150 B minified (+17 B over the wake, +17 B over next). A leaf born staged at a never-committed derive's landing answered `isPending` true for one pass; `nodeValue` now links such a leaf and serves its staging with no verdict, as for a memo born staged (F-9, D-30), and the get trap's absent-key path no longer reads the node before `nodeValue` does. Correctness.
    // A frame node re-run outside its hold re-derives the readers of the staging it replaces (#4378, 2026-10-28, over next @ b68942ca): cap unchanged, recorded minified 115,217 B unchanged, measured locally (linux) at 37,931 B brotli / 115,134 B minified (+16 B minified over next). A held boundary output, and the boundary trees and outputs above it, re-run outside the hold published the committed fallback back unchanged, so their readers kept the hold's stale run of the content and the landing applied it: an empty hole. The re-derive sits in recompute's mainline-publish arm, the one place every frame node drops a staging. Correctness.
    // latest() read inline and through a memo show the same screen (#4284 through a memo; a plain write beside an async memo), 2026-10-29, over next @ 7ebd4a32: recorded minified 115,217 -> 115,701 B (+397 B minified over next), measured locally (linux) at 38,255 B brotli (+206 B over next). A render effect a verdict memo's change re-runs reads as its verdict reader for that pass (`laneDirty`), a pass that read a staging before the frame had a transaction re-derives once as a verdict reader only if the frame parks, `latest()` of a first load in flight in a verdict lane is loading (also through an identity memo, a derived store and `isPending`), a lane's dissolution leaves such a load and the nodes pending on it uninitialized instead of committing `undefined`, a verdict lane born at a seam is judged at it, a pass born in a staged reader stays the frame's on a verdict-memo read (C4, #4010), a plain write beside `latest()` computes once (the seam re-derives a pre-transaction staged reader only if the frame parks), a verdict reader's plain read of a staging in a transaction only a `latest()` opened is the frame's read, so a memo of `latest()` computes once too (D-22; not a pass with no value yet, D-6), and an error stays the display while the memo it came through re-asks, a Loading fallback behind it included (D-39, async-gen 91501 #1831). recompute's CONFIG_VERDICT clear now sits behind the lane engine: -21 B minified on every floor. Correctness; the maintainer: "only flag me if brotli goes more than 20kb" (2026-10-29). Frozen floor: cap 37.75 KB unchanged (brotli already over it on next), recorded minified in floor-caps.json 115,217 -> 115,701 B. Size-Exception: the maintainer, "only flag me if brotli goes more than 20kb" (2026-10-29); hello world is 9,979 B brotli. Recorded minified = measured.
    // Batch re-record (2026-10-29, over next @ 3b7ea81c): 37.75 -> 38.67 KB, recorded minified 115,701 -> 116,986 B (+1285 B), measured in CI at 38,655 B brotli. Growth is the 2026-10-29 bug-fix batch (#4401, #4397, #4383, #4393, #4406); the maintainer asked for one re-record on next after it (2026-10-29). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // Re-record after the 2026-10-29 afternoon batch (#4418, #4414; 2026-10-29, over next @ 5d57e12a): frozen floor 38.67 KB -> 38.75 KB, recorded minified 116,986 -> 117,124 B (+138 B), measured in CI at 38,739 B brotli. Growth is #4414 (a truncated fragment's fresh render computes what the server never sent: the truncation sweep deletes unsettled records at DOMContentLoaded, +~100 B minified in solid's hydration client); the maintainer said merge (2026-10-29). Size-Exception: the maintainer said merge #4414 (2026-10-29). Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Ratchet (2026-10-30, next @ 32163a9, size job 123956613767): 38.75 KB ->
    // 38.74 KB, recorded minified 117,124 -> 117,143 B; CI-measured at 38,726 B
    // (117,143 B minified). Lower only: cap at measured + 10 B rounded up to
    // 0.01 KB; recorded minified never raised.
    // A held memo's parked reader re-derives at the seam (#4439, 2026-10-30, over next @ b249ad96): 38.74 KB -> 38.76 KB, recorded minified 117,143 -> 117,227 B (+84 B), measured locally (linux) at 38,741 B brotli. `laneSeams` also re-derives a reader whose pass read a held node, so `isPending` of a memo parked behind a held one turns true. Correctness; a frozen floor, +15 B brotli is under the maintainer's 20 B flag line (2026-10-29), Size-Exception in the PR body. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // A verdict reader born into a hold reads it whichever flush runs it (#4426, D-25/D-27; re-measured over next @ 9c4e4a8): 38.81 KB -> 38.83 KB, recorded minified 117,251 -> 117,331 B, measured locally (linux) at 38,817 B brotli. `stagedScreen`'s held-node check (+20 B minified in core.js) on top of next's +13 B over this floor's record (#4452); the brotli is layout. Correctness; a frozen floor, Size-Exception in the PR body. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // D-28's verdict-seat reset compares holds, not lane objects: a seated leaf reading a merged transaction's verdict lane stays the hold's verdict reader (`laneRead`) (#4427, #4455, 2026-10-30, over next @ cddaa76): 38.83 KB -> 38.85 KB, recorded minified 117,331 -> 117,376 B (+45 B), measured locally (linux) at 38,839 B brotli. Correctness. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // A staged error reaches the memos and derived stores that derive from it (#4456, 2026-10-30, re-measured over next @ b773146): cap unchanged at 38.85 KB, recorded minified 117,376 -> 117,514 B (+138 B), measured locally (linux) at 38,849 B brotli. The settle walk marks a derivation of a staged error with it, and a derived store's family hears it (D-41), with the verdict engine alone. Correctness; Size-Exception in #4456. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // A verdict reader born into a hold joins it at its re-pass (#4471, #4467, 2026-10-30, re-measured over next @ 749b0d7): 38.85 KB -> 38.91 KB, recorded minified 117,514 -> 117,544 B (+30 B), measured locally (linux) at 38,898 B brotli. Correctness (D-25, D-13); Size-Exception in #4471 for the floor. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // A derived store with no live leaf skips its flight's observe (#4479, 2026-10-30, re-measured over next @ 663ecb0): cap unchanged at 38.91 KB, recorded minified 117,544 -> 117,566 B (+22 B), measured locally (linux) at 38,849 B brotli. Correctness (F-3, D-11); Size-Exception in #4479 for the floor. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Batch re-record (2026-10-30, over next @ 643a7a7: #4473, #4475, #4478, #4459): 38.91 KB -> 38.98 KB, recorded minified 117,566 -> 117,858 B (+292 B), measured at 38,969 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-10-30, over next @ b5077ea: #4499, #4500, #4493, #4488, #4498): 38.98 KB -> 39.10 KB, recorded minified 117,858 -> 118,033 B (+175 B), measured at 39,089 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-10-30, over next @ 71a6a75: #4512, #4506, #4509): cap unchanged at 39.10 KB, recorded minified 118,033 -> 118,048 B (+15 B), measured at 39,046 B brotli. Re-recorded once after the batch, per the batch process.
    // #4510 (a committed memo keeps its posture over a pending verdict read; #4408, D-25), measured over next @ 6bde511 with #4510 merged in: cap unchanged at 39.10 KB, recorded minified 118,048 -> 118,123 B (+75 B), measured at 39,083 B brotli. Growth accepted by the maintainer (2026-10-31).
    // Batch re-record (2026-10-31, over next @ 3a73a36: #4529, #4533, #4494, #4534, #4532): cap unchanged at 39.10 KB, recorded minified 118,123 -> 118,140 B (+17 B), measured locally (linux) at 39,095 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-01, over next @ 77be406, size job 124886513372: #4582, #4583, #4586, #4572, #4567, #4585, #4581): 39.10 KB -> 39.31 KB, recorded minified 118,140 -> 118,216 B (+76 B), measured at 39,292 B brotli. #4582 and #4581 (accepted by the maintainer), #4585 (accepted); a frozen floor, Size-Exception in this PR's body. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-01, over next @ 25fb7be, size job 125017213350: #4594): cap unchanged at 39.31 KB, recorded minified 118,216 -> 118,239 B (+23 B), measured at 39,239 B brotli. #4594 (accepted by the maintainer); a frozen floor, Size-Exception in this PR's body. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-02, over next @ a56b10b, size job 125156290178: #4596, #4601, #4602, #4603, #4608): cap unchanged at 39.31 KB, recorded minified 118,239 -> 118,287 B (+48 B), measured at 39,243 B brotli. A frozen floor, Size-Exception in this PR's body. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-02, over next @ 97e1826, size job 125171473550: #4611): 39.31 KB -> 39.32 KB, recorded minified 118,287 -> 118,432 B (+145 B), measured at 39,302 B brotli. A frozen floor, Size-Exception in this PR's body; #4611 (accepted by the maintainer). #4611's growth was accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-02, over next @ 7ea8706, size job 125205107698: #4614, #4615): cap unchanged at 39.32 KB, recorded minified 118,432 -> 118,440 B (+8 B), measured at 39,272 B brotli. A frozen floor, Size-Exception in this PR's body. The growth of #4614 and #4615 was accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-02, over next @ 592a43b, size job 125384016098: #4623): 39.32 KB -> 39.60 KB, recorded minified 118,440 -> 119,230 B (+790 B), measured at 39,590 B brotli. A frozen floor, Size-Exception in this PR's body. #4623's growth was accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-02, over next @ 343f007, size job 125476580572: #4625): 39.60 KB -> 39.76 KB, recorded minified 119,230 -> 119,699 B (+469 B), measured at 39,743 B brotli. A frozen floor, Size-Exception in this PR's body. #4625's growth was accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-02, over next @ f8080f3, size job 125582643125: #4620, #4621, #4604, #4630): 39.76 KB -> 39.77 KB, recorded minified 119,699 -> 119,743 B (+44 B), measured at 39,759 B brotli. A frozen floor, Size-Exception in this PR's body. #4620 and #4621 were accepted by the maintainer; #4604 and #4630 are size-neutral on the gated rows. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-03, over next @ 885b99b, size job 125684994005: #4633, #4634, #4637): 39.77 KB -> 39.82 KB, recorded minified 119,743 -> 119,983 B (+240 B), measured at 39,809 B brotli. A frozen floor, Size-Exception in this PR's body. #4633, #4634 and #4637 were accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-03, over next @ 6e569c7, size job 125766182293: #4639, #4641): 39.82 KB -> 39.92 KB, recorded minified 119,983 -> 120,104 B (+121 B), measured at 39,902 B brotli. A frozen floor, Size-Exception in this PR's body. #4639 and #4641 were accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-03, over next @ ccfc7ea, size job 125848841075: #4653, #4655, #4657, #4659): 39.92 KB -> 39.96 KB, recorded minified 120,104 -> 120,310 B (+206 B), measured at 39,944 B brotli. A frozen floor, Size-Exception in this PR's body. The growth of #4653, #4655 and #4659 was accepted by the maintainer; #4657 and #4654 are size-neutral on the gated rows. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-03, over next @ 061b013, size job 126059550469: #4656, #4658, #4663): 39.96 KB -> 40.08 KB, recorded minified 120,310 -> 120,486 B (+176 B), measured at 40,066 B brotli. A frozen floor, Size-Exception in this PR's body. The growth of #4656, #4658 and #4663 was accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-03, over next @ ab5b5cb, measured locally: #4667, #4669): 40.08 KB -> 40.14 KB, recorded minified 120,486 -> 120,619 B (+133 B), measured at 40,124 B brotli. A frozen floor, Size-Exception in this PR's body. The growth of #4667 and #4669 was accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Re-record (2026-11-05, over next @ 5208944, measured locally: #4682, #4677): 40.14 KB -> 40.30 KB, recorded minified 120,619 -> 121,153 B (+534 B: #4682 +7 B, #4677 +527 B), measured at 40,289 B brotli. A frozen floor, Size-Exception in this PR's body. Re-recorded in the fix's own change rather than in a batch, at the maintainer's request.
    // Batch re-record (2026-11-08, over next @ 2789ca9, measured locally: #4714, #4711, #4717, #4719, #4720): cap unchanged at 40.76 KB, recorded minified 122,905 -> 123,070 B (+165 B), measured at 40,734 B brotli. A frozen floor, Size-Exception in this PR's body. Re-recorded once after the batch, per the batch process.
    // 2026-11-09 (#4726, over next @ db3d13d, measured locally, matching the PR's size job): a zombie does not retry an errored source (#4405's one-hop livelock, +11 B) and the S-46 mount stamp passes through a boundary in the mount (S-58, +33 B, lane engine only): 40.76 KB -> 40.81 KB (floor-caps.json, Size-Exception), recorded minified 123,070 -> 123,206 B (+136 B: +44 B this PR, +92 B from #4723 not yet re-recorded), measured at 40,798 B brotli. Growth accepted by the maintainer.
    // 2026-11-09 (#4727, over next @ ebd6283, size job 129310970054): a root ternary under a guess (#3835 shape, +29 B minified, lane engine only) and an Errored fallback's isPending ternary after a reset (+8 B): 40.81 KB -> 40.82 KB (floor-caps.json, Size-Exception), recorded minified 123,206 -> 123,243 B (+37 B), measured in CI at 40,811 B brotli. Growth accepted by the maintainer (2026-11-09).
    // 2026-11-09 (#4732, ports #4705, over next @ 5eaaf93, size job on 99197e4): an error seen through latest() shows ahead as a held value would (D-41, ruled 2026-11-09), lane engine only: frozen floor 40.82 -> 40.92 KB, recorded minified 123,243 -> 123,431 B, measured at 40,906 B brotli. Size-Exception: the maintainer accepted the growth (2026-11-09).
    // 2026-11-10 (the guess layer split, over next @ 083a0bd78, size job 42782123117): the arms only a written guess reaches — `optimisticWrite`, `applyGuesses`, `take`, `supersede`, `laneCorrections`, `laneOutcome`, a write landing on a guess, a revert landing's give-back — move from lanes.ts to guesses.ts, installed with `createOptimistic`/`createOptimisticStore` (lanes.ts `installGuessLayer`, scheduler.ts `installGuessHooks`); the sub-hold core every lane needs stays in lanes.ts. A frozen floor, lowered (always allowed): 40.92 KB -> 40.43 KB, recorded minified 123,431 -> 121,949 B, measured at 40,422 B brotli. Pay-for-use: the §8.6 split (b3926358b) ported onto today's lanes.ts; rules untouched, 50k × 3 seeds diffed against next's recording, no screen moves.
    // Batch re-record (2026-11-12, over next @ bc423eb, size job 131510061057, after #4816 and #4810): frozen floor 40.56 KB -> 40.61 KB (floor-caps.json), recorded minified 121,768 -> 122,153 B (+385 B), measured at 40,591 B brotli. #4816 (#4806 child shapes, lane engine only); growth accepted by the maintainer (2026-11-12). A frozen floor, Size-Exception in this PR's body.
    // 2026-11-12 (#4826, over next @ 4de85c2b8, size job 131576088944): frozen floor 40.61 KB -> 40.85 KB (floor-caps.json, Size-Exception in the PR body), recorded minified 122,153 -> 122,820 B (+667 B), measured at 40,833 B brotli. A pass that asks reads ahead on the screen as a sync pass does (S-51 re-ruled 2026-11-12, #4778): the asker guard is out; the hold waits on the frame flight the seam parked, a second write supersedes it, and memos over a re-derived verdict memo adopt it (verdict.ts `r5`, `park`, `reask`, `adoptParked`) — behind the verdict engine's hooks, so only bundles with isPending/latest carry it (core floor -20 B minified, every-store -561 B). Growth accepted by the maintainer 2026-11-12. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // 2026-11-13 (#4827, #4824 and #4825: two guesses on one optimistic store around another action's refresh; over next @ 5755ddd, size job 131653758345 on 9e71e43): frozen floor 40.85 KB -> 40.93 KB (floor-caps.json), recorded minified 122,820 -> 123,012 B (+192 B), measured at 40,913 B brotli. A dropped hold staging re-notifies its readers in a guess lane (#4825), a render effect pending on another hold's re-asks is seated (#4824), and a memo a guess lane's re-run creates reads its parent's flight as the screen (the compiled `{c ? a : b}` row). Lane engine only; growth accepted by the maintainer (2026-11-13). A frozen floor, Size-Exception in the PR body.
    // 2026-11-13 (#4831: a render effect born in a held lane's frame (a `<For>` row's binding) gets its first run on the committed world when a correction ends the lane and drops its parked runs; over next @ ccb438d, size job 131986272150 on 9e8fceb): frozen floor 40.93 KB -> 40.97 KB (floor-caps.json), recorded minified 123,012 -> 123,035 B (+23 B), measured at 40,957 B brotli. Lane engine only; growth accepted by the maintainer (2026-11-13). A frozen floor, Size-Exception in the PR body.
    // 2026-11-14 (#4842, #4840: a reader of a shown, unheld lane's own flight is not re-queued at every reveal; over next @ 8a6de0f, size job 132241640190 on 795d0bc): frozen floor cap unchanged at 40.97 KB (floor-caps.json, Size-Exception in the PR body), recorded minified 123,035 -> 123,078 B (+43 B: +18 B this fix, +25 B carried on next), measured at 40,960 B brotli. Lane engine only; growth accepted by the maintainer (2026-11-14).
    // 2026-11-14 (#4850, #4848: when adjustHeight raises a node, liftOwned lifts the computations it owns (through roots) above it, so a binding under a raised branch no longer runs before the branch closes; over next @ ddf8281, size job 132361468878 on 57776c4): frozen floor 40.97 KB -> 41.02 KB (floor-caps.json, Size-Exception in the PR body), recorded minified 123,078 -> 123,180 B (+102 B), measured at 41,001 B brotli. +102 B minified in every signals bundle. The first version's per-insert owner walk cost 5-7% on CodSpeed; this one benches like next. Growth accepted by the maintainer (2026-11-14).
    // 2026-11-14 (#4866, #4862: lane work served a flight's committed value keeps that flight's pending when its pass succeeds, so the boundary waiting on it keeps its fallback; over next @ 9e02d02 (after #4865), size check job 132577191614 on 5c38c67): frozen floor cap unchanged at 41.02 KB (floor-caps.json, Size-Exception in the PR body), recorded minified 123,180 -> 123,311 B (+131 B: +44 B this fix, +87 B carried on next from #4865 and earlier), measured at 41,007 B brotli. Lane engine only (the arm is behind the lane hook, 0 B on core floors); growth accepted by the maintainer (2026-11-14). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // 2026-11-15 (#4879, #4870: a loading boundary behind a shown error fallback keeps a reader that answered with that error, so a failed memo is not re-asked forever; over next @ c3e48a5, size check job 132636871548 on ea1c0ac): frozen floor 41.02 KB -> 41.04 KB (floor-caps.json, Size-Exception in the PR body), recorded minified 123,311 -> 123,376 B (+65 B: this fix), measured at 41,030 B brotli. Boundary module only (+65 B minified on boundary pages); growth accepted by the maintainer (2026-11-15). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // 2026-11-15 (#4893, #4889: a lane's leaf reads a member pending only on refresh() re-asks as the screen (D-34 ¶3, F-11); over next @ 4195272 (after #4892, #4894, #4895), measured locally (local matched CI's size check to the byte on this branch)): frozen floor 41.04 KB -> 41.05 KB (floor-caps.json, Size-Exception in the PR body), recorded minified 123,376 -> 123,399 B (+23 B: +8 B this fix, +15 B carried on next from #4894 and earlier), measured at 41,035 B brotli. Lane engine only; growth accepted by the maintainer (2026-11-15). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // 2026-11-16 (#4908, Milo's lean.test.ts repros: sync glitches S0-S4, netted ticks, held user effects, T1/E1/K1; over next @ 221b5f9, measured locally with the native compiler, which matched CI's size check to the byte on this branch): 41.05 KB -> 41.50 KB, recorded minified 123,399 -> 124,575 B (+1176 B), measured at 41,486 B brotli. Most of it is the verdict engine's K1 revert (D-8) and asked-question tail (A19 exc. 2), behind the verdict hooks: bundles without isPending/latest fold it away. Frozen floor (floor-caps.json, Size-Exception in the PR body). The flush-time D-8 check (CodSpeed fix: the per-write one had cost setSignal its inlining) is part of it. Growth accepted by the maintainer (2026-11-16). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // 2026-11-16 (#4908 perf follow-up: the T1 commit drop moved to a cold helper so the commit loop keeps commitPendingNode inlined, CodSpeed update1to1; measured locally, matching CI): cap unchanged at 41.50 KB, recorded minified 124,575 -> 124,608 B (+33 B), measured at 41,406 B brotli. Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // 2026-11-18 (#4999, #5004: a held Loading `on`'s top-level children show a later guess beside a For (D-33, F-1); lane engine and boundary output only, gated on the lane hook so non-lane bundles pay 0 B; CI Size run 44247054761, over main @ ac2f97c): frozen floor 41.50 -> 41.56 KB (floor-caps.json, Size-Exception in the PR body), recorded minified 124,727 -> 124,875 B, measured at 41,543 B brotli. Growth accepted by the maintainer (2026-11-18). Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // 2026-11-18 (#5011, #5017 from #5013: a delegated container's capture listener clears the event-owner mark so a re-dispatched Event runs its handlers again; +89 B minified on every bundle with delegation; CI Size run 44281451857, over main @ e57fc3f): frozen floor 41.56 KB unchanged, recorded minified 124,875 -> 124,960 B, measured at 41,531 B brotli. Frozen floor in floor-caps.json, Size-Exception in the PR body. Growth accepted by the maintainer (2026-11-18: "We shouldn't block a good pr on size").
    // 2026-11-19 (#5085, carries #5075 for #5073: a mount pending only on its own lane's reveal no longer blocks that lane (S-30); CI size head job 135764846606, over main @ bab8a53): floor 41.56 KB -> 41.63 KB, recorded minified 124,960 -> 125,063 B, measured at 41,620 B brotli (Size-Exception). Growth accepted by the maintainer (2026-11-19: "we can raise caps").
    // 2026-11-21 (#5153: a hydrated stream claims its first buffered value before later yields or a throw; normalizeIterator guards its later pulls and a settled promise of a stream goes through it; +153 B minified on hydrating bundles; CI size run 44910497132 on 6cdfec9, over main @ 8399755a): floor 41.63 KB -> 41.66 KB, recorded minified 125,063 -> 125,175 B, measured at 41,648 B brotli (Size-Exception). Correctness. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // 2026-11-26 (re-record on main @ 50a4bfd, CI size job 139854329831 on #5218 (71c1e57), whose tree is main @ 50a4bfd; growth from #4906 (thin store engine), #5209 (prod effect cleanup check) and #5218 (re-park drops a disposed source)): frozen floor 41.66 KB -> 41.68 KB, recorded minified 125,175 -> 125,252 B, measured at 41,668 B brotli. Frozen floor in floor-caps.json, Size-Exception in the PR body. Accepted by the maintainer (2026-11-26). Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Nested Errored release (#5269, 2026-12-02, over main @ a88836f, measured locally with the CI gate): 41.68 KB -> 41.68 KB, recorded minified 125,252 -> 125,358 B (+57 B minified over base, the parent walk in `keeps()`), measured at 41,647 B brotli. A frozen floor, Size-Exception in this PR. Accepted by the maintainer (2026-12-02, "Fine raise cap"; three trims measured, none smaller). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // 2026-12-02 (#5177: a GET server function throws a clear error when its codec arguments encode to multipart (a file among them), and its long-argument POST fallback sends the encoding it already made instead of encoding the arguments again; +106 B minified on every server-function page; re-recorded over main @ 9f7d51d, measured locally with the CI gate): frozen floor 41.68 KB -> 41.79 KB, recorded minified 125,358 -> 125,464 B, measured at 41,779 B brotli (Size-Exception). Accepted by the maintainer (2026-12-02, "as is and we can revisit"). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // 2026-12-04 (#5319 for #5284: the frame-address argument digest quotes strings and keys, names a class instance by its own string form, and folds with FNV-1a, so different arguments no longer share an address; +110 B minified on every page with the frames client; CI size head job 144913328286 on 4a37e13, over main @ 6e6963b): frozen floor cap unchanged at 41.79 KB, recorded minified 125,464 -> 125,521 B, measured at 41,724 B brotli. Size-Exception in this PR. Accepted by the maintainer (2026-12-04, decision card "Accept and raise the cap"). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // Hydration completion and resume fixes (#5320 from #5310/#5312, 2026-12-04, over main @ 5a729a9 after #5319, CI Size run 47317857105): 41.79 KB -> 41.82 KB, recorded minified 125,521 -> 125,750 B, measured at 41,810 B brotli. A pending sibling <Loading> boundary keeps its server elements when another resumes first (+146 B minified), and a root waiting on its module preload holds hydration open (GH5, +83 B). Accepted by the maintainer 2026-12-04. A frozen floor, Size-Exception in this PR's body. Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // 2026-12-05 (#5340 for #5335: a live request is sent with cache: "no-store", so Firefox no longer holds a second tab's live connection behind the first's open response; +17 B minified on the live pages only (the live loop's wire options; plain reads unchanged); CI size check job 145669773133 on 123afcf, over main @ e3bee61; the rest of the minified over the old record is the growth merged since #5320): 41.82 KB -> 41.84 KB, recorded minified 125,750 -> 125,786 B, measured at 41,821 B brotli. Bug fix, under the 20 B brotli threshold for this PR. Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // Re-record after optimism batch 1 (2026-12-15: #5352, #5213, #5421, #5193, #5364, and #5422 carrying #5272 and #5333; CI size head job 152482524015 on 6e32771, over main @ 19c38aa; the maintainer agreed to the re-record 2026-12-15): frozen floor (floor-caps.json) 41.84 -> 41.96 KB, recorded minified 125,786 -> 126,070 B, measured 41,941 B brotli. Size-Exception in the PR.
    // Re-record after the 2026-12-15/17 merges (2026-12-17: #5427, #5432, #5438, #5437, #5435, #5436, #5429, #5418, #5446, #5447, #5413, #5448; CI size head job 154677168952 on main @ 29691e3; the maintainer agreed to the re-record 2026-12-17): frozen floor (floor-caps.json) 41.96 -> 42.01 KB, recorded minified 126,070 -> 126,075 B, measured 41,994 B brotli. Size-Exception in the PR.
    // 2026-12-18 (#5451 for #5192: a lane pass over a held map mounts its own row in place of one a held pass mounted, whose bindings had not run; +308 B minified on pages with both For and lanes, 0 B elsewhere; CI size check job 154767173964 on d374999, over main @ 5c3dca8; accepted by the maintainer 2026-12-18, decision card "Accept and raise caps"): frozen floor (floor-caps.json) 42.01 -> 42.16 KB, recorded minified 126,075 -> 126,463 B, measured 42,147 B brotli (with the +80 B minified follow-up, 1b425ad). Size-Exception in the PR.
    // 2026-12-18 (#5461 for #5459: dispose() parks an owner its parent's running pass removes, until that pass commits; offset in the floor by creatorPass() and dropping GlobalQueue._dispose, so hello world stays under 10,000 B; CI size check job 155041181250 on 6d0d9ee, over main @ 3750297; the maintainer chose always-in-dispose with offsets, 2026-12-18): frozen floor (floor-caps.json) 42.16 KB -> 42.25 KB, recorded minified 126,463 -> 126,587 B, measured 42,231 B brotli. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // 2026-12-19 (#5162: a first load under an open action waits for the commit while a render effect outside its boundary still shows the frame before the write (F-1, F-4); boundaries.ts shownOutside, carries #5227; Loading bundles only; growth accepted by the maintainer 2026-12-19, PR #5477): cap 42.25 -> 42.32 KB, recorded minified 126,587 -> 126,931 B, measured 42,308 B brotli.
    // 2026-12-19 (#5255: a guess's new question re-runs the readers that probed it inside isPending (S-44, F-9, D-23); verdict.ts link stamp + async.ts guess branch, verdict bundles only, +34 B minified; growth accepted by the maintainer 2026-12-19, PR #5478): cap 42.32 -> 42.37 KB, recorded minified 126,931 -> 126,965 B, measured 42,360 B brotli.
    // 2026-12-19 (#5292: the lane hooks install with the first lane or isPending/latest read, not at import; lanes.ts armLanes, verdict bundles only; growth accepted by the maintainer 2026-12-19, PR #5479): cap 42.37 -> 42.37 KB, recorded minified 126,965 -> 126,986 B, measured 42,343 B brotli.
    // 2026-12-20 (#5484, #5485: a lane pass no longer keeps waiting on a frame it stopped asking for (S-57), and a mount another hold's pass creates stays with that hold when it reads a guess (F-7, F-1); lanes.ts laneStage + enterLane, lane bundles only, +145 B minified; growth accepted by the maintainer 2026-12-20, PR #5486): cap 42.37 -> 42.40 KB, recorded minified 126,986 -> 127,131 B, measured 42,388 B brotli.
    // 2026-12-20 (#5490: a lane pass pending only on a refresh() re-ask no longer makes its lane wait on the frame (S-57, D-34 ¶3); lanes.ts laneWait, lane bundles only, +15 B minified over main @ f61fcd2, CI size job 156203592167, PR #5491): frozen floor (floor-caps.json, Size-Exception in the PR body) 42.40 -> 42.44 KB, recorded minified 127,131 -> 127,150 B, measured 42,425 B brotli (+58 B brotli over base is layout: +15 B minified).
    // 2026-12-21 (#5509: a memo created inside a guess's render effect reads another hold's flight as that effect does, so a compiled `a() ? x : y` prop no longer leaves a guess-mounted element without its attributes (D-25); core.ts frameRead, lane bundles only, +21 B minified over main @ 5387ef4, CI size job 156638400608; growth accepted by the maintainer 2026-12-21, PR #5510): frozen floor (floor-caps.json, Size-Exception in the PR body) 42.44 -> 42.47 KB, recorded minified 127,150 -> 127,209 B, measured 42,454 B brotli.
    // 2026-12-22 (#5531: a mount another hold built stays with that hold when a guess re-runs it, and a waiting render effect run holds the memos it built, so lowered `<Show>` agrees (F-7); lanes.ts heldCreator + guesses.ts seam hook, lane bundles only, +42 B minified over main @ ec97192, CI size job 157378641525; growth accepted by the maintainer 2026-12-22, PR #5533): frozen floor (floor-caps.json, Size-Exception in the PR body) 42.47 -> 42.49 KB, recorded minified 127,209 -> 127,281 B, measured 42,471 B brotli.
    // 2026-12-22 (#5239, #5251, #5257: an action started inside a flush is its own frame, so its guess and its wait do not reach later work (D-4, D-9, D-33); action.ts + scheduler.ts endSlice, bundles with action() only, +78 B minified over main @ 4a36957, CI size job 157628084441; growth accepted by the maintainer 2026-12-22, PR #5549): frozen floor (floor-caps.json, Size-Exception in the PR body) 42.49 -> 42.52 KB, recorded minified 127,281 -> 127,343 B, measured 42,504 B brotli.
    // 2026-12-22 (#5092: a branch a read-ahead latest() opens waits with the hold when it mounted pending content, and only latest()'s own readers show ahead (D-25, S-46); lanes.ts laneStage + verdict.ts keepReaders, isPending/latest bundles only, +231 B minified over main @ 017ac72, CI size job 157908716700; growth accepted by the maintainer 2026-12-22, PR #5552): frozen floor (floor-caps.json, Size-Exception in the PR body) 42.52 -> 42.63 KB, recorded minified 127,343 -> 127,574 B, measured 42,620 B brotli.
    // 2026-12-24 (#5588, #5578, #5577 and three audit leftovers, one record for the batch: a read-ahead reader does not keep a fallback (D-25), a guess shows beside another hold's request (F-6), a mount keeps its hold under a guess (F-7); boundaries.ts +22 B, lanes.ts/guesses.ts/scheduler.ts lane bundles only; measured locally on the four merged together over main @ 16fa309, minified corrected by CI's constant +37 B on this scenario; growth accepted by the maintainer 2026-12-24, PRs #5591, #5593, #5596, #5597): frozen floor (floor-caps.json, Size-Exception in the PR body) 42.63 -> 42.71 KB, recorded minified 127,574 -> 127,845 B, measured 42,686 B brotli.
    // 2026-12-25 (batch for #5633-#5639, #5651, #5652: optimistic updates beside held changes, refreshes and errors (#5641-#5647, #5654) and a held error kept past `equals` (#5655, the only one outside the optimistic code, +16 B minified); all nine merged over main @ 9f98d758a, +99 B brotli, +104 B minified; the rest is drift of earlier merges; growth accepted by the maintainer 2026-12-25): cap 42.71 -> 42.77 KB, recorded minified 127,845 -> 127,978 B, measured 42,756 B brotli.
    // 2026-12-25 (batch for #5547, #5118, #5608, #5610, #5614 and two linked guesses in one action (#5657-#5660, #5615, #5611): most of it is the re-ask check that refresh() loads (#5659) and the hydration snapshot read (#5615); measured locally on all six merged together over main @ f3aaac803, minified corrected by the CI constant of +37 B, brotli from the largest partial merge (CI size report on #5671), +12 B brotli, +95 B minified; growth accepted by the maintainer 2026-12-25): cap 42.77 -> 42.81 KB, recorded minified 127,978 -> 128,060 B, measured 42,797 B brotli.
    // 2026-12-26 (#5685: readers of isPending() settle beside an async memo over latest() and in a loading mount (D-25, F-7); verdict.ts observeFlight/leave + lanes.ts seam, isPending/latest bundles only, +10 B brotli, +39 B minified over main @ 46286ec03, CI size job 160564724465; growth accepted by the maintainer 2026-12-26, PR #5686): frozen floor (floor-caps.json, Size-Exception in the PR body) cap 42.81 -> 42.83 KB, recorded minified 128,060 -> 128,106 B, measured 42,813 B brotli.
    // 2026-12-28 (fixes for 30 regressions since 2.0.6 beside guesses, latest(), isPending() and refresh() (#5743-#5757, #5760, #5761, #5765-#5772, #5776, #5785, #5786, #5791, #5792); measured locally over main @ 6276fca9f): cap 42.83 -> 43.03 KB, recorded minified 128,106 -> 128,432 B, measured 43,011 B brotli.
    // 2026-12-28 (#5796: a switch made in an action no longer waits behind an isPending gate (F-1, D-25); scheduler.ts unheld/reruns, isPending/latest bundles only, +47 B brotli, +95 B minified over main @ aa9ad1e4b, CI size job of 887a612a8; growth accepted by the maintainer 2026-12-28, PR #5797): cap 43.03 -> 43.07 KB, recorded minified 128,432 -> 128,543 B, measured 43,057 B brotli.
    limit: floorCaps["page: live server components (base + live/GET + action + isPending/latest)"],
    capMinified:
      floorMinified["page: live server components (base + live/GET + action + isPending/latest)"],
    alias: pageAlias
  },
  // Compiled server-component PAGES (2026-10-07): the two page scenarios
  // above are hand-written — they keep the runtime alive as values and never
  // compile a template, so the attribute runtime a compiled template imports
  // (`className`, `style`, `setAttribute`, `addEvent`, `delegateEvents`)
  // reaches them only through the bind tier's `assign` edge, and a change
  // that "removes" it from those pages removes nothing from a page an
  // application ships. These two are the same pages as JSX under
  // fixtures/compiled/ (sc-base.jsx, sc-live.jsx, the shared sc-shell.jsx),
  // compiled hydratable by the measured checkout's @solidjs/compiler like
  // the `app: compiled hydrating` scenario, with the templates a real page
  // has — and NO element spread: the maintainer's ruling (2026-10-07) is
  // that most server-component apps do not have client element spreads, so
  // the compiled baseline must not carry one (`spread` must be absent from
  // the rendered web.js of both pages; the notes record the check). The
  // hand-written pages stay as the frames-only floor (frozen caps); these
  // carry inline caps like the compiled app scenarios: measured + 10 B
  // rounded up to 0.01 KB, with the minified recorded from the same run.
  {
    name: "page: compiled base server components (the base page as JSX: templates with class/style/attributes/events, For/Show; no spread)",
    // sc-base-app.js as a compiled page: the same server-component mount
    // (`dynamicComponent()` over a server-function reference, the frames
    // transport installed), the same client signal + memo, `lazy()` child,
    // Show / For / Loading / Errored — inside a compiled shell: links with
    // `href` (`setAttribute`), a dynamic `class` and `style` value
    // (`className`, `style`, and the `readShallow` the compiler wraps them
    // in), a handler passed through as a prop (`addEvent`, `delegateEvents`),
    // a search input with a `value` binding (`setProperty`), `<For>`, `<Show>`
    // with a function child. The delta against the hand-written base page is
    // what the compiled templates retain of @solidjs/web plus the compiled
    // app's own bytes.
    //
    // Added 2026-10-07 on feat/web-dynamic-component @ 99915141a (#3870's
    // head; the stack beneath is #3860 -> #3849 -> next). Measured locally
    // (macOS, Node 26): 34,869 B (108,634 B minified; signals=33,849
    // web/frames=26,261 solid=17,675 web=16,521 web/server-functions=12,364
    // app=1,966) — +1,299 B brotli / +4,048 B minified over the hand-written
    // base page's 33,570 / 104,586 on the same build: web +1,083
    // (`template`/`getNextElement`/`getNextMarker` 632, `readShallow` 238,
    // `setProperty` 217, `scope` 35), signals +1,192 (store/utils.js 1,071:
    // `readShallow` calls `sourceKeys(value, SOURCE_PROXY)`, which retains
    // the leaf/merge key walkers of the merge/omit view records — the one
    // store-view cost left on a spread-free page; `merge`/`omit` themselves
    // are absent), app +1,966. `spread` is absent (992 B with the spread the
    // fixture first carried; store/utils.js was 3,510 then). The attribute
    // runtime proper (`className` 713, `style` 454, `setAttribute` 368,
    // `addEvent` 282, `delegateEvents` 184, `eventHandler` 1,108, `assign`
    // 283 + `assignProp` 921 minified) is on BOTH pages: the hand-written one
    // reaches all of it through the bind tier's `assign` import (Rolldown
    // attaches bind.js to the entry graph); here the templates import
    // everything but `assign`/`assignProp` directly — which is why a cut
    // that drops the bind edge from the hand-written page saves only
    // `assign`/`assignProp` here. On `next` @ 11e9fb653 (same harness; the
    // fixture mounts with `dynamic`, which is all `next` has): 45,900 /
    // 148,820 — the stack is −11,031 B brotli / −40,186 B minified on this
    // page (−11,569 / −41,837 on the hand-written one). Mounted with
    // `dynamic` instead of `dynamicComponent` on this head: 36,550 / 114,446
    // — the sibling saves 1,681 B brotli / 5,812 B minified on this page,
    // against 2,152 / 7,417 on the hand-written one (the templates already
    // carry `readShallow` and the walk helpers `dynamic`'s tag arm shares).
    // Cap at local measured + 10 B at the 0.01 KB step; CI (Linux, Node 24)
    // must confirm — lower only.
    // Merged onto `next` @ 3c1d51267 (#3860, 2026-10-07): 34.88 -> 35.09 KB,
    // measured at 35,079 B by CI (Size run 37671002618; 109,300 B minified).
    // The 34.88 KB above was local bytes on the branch's pre-merge base;
    // `next`'s bytes since (#3846's ChunkReader, #3865, #3874 — the same
    // +666 B minified as the hand-written base page) land under it. No cap
    // on `next` (a new scenario; `next` cannot bundle the fixture). Cap set
    // at CI measured + 10 B rounded up to 0.01 KB; recorded minified
    // 109,300 B.
    path: "fixtures/compiled/sc-base.jsx",
    compile: { hydratable: true },
    // Size-Exception (a new async memo created over a hold lands its first
    // answer into it, #3800, 2026-10-07): 35.09 KB -> 35.13 KB, measured at
    // 35,120 B by CI (Size run 37684843282) against `next` @ dafad1db3's 35,079
    // (+41 B; 30 B over the cap; +146 B minified, 109,300 -> 109,446; recorded
    // 109,300 -> 109,446) — the signals core: a pending first pass records the
    // transaction it was born into (`_bornIn`), and its first landing stages
    // into it while it is live (`liveTx`, `holdNode`). Cap set at measured + 10
    // B rounded up to 0.01 KB. Accepted by the maintainer 2026-10-07 on the
    // condition hello world stays under 10 KB.
    // Size-Exception (frames: announcement-gated slot/region scans, one
    // TreeWalker pass for `collectSlots`, #3913, 2026-10-08): 35.13 -> 35.34 KB,
    // measured at 35,323 B by CI (Size run 37756065705) against `next` @
    // 8d23a5a13's 35,146 (+177 B; 193 B over the cap; +334 B minified,
    // 109,461 -> 109,795; recorded 109,446 -> 109,795) — the frames client's
    // bytes from the frames eager note (the `sc:tiers`-gated marker scan, the
    // `TreeWalker` walk). Cap set at measured + 10 B rounded up to 0.01 KB.
    // Accepted by the maintainer (2026-10-08, "perf is important enough —
    // it's the point here").
    // Size-Exception (hydration: gather hydratable nodes once per adoption,
    // #3916, 2026-10-08, stacked on #3913): 35.34 -> 35.47 KB, measured at
    // 35,459 B by CI (Size run 37765150570) against #3913's e9c233c81's
    // 35,323 (+136 B; 119 B over the cap; +360 B minified, 109,795 -> 110,155;
    // recorded 109,795 -> 110,155; the two PRs together: +313 B brotli /
    // +694 B minified over `next` @ 8d23a5a13's 35,146 / 109,461) — the
    // adoption-time claim index from the frames eager note. Cap set at
    // measured + 10 B rounded up to 0.01 KB. Accepted by the maintainer
    // (2026-10-08, "perf is important enough — it's the point here").
    // #3928 (2026-10-09): a select value is reapplied when its options arrive,
    // including multiple. Merged with next @ 617d19511: 35,660 B brotli
    // (110,717 B minified). Cap set to that brotli, not above it.
    // Ratchet (2026-10-15): 35.66 KB -> 35.37 KB, recorded minified 110,717 ->
    // 109,100 B; measured locally (linux) at 35,353 B (109,100 B minified).
    // Lower only: cap at measured + 10 B rounded up to 0.01 KB; recorded
    // minified never raised.
    // mapArray window-staged commit (perf, #4114, 2026-10-16, merged over next @ dbc5d0005 after #4104's ratchet and #4108's observe raises): 35.37 -> 35.78 KB, measured at 35,768 B brotli / 109,754 B minified (+398 B brotli over the cap, +654 B minified over the recorded size): updateKeyedMap stages only the changed window, commits its bookkeeping arrays in place and takes a Map-free pure-removal path. Local measurement; CI's bytes re-base this cap.
    // Size-Exception (deferred hydration of slot occurrences, #4120, 2026-10-17, merged over next @ f3973eae):
    // 35.78 -> 36.63 KB, measured at 36,618 B brotli / 112,720 B minified. The adoption pass
    // mounts no slot occurrence; an event, a write or idle slices after load mount them.
    // Cap at measured + 10 B rounded up to 0.01 KB. Accepted by the maintainer (2026-10-16).
    // Size-Exception (slots in live holes, #4127, 2026-10-17, merged over next @ 7ea9e8f1):
    // 36.63 -> 36.76 KB, measured at 36,745 B brotli / 113,081 B minified. A re-run live
    // hole keeps its slot occurrences mounted, mounts new ones and disposes dropped ones.
    // Cap at measured + 10 B rounded up to 0.01 KB. Accepted by the maintainer (2026-10-17).
    // Ratchet (2026-10-17, binding slots removed, #4124, merged over next @
    // 01270641): 36.76 KB -> 35.30 KB, recorded minified 113,081 -> 108,961 B;
    // measured locally (linux) at 35,290 B (108,961 B minified). Lower only:
    // cap at measured + 10 B rounded up to 0.01 KB; recorded minified never
    // raised.
    // Size-Exception (nested slot fills see the enclosing fill's context,
    // 2026-10-17, over next @ 7010268d): 35.30 -> 35.42 KB, measured at
    // 35,408 B brotli / 108,973 B minified (+118 B brotli, +12 B minified). A fill
    // in a region mounts under the owner that placed it (the regions tier's
    // placement), and a fill's two claim windows share one claim owner. Cap at
    // measured + 10 B rounded up to 0.01 KB.
    // record-only writes mount from the last slot walk (#4139, 2026-10-18): 35.42 -> 35.53 KB, measured locally at 35,517 B brotli / 109,446 B minified (+473 B minified over the recorded size): a write carrying only slot records mounts the occurrences it names from the frame's cached walk instead of walking the frame again (eager hydration of a 400-slot page walked it 401 times). Accepted by the maintainer (2026-10-18). Cap at measured + 10 B rounded up to 0.01 KB.
    // Flush content passes walk only non-slot keys (#4139, 2026-10-18): 35.53 KB -> 35.58 KB, measured locally at 35,569 B brotli / 109,642 B minified (+196 B minified over the recorded size): a document's slot record writes no longer each enumerate the whole record store; shop page JS at 4x, eager 564 -> 361 ms, deferred 516 -> 375. Accepted by the maintainer (2026-10-18). Cap at measured + 10 B rounded up to 0.01 KB.
    // Size-Exception (dependency edges for deferred hydration, 2026-10-17, over
    // next @ fb498491): 35.42 -> 36.10 KB, measured locally (linux) at 36,087 B
    // brotli / 111,454 B minified against next's 35,408 / 108,973 (+679 B;
    // +2481 B minified). Deferred hydration mounts only the slot occurrences
    // the server recorded as readers of the written signal or store (an index
    // built from the per-frame `sc:deps` records), falling back to mounting
    // everything on an unnamed, wide or unrecorded write; a dev-only check
    // warns when a mount reads a signal its record lacks. The plain-signal
    // namer (`<owner id>~<n>`, restarted on each owner pass) ships with the
    // frames client, which installs it into a null-checked slot in
    // createSignal; a plain store goes by its root's name on the same count
    // (createStore calls the same slot, and the write hook resolves a store
    // proxy or property node to it); signals and app scenarios keep their
    // minified size, except the compiled hydrating app (+3 B: a store setter
    // hands its proxy to the write hook). Cap at measured + 10 B rounded up to
    // 0.01 KB; recorded minified = measured.
    // Re-measured after merging next @ ed51af36 (#4139 landed first): 36.10 KB -> 36.42 KB, measured locally (linux) at 36,407 B brotli / 112,125 B minified; the edges growth over that next is unchanged in kind. Accepted by the maintainer (2026-10-19). Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Live holes into the lazy `wire` tier (2026-10-19, over next @ a9f7e2d7): 36.42 KB -> 36.05 KB, measured locally (linux) at 36,035 B brotli / 111,012 B minified. The hole and attr-hole appliers move out of the eager frames client into `wire`, which loads only when a response or document has a live hole. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Morph into the lazy `wire` tier (2026-10-19, over the live-holes cut): 36.05 KB -> 35.29 KB, measured locally (linux) at 35,271 B brotli / 108,230 B minified. The range morph (`reconcileChildren`, grafts, keyed range moves) leaves the eager frames client; it runs only when content lands over content, and a frame call on a page that shows frames starts the tier load with its request. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Records on the wire (2026-10-19, over next @ 2aa9e86a): 35.29 KB -> 35.14 KB, measured locally (linux) at 35,125 B brotli / 107,510 B minified. The frames stream carries versioned record batches (`{ id, version, r }`) the host writes as they arrive; the client's chunk-to-record translation (`chunkToRecords`) moves to the server's encoder. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Re-recorded on next @ 7ad2342c (2026-10-19, accepted by the maintainer): recorded minified 107,510 -> 107,544 B, measured locally (linux) at 35,081 B brotli. #4154 recorded its sizes one commit before its final head, so next sat 34 B or more over the recorded minified and brotli noise failed unrelated PRs. Cap unchanged.
    // Stale staged error cleared on re-run (#4109, 2026-10-19, over next @ fda29a4c): 35.14 KB -> 35.16 KB, measured in CI at 35,148 B brotli / 107,588 B minified (+38 B minified over next): a re-run pass drops an earlier pass's staged error before it computes, so a recompute that no longer throws does not publish the old one. Correctness; Size-Exception accepted by the maintainer (2026-10-19). Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Lazy memo read through a rebuilt child memo (#4142, 2026-10-19, over next @ a9b9f9e4, accepted by the maintainer): 35.16 -> 35.19 KB, recorded minified 107,588 -> 107,701 B, measured locally (linux) at 35,175 B brotli / 107,701 B minified (+113 B minified over the recorded size): a disposal during a pending pass defers releasing lazy memos until the pass ends, so a memo the rebuilt child reads again is not released and re-run. Correctness; CI re-bases.
    // Every comparator call guarded, default comparators on a fast path (#4111, 2026-10-20, over next @ 6371b910): 35.19 KB -> 35.23 KB, recorded minified 107,701 -> 107,725 B (+24 B), measured in CI at 35,212 B brotli. `isSame` is the one guarded comparator call (a NotReady read is a change, any other throw goes to the node's boundary, A3), with `isEqual` on a fast path so the propagation benches keep next's speed. Size-Exception accepted by the maintainer (2026-10-19). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // Writable memo write clears its error without a torn read (#4110, 2026-10-20, over next @ 7014aca4, accepted by the maintainer): 35.23 KB (unchanged), recorded minified 107,725 -> 107,785 B, measured locally (linux) at 35,212 B brotli / 107,785 B minified (+60 B minified over the recorded size), which includes #4163's +9 B merged without re-recording: a write to an errored writable memo recovers it at commit and keeps the error shown until then, and clears an error a pass staged under the same hold. Correctness; matches CI's numbers.
    // Verdict-mount lane provenance for nested first passes (#4166, 2026-10-20, over next @ 5a4b2e85): 35.23 KB -> 35.30 KB, recorded minified 107,785 -> 107,770 B (-15 B), measured in CI at 35,285 B brotli. A module-local laneRoot carries the mount's lane through nested first passes, gated on the lane engine, so bundles without it shrink. Size-Exception accepted by the maintainer (2026-10-20). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // Throwing cleanups no longer abort teardown (#4213, 2026-10-21, over next @ a2a5b6f8): 35.30 KB (unchanged), recorded minified 107,770 -> 107,876 B (+106 B), measured in CI at 35,271 B brotli. Every onCleanup and effect cleanup runs when one throws; the first error is rethrown by a root's dispose() or at the end of the flush. Size-Exception accepted by the maintainer (2026-10-21). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // Bug-fix batch (2026-10-26, over next @ 95dd480f): 35.30 -> 35.34 KB, recorded minified 107,876 -> 107,894 B (+18 B), measured in CI at 35,322 B brotli. Re-recorded with the live-page raise; growth is the 2026-10-26 bug-fix batch (#4279 hydrated Errored, #4281, #4280, #4277, #4278; net of #4261 moveBefore). Accepted by the maintainer (2026-10-26). Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Off-screen fallback disposed in the pass that picks content (#4282 / #4268, 2026-10-26, over next @ fbd375d1): 35.34 KB -> 35.43 KB, recorded minified 107,894 -> 107,918 B (+24 B; +24 B over next), measured in CI at 35,418 B brotli. A re-armed Loading disposes a fallback its committed output does not show in that pass, so the fallback's pending render effects stop holding the frame. Size-Exception accepted by the maintainer (2026-10-26). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // A derived store's first landing is loading, not pending (async-gen campaign 1, E3 store twin, 2026-10-28, over next @ 6b792a95, after the landing wake): cap 35.43 KB unchanged (brotli already over it on next at 35,552 B; judged on recorded minified), recorded minified 107,918 B unchanged, measured locally (linux) at 35,564 B brotli / 107,762 B minified (+17 B over the wake, +17 B over next). A leaf born staged at a never-committed derive's landing answered `isPending` true for one pass; `nodeValue` now links such a leaf and serves its staging with no verdict, as for a memo born staged (F-9, D-30), and the get trap's absent-key path no longer reads the node before `nodeValue` does. Correctness.
    // A frame node re-run outside its hold re-derives the readers of the staging it replaces (#4378, 2026-10-28, over next @ b68942ca): cap unchanged, recorded minified 107,918 B unchanged, measured locally (linux) at 35,580 B brotli / 107,744 B minified (+16 B minified over next). A held boundary output, and the boundary trees and outputs above it, re-run outside the hold published the committed fallback back unchanged, so their readers kept the hold's stale run of the content and the landing applied it: an empty hole. The re-derive sits in recompute's mainline-publish arm, the one place every frame node drops a staging. Correctness.
    // Batch re-record (2026-10-29, over next @ 3b7ea81c): 35.43 -> 35.69 KB, recorded minified 107,918 -> 108,110 B (+192 B), measured in CI at 35,679 B brotli. Growth is the 2026-10-29 bug-fix batch (#4401, #4397, #4383, #4393, #4406); the maintainer asked for one re-record on next after it (2026-10-29). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // Re-record after the 2026-10-29 afternoon batch (#4418, #4414; 2026-10-29, over next @ 5d57e12a): 35.69 KB -> 35.72 KB, recorded minified 108,110 -> 107,955 B (-155 B), measured in CI at 35,710 B brotli. Growth is #4414 (a truncated fragment's fresh render computes what the server never sent: the truncation sweep deletes unsettled records at DOMContentLoaded, +~100 B minified in solid's hydration client); the maintainer said merge (2026-10-29). Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Ratchet (2026-10-30, next @ 32163a9, size job 123956613767): 35.72 KB ->
    // 35.66 KB, recorded minified 107,955 -> 107,974 B; CI-measured at 35,645 B
    // (107,974 B minified). Lower only: cap at measured + 10 B rounded up to
    // 0.01 KB; recorded minified never raised.
    // A verdict reader born into a hold reads it whichever flush runs it (#4426, D-25/D-27; re-measured over next @ 9c4e4a8): 35.66 KB -> 35.72 KB, recorded minified 107,974 -> 108,007 B (+33 B), measured locally (linux) at 35,702 B brotli. `stagedScreen`'s held-node check (+20 B minified in core.js) on top of next's +13 B; the brotli is layout. Correctness. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Batch re-record (2026-10-30, over next @ 643a7a7: #4473, #4475, #4478, #4459): cap unchanged at 35.72 KB, recorded minified 108,007 -> 108,048 B (+41 B), measured at 35,662 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-10-30, over next @ b5077ea: #4499, #4500, #4493, #4488, #4498): cap unchanged at 35.72 KB, recorded minified 108,048 -> 108,081 B (+33 B), measured at 35,710 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-10-31, over next @ ab3e844: #4519, #4523, #4450, #4522 after #4521): 35.72 KB -> 35.74 KB, recorded minified 108,081 -> 108,116 B (+35 B), measured at 35,728 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-01, over next @ 25fb7be, size job 125017213350: #4594): 35.74 KB -> 35.77 KB, recorded minified 108,116 -> 107,900 B (-216 B), measured at 35,760 B brotli. #4594 (accepted by the maintainer); the brotli over the cap is mangle layout. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-02, over next @ a56b10b, size job 125156290178: #4596, #4601, #4602, #4603, #4608): 35.77 KB -> 35.82 KB, recorded minified 107,900 -> 107,946 B (+46 B), measured at 35,802 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-02, over next @ 97e1826, size job 125171473550: #4611): 35.82 KB -> 35.84 KB, recorded minified 107,946 -> 108,091 B (+145 B), measured at 35,830 B brotli. #4611's growth was accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-02, over next @ f8080f3, size job 125582643125: #4620, #4621, #4604, #4630): 35.84 KB -> 35.93 KB, recorded minified 108,091 -> 108,126 B (+35 B), measured at 35,912 B brotli. #4620 and #4621 were accepted by the maintainer; #4604 and #4630 are size-neutral on the gated rows. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-03, over next @ 885b99b, size job 125684994005: #4633, #4634, #4637): cap unchanged at 35.93 KB, recorded minified 108,126 -> 108,286 B (+160 B), measured at 35,862 B brotli. #4633, #4634 and #4637 were accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-03, over next @ 6e569c7, size job 125766182293: #4639, #4641): cap unchanged at 35.93 KB, recorded minified 108,286 -> 108,360 B (+74 B), measured at 35,909 B brotli. #4639 and #4641 were accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-03, over next @ ccfc7ea, size job 125848841075: #4653, #4655, #4657, #4659): 35.93 KB -> 36.00 KB, recorded minified 108,360 -> 108,546 B (+186 B), measured at 35,989 B brotli. The growth of #4653, #4655 and #4659 was accepted by the maintainer; #4657 and #4654 are size-neutral on the gated rows. Re-recorded once after the batch, per the batch process.
    // 2026-11-09 (store guess carrier, over next @ eef34fd9d): store.ts gained the optimistic hook call sites for the guess carrier (read, presence, descriptor, enumeration, the landing's silence and judgement — each a null check on a plain store; S-59/#4724), net of the LaneView/asBacking/follow code it lost: measured 36,049 B / 108,556 B minified (+49 B brotli, +10 B minified over the record). 0 B on the core floor and the compiled floor.
    // 2026-11-26 (re-record on main @ 5420b4a, after the 11-24 fix batch and 2.0.4): measured 36,158 B brotli / 108,562 B minified (was over its cap with the minified allowance nearly spent). Cap at measured + 10 B; recorded minified reset to the measure.
    // 2026-11-27 (re-record on main @ f7b6b9c, CI size job 140452073488 on #5241 (94568d1), whose tree is main @ f7b6b9c plus a test-only change; growth from #5221, #5225, #5228, #5235 and #5236 (all merged 2026-11-27)): 36.17 KB -> 36.25 KB, recorded minified 108,562 -> 108,644 B, measured at 36,240 B brotli. Accepted by the maintainer (merges approved 2026-11-27). Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Nested Errored release (#5269, 2026-12-02, over main @ a88836f, measured locally with the CI gate): 36.25 KB -> 36.25 KB, recorded minified 108,644 -> 108,691 B (+57 B minified over base, the parent walk in `keeps()`), measured at 36,215 B brotli. Accepted by the maintainer (2026-12-02, "Fine raise cap"; three trims measured, none smaller). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // 2026-12-02 (#5177: a GET server function throws a clear error when its codec arguments encode to multipart (a file among them), and its long-argument POST fallback sends the encoding it already made instead of encoding the arguments again; +106 B minified on every server-function page; re-recorded over main @ 9f7d51d, measured locally with the CI gate): 36.25 KB -> 36.27 KB, recorded minified 108,691 -> 108,797 B, measured at 36,256 B brotli. Accepted by the maintainer (2026-12-02, "as is and we can revisit"). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // 2026-12-04 (#5319 for #5284: the frame-address argument digest quotes strings and keys, names a class instance by its own string form, and folds with FNV-1a, so different arguments no longer share an address; +110 B minified on every page with the frames client; CI size head job 144913328286 on 4a37e13, over main @ 6e6963b): 36.27 KB -> 36.29 KB, recorded minified 108,797 -> 108,885 B, measured at 36,275 B brotli. Accepted by the maintainer (2026-12-04, decision card "Accept and raise the cap"). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // Hydration completion and resume fixes (#5320 from #5310/#5312, 2026-12-04, over main @ 5a729a9 after #5319, CI Size run 47317857105): cap unchanged at 36.29 KB, recorded minified 108,885 -> 109,114 B, measured at 36,271 B brotli. A pending sibling <Loading> boundary keeps its server elements when another resumes first (+146 B minified), and a root waiting on its module preload holds hydration open (GH5, +83 B). Accepted by the maintainer 2026-12-04. Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // Hydration event replay past a removed root (#5373 from #5358, 2026-12-10, over main @ 195d110 after the 2026-12-10 batch, CI Size run 48622049193): cap 36.29 -> 36.39 KB, recorded minified 109,114 -> 109,107 B, measured 36,380 B brotli. The replay loop drops an unclaimed queued event whose element was detached (+34 B minified over base, +14 B brotli); main already sat 76 B over the brotli cap after the batch's layout shifts. Accepted by the maintainer (2026-12-10).
    // Re-record after the 2026-12-10 merge batch (2026-12-12, main @ 9c6d07c, CI Size run 48944319545; the maintainer agreed to one re-record): #5370 (hydrated empty <select value>) grew minified +57 B under the cap #5373 set. Cap unchanged at 36.39 KB, recorded minified 109,107 -> 109,164 B, measured 36,351 B brotli.
    // Re-record after optimism batch 1 (2026-12-15: #5352, #5213, #5421, #5193, #5364, and #5422 carrying #5272 and #5333; CI size head job 152482524015 on 6e32771, over main @ 19c38aa; the maintainer agreed to the re-record 2026-12-15): cap 36.39 -> 36.47 KB, recorded minified 109,164 -> 109,255 B, measured 36,453 B brotli.
    // #5448 (2026-12-17, same change, +12 B minified; CI size head job 154661160484 on 87aeb74): cap unchanged at 36.47 KB, recorded minified 109,255 -> 109,267 B, measured 36,397 B brotli.
    // #5460 (2026-12-18, carries #5332, +9 B minified; brotli +92 B over base is mangle-layout noise; CI size head job 155009722262 on ce7bb68): cap 36.47 -> 36.52 KB, recorded minified 109,267 -> 109,289 B, measured 36,507 B brotli.
    // 2026-12-19 (#5162: a first load under an open action waits for the commit while a render effect outside its boundary still shows the frame before the write (F-1, F-4); boundaries.ts shownOutside, carries #5227; Loading bundles only; growth accepted by the maintainer 2026-12-19, PR #5477): cap 36.52 -> 36.60 KB, recorded minified 109,289 -> 109,764 B, measured 36,581 B brotli.
    // 2026-12-21 (#5523 for #5517/#5519: an Errored keeps its fallback while the reader's source still shows the error (D-41), a Loading while a reader's first run is held (F-4, F-7); +30 B minified on every boundary bundle, brotli mostly layout; CI size head job 157103934420 on 7d2827d, over main @ 3ac4e7b; growth accepted by the maintainer 2026-12-21): cap 36.60 -> 36.67 KB, recorded minified 109,764 -> 109,802 B, measured 36,656 B brotli.
    // 2026-12-25 (batch for #5633-#5639, #5651, #5652: optimistic updates beside held changes, refreshes and errors (#5641-#5647, #5654) and a held error kept past `equals` (#5655, the only one outside the optimistic code, +16 B minified); all nine merged over main @ 9f98d758a, 0 B brotli, +16 B minified; the rest is drift of earlier merges; growth accepted by the maintainer 2026-12-25): cap 36.67 -> 36.69 KB, recorded minified 109,802 -> 109,846 B, measured 36,677 B brotli.
    // 2026-12-25 (batch for #5547, #5118, #5608, #5610, #5614 and two linked guesses in one action (#5657-#5660, #5615, #5611): most of it is the re-ask check that refresh() loads (#5659) and the hydration snapshot read (#5615); measured locally on all six merged together over main @ f3aaac803, +96 B brotli, +64 B minified; growth accepted by the maintainer 2026-12-25): cap 36.69 -> 36.70 KB, recorded minified 109,846 -> 109,860 B, measured 36,688 B brotli.
    limit: "36.70 KB",
    capMinified: 109860,
    alias: pageAlias
  },
  {
    name: "page: compiled live server components (the compiled base page + live/GET + action + isPending/latest)",
    // sc-live-app.js as a compiled page: the compiled base page plus
    // `live(GET(...))` on the reference, an `action` dispatched from a
    // compiled click handler, `isPending` / `latest` read in a template's
    // `class` and a text hole. Still no client stores, no spread.
    //
    // Added 2026-10-07 on feat/web-dynamic-component @ 99915141a. Measured
    // locally (macOS, Node 26): 40,266 B (121,963 B minified; signals=41,889
    // web/frames=27,502 solid=17,173 web/server-functions=16,912 web=16,047
    // app=2,439). This page's eager graph is TWO chunks (bundle.mjs): with
    // `isPending` on the page, the frames tiers (trace.js, bind.js) and the
    // lazy comments route all reaching the core, Rolldown hoists the shared
    // runtime — signals core, solid-js, @solidjs/web, 66,354 B minified —
    // into a `web.js` the entry imports statically (entry 55,609 / 18,354 +
    // web.js 66,354 / 21,912). It ships eagerly, so it is counted; the two
    // compressions cost ≈ 1,223 B brotli over one chunk (39,043 concatenated)
    // and the export glue ≈ 1.3 KB minified. The hand-written live page does
    // not split only because its lazy page is empty: the same page with a
    // template in its lazy route splits the same way. +5,397 B brotli /
    // +13,329 B minified over the compiled base page (the hand-written pair
    // is +3,671 / +11,899). `spread` absent, as on the base page. On `next`
    // @ 11e9fb653 (same harness, `dynamic` mount, one chunk — no tiers to
    // share with): 49,721 / 161,233 — the stack is −9,455 B brotli / −39,270
    // B minified on this page (−11,647 / −42,051 on the hand-written one).
    // Mounted with `dynamic` on this head: 42,002 / 127,779 (−1,736 /
    // −5,816 for `dynamicComponent`). Cap at local measured + 10 B at the
    // 0.01 KB step; CI (Linux, Node 24) must confirm — lower only.
    // Merged onto `next` @ 3c1d51267 (#3860, 2026-10-07): 40.28 -> 40.61 KB,
    // measured at 40,593 B by CI (Size run 37671002618; 122,779 B minified,
    // the statically-imported web.js chunk counted). The 40.28 KB above was
    // local bytes on the branch's pre-merge base; `next`'s bytes since land
    // under it (+816 B minified, as on the hand-written live page). No cap
    // on `next` (a new scenario; `next` cannot bundle the fixture). Cap set
    // at CI measured + 10 B rounded up to 0.01 KB; recorded minified
    // 122,779 B.
    path: "fixtures/compiled/sc-live.jsx",
    compile: { hydratable: true },
    // Size-Exception (a new async memo created over a hold lands its first
    // answer into it, #3800, 2026-10-07): 40.61 KB -> 40.66 KB, measured at
    // 40,645 B by CI (Size run 37684843282) against `next` @ dafad1db3's 40,593
    // (+52 B; 35 B over the cap; +139 B minified, 122,779 -> 122,918; recorded
    // 122,779 -> 122,918) — the signals core: a pending first pass records the
    // transaction it was born into (`_bornIn`), and its first landing stages
    // into it while it is live (`liveTx`, `holdNode`). Cap set at measured + 10
    // B rounded up to 0.01 KB. Accepted by the maintainer 2026-10-07 on the
    // condition hello world stays under 10 KB.
    // Size-Exception (frames: announcement-gated slot/region scans, one
    // TreeWalker pass for `collectSlots`, #3913, 2026-10-08): 40.66 -> 40.83 KB,
    // measured at 40,819 B by CI (Size run 37756065705) against `next` @
    // 8d23a5a13's 40,651 (+168 B; 159 B over the cap; +332 B minified,
    // 122,933 -> 123,265; recorded 122,918 -> 123,265) — the frames client's
    // bytes from the frames eager note (the `sc:tiers`-gated marker scan, the
    // `TreeWalker` walk). Cap set at measured + 10 B rounded up to 0.01 KB.
    // Accepted by the maintainer (2026-10-08, "perf is important enough —
    // it's the point here").
    // Size-Exception (hydration: gather hydratable nodes once per adoption,
    // #3916, 2026-10-08, stacked on #3913): 40.83 -> 40.95 KB, measured at
    // 40,932 B by CI (Size run 37765150570) against #3913's e9c233c81's
    // 40,819 (+113 B; 102 B over the cap; +363 B minified, 123,265 -> 123,628;
    // recorded 123,265 -> 123,628; the two PRs together: +281 B brotli /
    // +695 B minified over `next` @ 8d23a5a13's 40,651 / 122,933) — the
    // adoption-time claim index from the frames eager note. Cap set at
    // measured + 10 B rounded up to 0.01 KB. Accepted by the maintainer
    // (2026-10-08, "perf is important enough — it's the point here").
    // #3884 stacked on next (2026-10-08): measured at 41,057 B brotli / 123,713 B minified
    // by CI (Size run 37877131031). Cap set to that brotli size, rounded up to 0.01 KB.
    // #3898 stacked on this cap (Size run 37878629674) and stayed under it.
    // #3923 stacked on #3898 (Size run 37879895994) and stayed under it.
    // #3928 (2026-10-09): a select value is reapplied when its options arrive,
    // including multiple. Merged with next @ 617d19511: 41,214 B brotli
    // (124,433 B minified). Cap set to that brotli, not above it.
    // Ratchet (2026-10-15): cap unchanged at 41.21 KB, recorded minified
    // 124,433 -> 124,010 B; measured locally (linux) at 41,483 B (124,010 B
    // minified). Lower only: cap at measured + 10 B rounded up to 0.01 KB;
    // recorded minified never raised.
    // mapArray window-staged commit (perf, #4114, 2026-10-16, merged over next @ dbc5d0005 after #4104's ratchet and #4108's observe raises): 41.21 -> 41.77 KB, measured at 41,758 B brotli / 124,658 B minified (+544 B brotli over the cap, +648 B minified over the recorded size): updateKeyedMap stages only the changed window, commits its bookkeeping arrays in place and takes a Map-free pure-removal path. Local measurement; CI's bytes re-base this cap.
    // Size-Exception (deferred hydration of slot occurrences, #4120, 2026-10-17, merged over next @ f3973eae):
    // 41.77 -> 42.68 KB, measured at 42,667 B brotli / 127,635 B minified. The adoption pass
    // mounts no slot occurrence; an event, a write or idle slices after load mount them.
    // Cap at measured + 10 B rounded up to 0.01 KB. Accepted by the maintainer (2026-10-16).
    // Size-Exception (slots in live holes, #4127, 2026-10-17, merged over next @ 7ea9e8f1):
    // 42.68 -> 42.78 KB, measured at 42,765 B brotli / 127,996 B minified. A re-run live
    // hole keeps its slot occurrences mounted, mounts new ones and disposes dropped ones.
    // Cap at measured + 10 B rounded up to 0.01 KB. Accepted by the maintainer (2026-10-17).
    // Ratchet (2026-10-17, binding slots removed, #4124, merged over next @
    // 01270641): 42.78 KB -> 41.48 KB, recorded minified 127,996 -> 123,926 B;
    // measured locally (linux) at 41,463 B (123,926 B minified). Lower only:
    // cap at measured + 10 B rounded up to 0.01 KB; recorded minified never
    // raised.
    // A held error reaches a derivation of `latest` (#4129, #4106) plus the
    // store delete key count (#4132) and root owners' flags slot (#4136),
    // 2026-10-18, measured on next @ 5c8ec966: 41.48 -> 41.52 KB, measured
    // locally at 41,503 B brotli / 123,984 B minified (+58 B minified: 51 B from
    // #4129, which passed alone under the brotli cap, and the rest from the
    // other two). Cap at measured + 10 B rounded up to 0.01 KB. Accepted by
    // the maintainer (2026-10-17).
    // record-only writes mount from the last slot walk (#4139, 2026-10-18): 41.48 -> 41.64 KB, measured locally at 41,628 B brotli / 124,449 B minified (+523 B minified over the recorded size): a write carrying only slot records mounts the occurrences it names from the frame's cached walk instead of walking the frame again (eager hydration of a 400-slot page walked it 401 times). Accepted by the maintainer (2026-10-18). Cap at measured + 10 B rounded up to 0.01 KB.
    // Flush content passes walk only non-slot keys (#4139, 2026-10-18): 41.64 KB -> 41.66 KB, measured locally at 41,649 B brotli / 124,645 B minified (+196 B minified over the recorded size): a document's slot record writes no longer each enumerate the whole record store; shop page JS at 4x, eager 564 -> 361 ms, deferred 516 -> 375. Accepted by the maintainer (2026-10-18). Cap at measured + 10 B rounded up to 0.01 KB.
    // Size-Exception (dependency edges for deferred hydration, 2026-10-17, over
    // next @ fb498491): 41.48 -> 42.18 KB, measured locally (linux) at 42,169 B
    // brotli / 126,460 B minified against next's 41,439 / 123,929 (+730 B;
    // +2531 B minified). Deferred hydration mounts only the slot occurrences
    // the server recorded as readers of the written signal or store (an index
    // built from the per-frame `sc:deps` records), falling back to mounting
    // everything on an unnamed, wide or unrecorded write; a dev-only check
    // warns when a mount reads a signal its record lacks. The plain-signal
    // namer (`<owner id>~<n>`, restarted on each owner pass) ships with the
    // frames client, which installs it into a null-checked slot in
    // createSignal; a plain store goes by its root's name on the same count
    // (createStore calls the same slot, and the write hook resolves a store
    // proxy or property node to it); signals and app scenarios keep their
    // minified size, except the compiled hydrating app (+3 B: a store setter
    // hands its proxy to the write hook). Cap at measured + 10 B rounded up to
    // 0.01 KB; recorded minified = measured.
    // Re-measured after merging next @ ed51af36 (#4139 landed first): 42.18 KB -> 42.39 KB, measured locally (linux) at 42,375 B brotli / 127,178 B minified; the edges growth over that next is unchanged in kind. Accepted by the maintainer (2026-10-19). Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Live holes into the lazy `wire` tier (2026-10-19, over next @ a9f7e2d7): 42.39 KB -> 42.13 KB, measured locally (linux) at 42,112 B brotli / 126,066 B minified. The hole and attr-hole appliers move out of the eager frames client into `wire`, which loads only when a response or document has a live hole. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Morph into the lazy `wire` tier (2026-10-19, over the live-holes cut): 42.13 KB -> 41.38 KB, measured locally (linux) at 41,365 B brotli / 123,281 B minified. The range morph (`reconcileChildren`, grafts, keyed range moves) leaves the eager frames client; it runs only when content lands over content, and a frame call on a page that shows frames starts the tier load with its request. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Records on the wire (2026-10-19, over next @ 2aa9e86a): 41.38 KB -> 41.11 KB, measured locally (linux) at 41,098 B brotli / 122,561 B minified. The frames stream carries versioned record batches (`{ id, version, r }`) the host writes as they arrive; the client's chunk-to-record translation (`chunkToRecords`) moves to the server's encoder. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Lane frame member cancels its lane dirty (#4137, 2026-10-19, over next @ 32652bba): 41.11 KB -> 41.17 KB, measured in CI at 41,159 B brotli / 122,731 B minified (+136 B minified over next): GlobalQueue._update drops a lane-dirty zombie whose parking owner is lane work (a lane-derived node, or an effect listed in the lane) instead of re-running it, so a <Show> branch its own lane withdrew no longer reads a stale condition. Correctness; gated on laneStageHook (core floor unchanged). Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Stale staged error cleared on re-run (#4109, 2026-10-19, over next @ fda29a4c): 41.17 KB -> 41.23 KB, measured in CI at 41,215 B brotli / 122,766 B minified (+29 B minified over next): a re-run pass drops an earlier pass's staged error before it computes, so a recompute that no longer throws does not publish the old one. Correctness; Size-Exception accepted by the maintainer (2026-10-19). Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Lazy memo read through a rebuilt child memo (#4142, 2026-10-19, over next @ a9b9f9e4, accepted by the maintainer): 41.23 -> 41.31 KB, recorded minified 122,766 -> 122,880 B, measured locally (linux) at 41,294 B brotli / 122,880 B minified (+114 B minified over the recorded size): a disposal during a pending pass defers releasing lazy memos until the pass ends, so a memo the rebuilt child reads again is not released and re-run. Correctness; CI re-bases.
    // Every comparator call guarded, default comparators on a fast path (#4111, 2026-10-20, over next @ 6371b910): cap 41.31 KB unchanged, recorded minified 122,880 -> 122,907 B (+27 B), measured in CI at 41,283 B brotli. `isSame` is the one guarded comparator call (a NotReady read is a change, any other throw goes to the node's boundary, A3), with `isEqual` on a fast path so the propagation benches keep next's speed. Size-Exception accepted by the maintainer (2026-10-19). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // Writable memo write clears its error without a torn read (#4110, 2026-10-20, over next @ 7014aca4, accepted by the maintainer): 41.31 KB (unchanged), recorded minified 122,907 -> 122,967 B, measured locally (linux) at 41,300 B brotli / 122,967 B minified (+60 B minified over the recorded size), which includes #4163's +9 B merged without re-recording: a write to an errored writable memo recovers it at commit and keeps the error shown until then, and clears an error a pass staged under the same hold. Correctness; matches CI's numbers.
    // Verdict-mount lane provenance for nested first passes (#4166, 2026-10-20, over next @ 5a4b2e85): 41.31 KB -> 41.42 KB, recorded minified 122,967 -> 123,015 B (+48 B), measured in CI at 41,410 B brotli. A module-local laneRoot carries the mount's lane through nested first passes, gated on the lane engine, so bundles without it shrink. Size-Exception accepted by the maintainer (2026-10-20). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // Throwing cleanups no longer abort teardown (#4213, 2026-10-21, over next @ a2a5b6f8): 41.42 KB (unchanged), recorded minified 123,015 -> 123,010 B (-5 B), measured in CI at 41,403 B brotli. Every onCleanup and effect cleanup runs when one throws; the first error is rethrown by a root's dispose() or at the end of the flush. Size-Exception accepted by the maintainer (2026-10-21). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // Keyed optimistic guess folds a correction (D-34, #4210, 2026-10-21, accepted by the maintainer 2026-10-22, re-measured over next @ db8241ce): 41.42 -> 41.47 KB, recorded minified 123,010 -> 123,120 B (+110 B: the page carries the lane engine's fold hooks, as `signals: + isPending/latest`), measured locally (linux) at 41,452 B brotli. Correctness. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Bug-fix batch (2026-10-26, over next @ 95dd480f): 41.47 KB -> 41.56 KB, recorded minified 123,120 -> 123,192 B (+72 B), measured in CI at 41,547 B brotli. Same growth as the live floor: the 2026-10-26 bug-fix batch: #4279 hydrated Errored runs its content in the hydration pass (+82 B minified), #4281 latest()-first throw (+51), #4280 derived store follows a memo's pending/errors (+15), #4277 outer boundary recovers after an inner rethrow (+11), #4278 per-key isPending (+11), net of #4261 moveBefore (-39) and layout. Accepted by the maintainer (2026-10-26). Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Off-screen fallback disposed in the pass that picks content (#4282 / #4268, 2026-10-26, over next @ fbd375d1): cap 41.56 KB unchanged, recorded minified 123,192 -> 123,216 B (+24 B; +24 B over next), measured in CI at 41,531 B brotli. A re-armed Loading disposes a fallback its committed output does not show in that pass, so the fallback's pending render effects stop holding the frame. Size-Exception accepted by the maintainer (2026-10-26). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // An isPending() probe wakes a dormant memo outside its window (#4366, 2026-10-28, over next @ 5f60713a): cap 41.56 KB unchanged, recorded minified 123,216 -> 123,182 B (+6 B minified over next), measured locally (linux) at 41,831 B brotli. A lazy or dormant memo (an unowned memo left with no reader) woken by a read inside `isPending`/`latest` recomputed inside the probe's window, so it derived from its sources' committed values; the wake now runs outside it, as a pull does (A31). Correctness. Recorded minified = measured; CI re-bases.
    // A served rejection re-serves in its claim window's round (#4375, 2026-10-28, over next @ b68942ca): cap 41.56 KB unchanged, recorded minified 123,182 -> 123,191 B (+9 B minified over next), measured locally (linux) at 41,874 B brotli. A reader the hydration resume creates in the claim window's own round, on a later round than the one a served rejection landed in, re-served the rejection instead of re-asking it (an `isPending` of a memo over it, outside the claim, re-asked). The `ssrSource` check stays inline at its three sites (hoisting it to a local saved 12 B minified but cost up to +92 B brotli on the server-component pages; the maintainer chose inline, 2026-10-28). Correctness; Size-Exception accepted by the maintainer 2026-10-28. Recorded minified = measured; CI re-bases.
    // A frame node re-run outside its hold re-derives the readers of the staging it replaces (#4378, 2026-10-28, over next @ b68942ca): cap unchanged, recorded minified 123,182 B unchanged, measured locally (linux) at 41,948 B brotli / 123,182 B minified (+16 B minified over next). A held boundary output, and the boundary trees and outputs above it, re-run outside the hold published the committed fallback back unchanged, so their readers kept the hold's stale run of the content and the landing applied it: an empty hole. The re-derive sits in recompute's mainline-publish arm, the one place every frame node drops a staging. Correctness.
    // A frame node re-run outside its hold re-derives the readers of the staging it replaces (#4378, #4390, 2026-10-28, re-recorded over next @ cbc0eebd): recorded minified 123,191 -> 123,203 B (+12 B minified over next's record), measured locally (linux) at 41,872 B brotli. Recorded minified = measured; CI re-bases.
    // An Errored heals when the last reader that caught its error is disposed (#4373, 2026-10-28, re-recorded over next @ b68942ca): cap 41.56 KB unchanged, recorded minified 123,182 -> 123,228 B (+46 B minified over next's record), measured locally (linux) at 41,856 B brotli. A boundary's readers become a reader -> source map, so an error boundary waits on what threw only while a reader that caught it is alive. Correctness (Ryan's ruling on #4373). Recorded minified = measured; CI re-bases.
    // Batch re-record (2026-10-29, over next @ 3b7ea81c): 41.56 -> 42.61 KB, recorded minified 123,733 -> 125,129 B (+1396 B), measured in CI at 42,595 B brotli. Growth is the 2026-10-29 bug-fix batch (#4401, #4397, #4383, #4393, #4406); the maintainer asked for one re-record on next after it (2026-10-29). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // Verdict and lane upkeep folds out of builds without those engines (2026-10-29, over next @ 9545058d): 42.61 -> 42.62 KB, recorded minified 125,129 -> 125,165 B (+36 B), measured in CI at 42,610 B brotli. The engines' hook guards: the floors drop 285 B minified (hello world 10,059 -> 9,967 B brotli, back under the 10 KB stop), a build with the verdict engine carries the guards. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Re-record after the 2026-10-29 afternoon batch (#4418, #4414; 2026-10-29, over next @ 5d57e12a): 42.62 KB -> 42.65 KB, recorded minified 125,165 -> 125,266 B (+101 B), measured in CI at 42,640 B brotli. Growth is #4414 (a truncated fragment's fresh render computes what the server never sent: the truncation sweep deletes unsettled records at DOMContentLoaded, +~100 B minified in solid's hydration client); the maintainer said merge (2026-10-29). Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Batch re-record (2026-10-30, next @ 32163a9, size job 123956613767): cap unchanged, recorded minified 125,266 -> 125,285 B, measured in CI at 42,636 B brotli. Growth is the 2026-10-30 merges (#4424, #4436, #4416, #4442); #4416's truncation sweep is the +19 B minified on the hydrating scenarios. Cap at measured + 10 B rounded up to 0.01 KB where over; recorded minified = measured.
    // A held memo's parked reader re-derives at the seam (#4439, 2026-10-30, over next @ b249ad96): 42.65 KB -> 42.67 KB, recorded minified 125,285 -> 125,374 B (+89 B), measured locally (linux) at 42,655 B brotli. `laneSeams` also re-derives a reader whose pass read a held node, so `isPending` of a memo parked behind a held one turns true. Correctness. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // A probe beside `latest()` outside any Loading no longer loops on a refetch (F-6, D-23; 2026-10-30, over next @ 7135a77a): 42.67 KB -> 42.71 KB, recorded minified 125,374 -> 125,450 B (+76 B), measured locally (linux) at 42,693 B brotli. `pendingVerdict` remembers the transaction a `latest` read of an unheld flight opened, and a probe in it joins the verdict lane without asking to re-run at its landing (the re-run re-opened it every flush). Correctness. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Batch re-record (2026-10-30, over next @ 563b6b0): cap unchanged, recorded minified 125,450 -> 125,478 B (+28 B), measured locally (linux) at 42,695 B brotli. Growth is the 2026-10-30 merges (#4454, #4457, #4461). Recorded minified = measured.
    // D-28's verdict-seat reset compares holds, not lane objects: a seated leaf reading a merged transaction's verdict lane stays the hold's verdict reader (`laneRead`) (#4427, #4455, 2026-10-30, over next @ cddaa76): 42.71 KB -> 42.73 KB, recorded minified 125,478 -> 125,518 B (+40 B), measured locally (linux) at 42,715 B brotli. Correctness. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // #4428 fallback memo lazy (+7 B over next @ ab3d2add, which sits +15 over this record; 2026-10-30): 42.73 KB -> 42.75 KB, recorded minified 125,518 -> 125,540 B (+22 B), measured locally (linux) at 42,735 B brotli. Correctness. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // A staged error reaches the memos and derived stores that derive from it (#4456, 2026-10-30, re-measured over next @ b773146): 42.75 KB -> 42.79 KB, recorded minified 125,540 -> 125,655 B (+115 B), measured locally (linux) at 42,777 B brotli. The settle walk marks a derivation of a staged error with it, and a derived store's family hears it (D-41), with the verdict engine alone. Correctness; Size-Exception in #4456. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // A verdict reader born into a hold joins it at its re-pass (#4471, #4467, 2026-10-30, re-measured over next @ 749b0d7): 42.79 KB -> 42.83 KB, recorded minified 125,655 -> 125,684 B (+29 B), measured locally (linux) at 42,817 B brotli. Correctness (D-25, D-13); Size-Exception in #4471 for the floor. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // A derived store with no live leaf skips its flight's observe (#4479, 2026-10-30, re-measured over next @ 663ecb0): cap unchanged at 42.83 KB, recorded minified 125,684 -> 125,706 B (+22 B), measured locally (linux) at 42,822 B brotli. Correctness (F-3, D-11); Size-Exception in #4479 for the floor. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // A lane's held reader never makes the flush join the lane (D-37, #4440, 2026-10-30, over next @ d0fc2851): 42.83 KB -> 42.87 KB, recorded minified 125,706 -> 125,724 B (+18 B), measured locally (linux) at 42,860 B brotli. joinFuture returns on a lane's transaction, gated on the lane engine (bundles without lanes pay 0 B). Correctness. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Batch re-record (2026-10-30, over next @ 643a7a7: #4473, #4475, #4478, #4459): 42.87 KB -> 42.95 KB, recorded minified 125,724 -> 126,018 B (+294 B), measured at 42,931 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-10-30, over next @ b5077ea: #4499, #4500, #4493, #4488, #4498): 42.95 KB -> 43.01 KB, recorded minified 126,018 -> 126,181 B (+163 B), measured at 42,996 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-10-30, over next @ 71a6a75: #4512, #4506, #4509): 43.01 KB -> 43.02 KB, recorded minified 126,181 -> 126,196 B (+15 B), measured at 43,009 B brotli. Re-recorded once after the batch, per the batch process.
    // #4510 (a committed memo keeps its posture over a pending verdict read; #4408, D-25), measured over next @ 6bde511 with #4510 merged in: 43.02 KB -> 43.06 KB, recorded minified 126,196 -> 126,293 B (+97 B), measured at 43,044 B brotli. Growth accepted by the maintainer (2026-10-31).
    // Batch re-record (2026-11-01, over next @ 62745f6 with #4535 merged in, size job 124750323866; batch #4547, #4554, #4558, #4555, #4560, #4535): 43.06 KB -> 43.15 KB, recorded minified 126,293 -> 126,178 B (-115 B), measured at 43,132 B brotli. Minified shrank (#4560's savings); the brotli over the old cap is #4558's accepted growth plus mangle layout. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-01, over next @ 689347f, size job 124769765997 on #4563's head, whose non-test code is next's; batch #4546, #4563, test-only #4571): 43.15 KB -> 43.17 KB, recorded minified 126,178 -> 126,177 B (-1 B), measured at 43,152 B brotli. Minified shrank; the brotli over the old cap is mangle layout. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-01, over next @ 8a8e950: #4564, whose growth on the optimistic-engine rows the maintainer accepted 2026-11-01 07:10, "Accept with cut"): 43.17 KB -> 43.19 KB, recorded minified 126,177 -> 126,223 B (+46 B), measured at 43,171 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-01, over next @ 39f951b: #4549, #4551, #4550, #4578; #4549's observe/attribution growth approved by the maintainer by merge, #4578 accepted at review): cap unchanged at 43.19 KB, recorded minified 126,223 -> 126,241 B (+18 B), measured at 43,173 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-01, over next @ 77be406, size job 124886513372: #4582, #4583, #4586, #4572, #4567, #4585, #4581): 43.19 KB -> 43.24 KB, recorded minified 126,241 -> 126,406 B (+165 B), measured at 43,226 B brotli. #4582 and #4581 (accepted), #4585 (accepted). Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-01, over next @ 25fb7be, size job 125017213350: #4594): cap unchanged at 43.24 KB, recorded minified 126,406 -> 126,429 B (+23 B), measured at 43,188 B brotli. #4594 (accepted by the maintainer). Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-02, over next @ a56b10b, size job 125156290178: #4596, #4601, #4602, #4603, #4608): 43.24 KB -> 43.26 KB, recorded minified 126,429 -> 126,477 B (+48 B), measured at 43,249 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-02, over next @ 97e1826, size job 125171473550: #4611): 43.26 KB -> 43.30 KB, recorded minified 126,477 -> 126,622 B (+145 B), measured at 43,289 B brotli. #4611's growth was accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-02, over next @ 7ea8706, size job 125205107698: #4614, #4615): cap unchanged at 43.30 KB, recorded minified 126,622 -> 126,630 B (+8 B), measured at 43,288 B brotli. The growth of #4614 and #4615 was accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-02, over next @ 592a43b, size job 125384016098: #4623): 43.30 KB -> 43.63 KB, recorded minified 126,630 -> 127,466 B (+836 B), measured at 43,614 B brotli. #4623's growth was accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-02, over next @ 343f007, size job 125476580572: #4625): 43.63 KB -> 43.75 KB, recorded minified 127,466 -> 127,958 B (+492 B), measured at 43,736 B brotli. #4625's growth was accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-02, over next @ f8080f3, size job 125582643125: #4620, #4621, #4604, #4630): 43.75 KB -> 43.84 KB, recorded minified 127,958 -> 127,995 B (+37 B), measured at 43,822 B brotli. #4620 and #4621 were accepted by the maintainer; #4604 and #4630 are size-neutral on the gated rows. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-03, over next @ 885b99b, size job 125684994005: #4633, #4634, #4637): 43.84 KB -> 43.87 KB, recorded minified 127,995 -> 128,235 B (+240 B), measured at 43,860 B brotli. #4633, #4634 and #4637 were accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-03, over next @ 6e569c7, size job 125766182293: #4639, #4641): 43.87 KB -> 43.97 KB, recorded minified 128,235 -> 128,356 B (+121 B), measured at 43,959 B brotli. #4639 and #4641 were accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-03, over next @ ccfc7ea, size job 125848841075: #4653, #4655, #4657, #4659): 43.97 KB -> 44.05 KB, recorded minified 128,356 -> 128,562 B (+206 B), measured at 44,040 B brotli. The growth of #4653, #4655 and #4659 was accepted by the maintainer; #4657 and #4654 are size-neutral on the gated rows. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-03, over next @ 061b013, size job 126059550469: #4656, #4658, #4663): 44.05 KB -> 44.19 KB, recorded minified 128,562 -> 128,738 B (+176 B), measured at 44,177 B brotli. The growth of #4656, #4658 and #4663 was accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-03, over next @ ab5b5cb, measured locally: #4667, #4669): cap unchanged at 44.19 KB, recorded minified 128,738 -> 128,866 B (+128 B), measured at 44,149 B brotli. The growth of #4667 and #4669 was accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Re-record (2026-11-05, over next @ 5208944, measured locally: #4682, #4677): 44.19 KB -> 44.34 KB, recorded minified 128,866 -> 129,402 B (+536 B: #4682 +7 B, #4677 +529 B), measured at 44,324 B brotli. Re-recorded in the fix's own change rather than in a batch, at the maintainer's request.
    // 2026-11-07: the producer clause (M1 lanes + S-51..S-57, S-46's plain row,
    // #4689): measured 44,755 B / 131,093 B minified; the cap raised in
    // its PR with the growth accepted (the rulings' cost on this chunk).
    // 2026-11-08: S-58 (the gate with any hop count): born-held mounts collected into a
    // lane-module list, scanned incrementally — measured 44,840 B / 131,330 B minified.
    // 2026-11-09 (#4726, over next @ db3d13d, measured locally, matching the PR's size job): a zombie does not retry an errored source (#4405's one-hop livelock, +11 B) and the S-46 mount stamp passes through a boundary in the mount (S-58, +33 B, lane engine only): 44.85 KB -> 44.87 KB, recorded minified 131,330 -> 131,469 B (+139 B), measured at 44,853 B brotli. Growth accepted by the maintainer.
    // 2026-11-09 (merge of next @ 5eaaf93 into #4729, measured locally): the guess carrier and #4732 together: 44.87 KB -> 44.95 KB, recorded minified 131,469 -> 131,690 B, measured at 44,935 B brotli. Both growths accepted by the maintainer.
    // 2026-11-10 (store guess carrier, #4729 third round): an optimistic family's target is marked at creation (`t.o`), the read-path gate a null check and a field test: measured 44,957 B / 131,704 B minified (+7 B brotli over the record; brotli layout). 0 B on the core floor and the compiled floor.
    // 2026-11-10 (the guess layer split, over next @ 083a0bd78, size job 42782123117): the arms only a written guess reaches — `optimisticWrite`, `applyGuesses`, `take`, `supersede`, `laneCorrections`, `laneOutcome`, a write landing on a guess, a revert landing's give-back — move from lanes.ts to guesses.ts, installed with `createOptimistic`/`createOptimisticStore` (lanes.ts `installGuessLayer`, scheduler.ts `installGuessHooks`); the sub-hold core every lane needs stays in lanes.ts. This page no longer carries the layer: 44.96 KB -> 44.39 KB, recorded minified 131,704 -> 129,924 B, measured at 44,372 B brotli. Pay-for-use: the §8.6 split (b3926358b) ported onto today's lanes.ts; rules untouched, 50k × 3 seeds diffed against next's recording, no screen moves.
    // 2026-11-12 (#4777, over next @ dc33de680, measured locally): a restart gives back the hold its pass adopted and every hold the pass merged in since (dropFlushTx undoes the merges in reverse), Ryan accepted the bytes 2026-11-12: 44.39 KB -> 44.48 KB, recorded minified 129924 -> 129838 B, measured at 44480 B brotli / 129838 B minified.
    // 2026-11-12 (#4777 merged with next @ 0895916, #4792's reader posture included; size job on 461b6be): the two accepted growths stacked: 44.48 KB -> 44.51 KB, recorded minified 129838 -> 129815 B, measured at 44.50 KB brotli / 129815 B minified. Both accepted by the maintainer.
    // Batch re-record (2026-11-12, over next @ bc423eb, size job 131510061057, after #4816 and #4810): 44.51 KB -> 44.67 KB, recorded minified 129,815 -> 130,192 B (+377 B), measured at 44,659 B brotli. #4816 (#4806 child shapes, lane engine only); growth accepted by the maintainer (2026-11-12).
    // 2026-11-12 (#4826, over next @ 4de85c2b8, size job 131576088944): 44.67 KB -> 44.85 KB, recorded minified 130,192 -> 130,859 B (+667 B), measured at 44,831 B brotli. A pass that asks reads ahead on the screen as a sync pass does (S-51 re-ruled 2026-11-12, #4778): the asker guard is out; the hold waits on the frame flight the seam parked, a second write supersedes it, and memos over a re-derived verdict memo adopt it (verdict.ts `r5`, `park`, `reask`, `adoptParked`) — behind the verdict engine's hooks, so only bundles with isPending/latest carry it (core floor -20 B minified, every-store -561 B). Growth accepted by the maintainer 2026-11-12. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // 2026-11-13 (#4827, #4824 and #4825: two guesses on one optimistic store around another action's refresh; over next @ 5755ddd, size job 131653758345 on 9e71e43): 44.85 KB -> 44.95 KB, recorded minified 130,859 -> 131,051 B (+192 B), measured at 44,935 B brotli. A dropped hold staging re-notifies its readers in a guess lane (#4825), a render effect pending on another hold's re-asks is seated (#4824), and a memo a guess lane's re-run creates reads its parent's flight as the screen (the compiled `{c ? a : b}` row). Lane engine only; growth accepted by the maintainer (2026-11-13).
    // 2026-11-13 (#4831: a render effect born in a held lane's frame (a `<For>` row's binding) gets its first run on the committed world when a correction ends the lane and drops its parked runs; over next @ ccb438d, size job 131986272150 on 9e8fceb): cap unchanged at 44.95 KB, recorded minified 131,051 -> 131,074 B (+23 B), measured at 44,922 B brotli. Lane engine only; growth accepted by the maintainer (2026-11-13).
    // 2026-11-13 (the frames client parses server HTML through the app's Trusted Types policy, over next @ f00ce6f52, measured locally): 44.95 KB -> 44.98 KB, recorded minified 131,074 -> 131,150 B (+76 B), measured at 44,963 B brotli. The wiring the frames scenario records: `parseFragment` assigns what an installed wrap returns, and the client entry installs `trustedHTML` from `@solidjs/web`. The compiled templates themselves are unchanged (0 B on a page with no server components). Cap at measured + 10 B rounded up to 0.01 KB.
    // 2026-11-14 (#4842, #4840: a reader of a shown, unheld lane's own flight is not re-queued at every reveal; over next @ 8a6de0f, size job 132241640190 on 795d0bc): 44.98 KB -> 45.01 KB, recorded minified 131,150 -> 131,126 B (+18 B over its base), measured at 44,998 B brotli. Lane engine only; growth accepted by the maintainer (2026-11-14).
    // 2026-11-14 (#4860, #4859: lane work served a flight's committed value waits on it at a staged read before any transaction; over next @ 1212095, size job 132444975737 on 59de1aac): 45.01 KB -> 45.04 KB, recorded minified 131,126 -> 131,260 B (+134 B: #4850's owner-height lift +102 B, accepted by the maintainer 2026-11-14 and not re-recorded on this page, #4858's re-arm read of a pending tree +19 B, this fix +13 B), measured at 45,025 B brotli. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // 2026-11-14 (#4867, #4864: a lane render effect reading a member pending only on refresh() re-asks shows that member's latest value (D-34 ¶3); over next @ 2801faf (after #4865, #4866), size check job 132581668765 on cf7f056): 45.04 KB -> 45.09 KB, recorded minified 131,260 -> 131,377 B (+117 B: +19 B this fix, +98 B from #4865 and #4866, not re-recorded on this page), measured at 45,071 B brotli. Lane engine only; growth accepted by the maintainer (2026-11-14). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // 2026-11-15 (#4879, #4870 fix over next's later growth (#4877, #4881); over next @ c927463, size check job 132652635603 on 9690737): 45.09 KB -> 45.13 KB, recorded minified 131,377 -> 131,454 B (+77 B: next's growth plus this fix), measured at 45,114 B brotli. Same +65 B minified as the first record; next itself grew under the old caps. Growth accepted by the maintainer (2026-11-15). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // 2026-11-15 (#4893, #4889: a lane's leaf reads a member pending only on refresh() re-asks as the screen (D-34 ¶3, F-11); over next @ 4195272 (after #4892, #4894, #4895), measured locally (local matched CI's size check to the byte on this branch)): cap unchanged at 45.13 KB, recorded minified 131,454 -> 131,473 B (+19 B: this fix plus growth carried on next), measured at 45,093 B brotli. Lane engine only; growth accepted by the maintainer (2026-11-15). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // 2026-11-16 (#4908, Milo's lean.test.ts repros: sync glitches S0-S4, netted ticks, held user effects, T1/E1/K1; over next @ 221b5f9, measured locally with the native compiler, which matched CI's size check to the byte on this branch): 45.13 KB -> 45.54 KB, recorded minified 131,473 -> 132,748 B (+1275 B), measured at 45,497 B brotli. Most of it is the verdict engine's K1 revert (D-8) and asked-question tail (A19 exc. 2), behind the verdict hooks: bundles without isPending/latest fold it away. The flush-time D-8 check (CodSpeed fix: the per-write one had cost setSignal its inlining) is part of it. Growth accepted by the maintainer (2026-11-16). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // 2026-11-16 (#4908 perf follow-up: the T1 commit drop moved to a cold helper so the commit loop keeps commitPendingNode inlined, CodSpeed update1to1; measured locally, matching CI): cap unchanged at 45.54 KB, recorded minified 132,748 -> 132,781 B (+33 B), measured at 45,502 B brotli. Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // Batch re-record (2026-11-16, over next @ f57cc89, Size run 43933689471: #4930, #4933, #4934, #4942, #4943, #4944, #4945, #4946, #4947, #4948): 45.54 KB -> 45.56 KB, recorded minified 132,781 -> 132,841 B (+60 B), measured in CI at 45,550 B brotli. #4948 (#4927) lane module growth. Each fix was accepted by the maintainer (2026-11-16). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // Batch re-record (2026-11-17, over main @ 3b544ea, measured locally with the native compiler, matching CI's size check to the byte on #4980's base: #4976, #4978): 45.56 KB -> 45.59 KB, recorded minified 132,841 -> 132,878 B (+37 B), measured at 45,580 B brotli. #4976 (#4966: a first read behind isPending() is not held as a mount) and #4978 (#4969: reasks() walks a pending-source cycle once), lane/verdict engine only; both merged on the maintainer's go with their growth accepted (2026-11-17). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // Re-record (2026-11-17, over main @ d0967849a, measured locally with the native compiler, matching CI's size check to the byte): cap stays 45.59 KB, recorded minified 132,878 -> 132,919 B (+41 B), measured at 45,574 B brotli. #4979 (#4971: a corrected lane's void staging re-notifies the readers that showed it), lane engine only; growth accepted by the maintainer (2026-11-17). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // Batch re-record (2026-11-17, over main @ bf43068 + #4995, Size run 44193649388 check job): 45.59 KB -> 45.62 KB, recorded minified 132,919 -> 132,980 B (+61 B), measured in CI at 45,607 B brotli. #4994 (#4987: a run under a held Loading on swap applies), #4992 (#4991: a user write on a derived signal counts in the flush netting) and #4995 (#4990: a derivation leaving a guess lane re-notifies its readers); each accepted by the maintainer (2026-11-17). Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // 2026-11-18 (#4999, #5004: a held Loading `on`'s top-level children show a later guess beside a For (D-33, F-1); lane engine and boundary output only, gated on the lane hook so non-lane bundles pay 0 B; CI Size run 44247054761, over main @ ac2f97c): cap 45.62 KB unchanged, recorded minified 132,980 -> 133,066 B, measured at 45,600 B brotli.
    // 2026-11-18 (#5011, #5017 from #5013: a delegated container's capture listener clears the event-owner mark so a re-dispatched Event runs its handlers again; +89 B minified on every bundle with delegation; CI Size run 44281451857, over main @ e57fc3f): cap 45.62 KB -> 45.64 KB, recorded minified 133,066 -> 133,151 B, measured at 45,625 B brotli. Growth accepted by the maintainer (2026-11-18: "We shouldn't block a good pr on size").
    // 2026-11-18 (#5023, #5043 from #5025: hydration replay of a shadow-root event uses the target the bootstrap captured in flight; +100 B minified on hydrating bundles, hello world 0 B; plus #5018/#5020/#5041's layout drift on this page; CI size check job 135211932619 on dcb4385, over main @ 445012d): cap 45.64 KB -> 45.76 KB, recorded minified 133,151 -> 133,239 B, measured at 45,749 B brotli. Growth accepted by the maintainer (2026-11-18: "take on 5025 too", "you can merge 5042 and 5043 on green"). Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // 2026-11-19 (#5055: markRaw accepts a class, +7 B minified, +42 B brotli from layout drift (the compiled base page moved -42 B); CI size head job 135428351139 on 8d9bf2b, over main @ 7f86b2d): cap 45.76 KB -> 45.79 KB, recorded minified 133,239 -> 133,275 B, measured at 45,776 B brotli. Raise accepted by the maintainer (2026-11-19). Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // 2026-11-19 (#5085, carries #5075 for #5073: a mount pending only on its own lane's reveal no longer blocks that lane (S-30); lanes.ts heldMountUnder, lane bundles only; CI size head job 135764846606, over main @ bab8a53): 45.79 KB -> 45.80 KB, recorded minified 133,275 -> 133,347 B, measured at 45,785 B brotli. Growth accepted by the maintainer (2026-11-19: "we can raise caps"). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // 2026-11-21 (#5153: a hydrated stream claims its first buffered value before later yields or a throw; normalizeIterator guards its later pulls and a settled promise of a stream goes through it; +153 B minified on hydrating bundles; CI size run 44910497132 on 6cdfec9, over main @ 8399755a): 45.80 KB -> 45.83 KB, recorded minified 133,347 -> 133,509 B, measured at 45,811 B brotli. Correctness. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // 2026-11-26 (re-record on main @ 5420b4a, after the 11-24 fix batch and 2.0.4): measured 45,853 B brotli / 133,520 B minified (was over its cap with the minified allowance nearly spent). Cap at measured + 10 B; recorded minified reset to the measure.
    // Nested Errored release (#5269, 2026-12-02, over main @ a88836f, measured locally with the CI gate): 45.87 KB -> 45.91 KB, recorded minified 133,520 -> 133,760 B (+57 B minified over base, the parent walk in `keeps()`), measured at 45,891 B brotli. Accepted by the maintainer (2026-12-02, "Fine raise cap"; three trims measured, none smaller). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // 2026-12-02 (#5177: a GET server function throws a clear error when its codec arguments encode to multipart (a file among them), and its long-argument POST fallback sends the encoding it already made instead of encoding the arguments again; +106 B minified on every server-function page; re-recorded over main @ 9f7d51d, measured locally with the CI gate): 45.91 KB -> 45.96 KB, recorded minified 133,760 -> 133,866 B, measured at 45,946 B brotli. Accepted by the maintainer (2026-12-02, "as is and we can revisit"). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // 2026-12-04 (#5319 for #5284: the frame-address argument digest quotes strings and keys, names a class instance by its own string form, and folds with FNV-1a, so different arguments no longer share an address; +110 B minified on every page with the frames client; CI size head job 144913328286 on 4a37e13, over main @ 6e6963b): cap unchanged at 45.96 KB, recorded minified 133,866 -> 133,954 B, measured at 45,944 B brotli. Accepted by the maintainer (2026-12-04, decision card "Accept and raise the cap"). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // An Errored heals when the last reader that caught its error is disposed (#4373, #4384, 2026-10-28, re-recorded over next @ cbc0eebd): recorded minified 123,191 -> 123,249 B (+58 B minified over next's record), measured locally (linux) at 41,899 B brotli. Recorded minified = measured; CI re-bases.
    // Boundary readers keyed by the source they wait on (#4373), with enterLane's tail folded into one else-chain as an offset (-29 B on lane pages) (#4384, 2026-10-28, re-recorded over next @ 1b32ff2e): recorded minified 123,203 -> 123,224 B (+21 B minified over next's record), measured locally (linux) at 41,966 B brotli. Recorded minified = measured; CI re-bases.
    // latest() read inline and through a memo show the same screen (#4284 through a memo; a plain write beside an async memo), 2026-10-29, over next @ 7ebd4a32: recorded minified 123,224 -> 123,733 B (+403 B minified over next), measured locally (linux) at 42,119 B brotli (+169 B over next). A render effect a verdict memo's change re-runs reads as its verdict reader for that pass (`laneDirty`), a pass that read a staging before the frame had a transaction re-derives once as a verdict reader only if the frame parks, `latest()` of a first load in flight in a verdict lane is loading (also through an identity memo, a derived store and `isPending`), a lane's dissolution leaves such a load and the nodes pending on it uninitialized instead of committing `undefined`, a verdict lane born at a seam is judged at it, a pass born in a staged reader stays the frame's on a verdict-memo read (C4, #4010), a plain write beside `latest()` computes once (the seam re-derives a pre-transaction staged reader only if the frame parks), a verdict reader's plain read of a staging in a transaction only a `latest()` opened is the frame's read, so a memo of `latest()` computes once too (D-22; not a pass with no value yet, D-6), and an error stays the display while the memo it came through re-asks, a Loading fallback behind it included (D-39, async-gen 91501 #1831). recompute's CONFIG_VERDICT clear now sits behind the lane engine: -21 B minified on every floor. Correctness; the maintainer: "only flag me if brotli goes more than 20kb" (2026-10-29). Cap unchanged; recorded minified = measured.
    // Hydration completion and resume fixes (#5320 from #5310/#5312, 2026-12-04, over main @ 5a729a9 after #5319, CI Size run 47317857105): 45.96 KB -> 45.99 KB, recorded minified 133,954 -> 134,183 B, measured at 45,976 B brotli. A pending sibling <Loading> boundary keeps its server elements when another resumes first (+146 B minified), and a root waiting on its module preload holds hydration open (GH5, +83 B). Accepted by the maintainer 2026-12-04. Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // An Errored heals when the last reader that caught its error is disposed (#4373, #4384, 2026-10-28, re-recorded over next @ cbc0eebd): recorded minified 123,191 -> 123,249 B (+58 B minified over next's record), measured locally (linux) at 41,899 B brotli. Recorded minified = measured; CI re-bases.
    // Boundary readers keyed by the source they wait on (#4373), with enterLane's tail folded into one else-chain as an offset (-29 B on lane pages) (#4384, 2026-10-28, re-recorded over next @ 1b32ff2e): recorded minified 123,203 -> 123,224 B (+21 B minified over next's record), measured locally (linux) at 41,966 B brotli. Recorded minified = measured; CI re-bases.
    // latest() read inline and through a memo show the same screen (#4284 through a memo; a plain write beside an async memo), 2026-10-29, over next @ 7ebd4a32: recorded minified 123,224 -> 123,733 B (+403 B minified over next), measured locally (linux) at 42,119 B brotli (+169 B over next). A render effect a verdict memo's change re-runs reads as its verdict reader for that pass (`laneDirty`), a pass that read a staging before the frame had a transaction re-derives once as a verdict reader only if the frame parks, `latest()` of a first load in flight in a verdict lane is loading (also through an identity memo, a derived store and `isPending`), a lane's dissolution leaves such a load and the nodes pending on it uninitialized instead of committing `undefined`, a verdict lane born at a seam is judged at it, a pass born in a staged reader stays the frame's on a verdict-memo read (C4, #4010), a plain write beside `latest()` computes once (the seam re-derives a pre-transaction staged reader only if the frame parks), a verdict reader's plain read of a staging in a transaction only a `latest()` opened is the frame's read, so a memo of `latest()` computes once too (D-22; not a pass with no value yet, D-6), and an error stays the display while the memo it came through re-asks, a Loading fallback behind it included (D-39, async-gen 91501 #1831). recompute's CONFIG_VERDICT clear now sits behind the lane engine: -21 B minified on every floor. Correctness; the maintainer: "only flag me if brotli goes more than 20kb" (2026-10-29). Cap unchanged; recorded minified = measured.
    // 2026-12-05 (#5340 for #5335: a live request is sent with cache: "no-store", so Firefox no longer holds a second tab's live connection behind the first's open response; +17 B minified on the live pages only (the live loop's wire options; plain reads unchanged); CI size check job 145669773133 on 123afcf, over main @ e3bee61; the rest of the minified over the old record is the growth merged since #5320): 45.99 KB -> 46.03 KB, recorded minified 134,183 -> 134,219 B, measured at 46,012 B brotli. Bug fix, under the 20 B brotli threshold for this PR. Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // Hydration event replay past a removed root (#5373 from #5358, 2026-12-10, over main @ 195d110 after the 2026-12-10 batch, CI Size run 48622049193): cap 46.03 -> 46.07 KB, recorded minified 134,219 -> 134,212 B, measured 46,055 B brotli. The replay loop drops an unclaimed queued event whose element was detached (+34 B minified over base, +23 B brotli); main's batch had already lowered minified, so the record falls. Accepted by the maintainer (2026-12-10).
    // Re-record after the 2026-12-10 merge batch (2026-12-12, main @ 9c6d07c, CI Size run 48944319545; the maintainer agreed to one re-record): #5370 grew minified +57 B under the cap #5373 set. Cap unchanged at 46.07 KB, recorded minified 134,212 -> 134,269 B, measured 46,058 B brotli.
    // Re-record after optimism batch 1 (2026-12-15: #5352, #5213, #5421, #5193, #5364, and #5422 carrying #5272 and #5333; CI size head job 152482524015 on 6e32771, over main @ 19c38aa; the maintainer agreed to the re-record 2026-12-15): cap 46.07 -> 46.19 KB, recorded minified 134,269 -> 134,600 B, measured 46,180 B brotli.
    // 2026-12-18 (#5451 for #5192: a lane pass over a held map mounts its own row in place of one a held pass mounted, whose bindings had not run; +308 B minified on pages with both For and lanes, 0 B elsewhere; CI size check job 154767173964 on d374999, over main @ 5c3dca8; accepted by the maintainer 2026-12-18, decision card "Accept and raise caps"): cap 46.19 -> 46.32 KB, recorded minified 134,600 -> 134,994 B, measured 46,307 B brotli (+80 B minified of it from the follow-up that never drops a row that has shown, CI check job 155005513223 on 1b425ad). Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // 2026-12-18 (#5461 for #5459: dispose() parks an owner its parent's running pass removes, until that pass commits; offset in the floor by creatorPass() and dropping GlobalQueue._dispose, so hello world stays under 10,000 B; CI size check job 155041181250 on 6d0d9ee, over main @ 3750297; the maintainer chose always-in-dispose with offsets, 2026-12-18): 46.32 KB -> 46.39 KB, recorded minified 134,994 -> 135,151 B, measured 46,375 B brotli. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // 2026-12-19 (#5162: a first load under an open action waits for the commit while a render effect outside its boundary still shows the frame before the write (F-1, F-4); boundaries.ts shownOutside, carries #5227; Loading bundles only; growth accepted by the maintainer 2026-12-19, PR #5477): cap 46.39 -> 46.44 KB, recorded minified 135,151 -> 135,494 B, measured 46,421 B brotli.
    // 2026-12-19 (#5255: a guess's new question re-runs the readers that probed it inside isPending (S-44, F-9, D-23); verdict.ts link stamp + async.ts guess branch, verdict bundles only, +34 B minified; growth accepted by the maintainer 2026-12-19, PR #5478): cap 46.44 -> 46.46 KB, recorded minified 135,494 -> 135,528 B, measured 46,442 B brotli.
    // 2026-12-19 (#5292: the lane hooks install with the first lane or isPending/latest read, not at import; lanes.ts armLanes, verdict bundles only; growth accepted by the maintainer 2026-12-19, PR #5479): cap 46.46 -> 46.54 KB, recorded minified 135,528 -> 135,570 B, measured 46,529 B brotli.
    // 2026-12-20 (#5484, #5485: a lane pass no longer keeps waiting on a frame it stopped asking for (S-57), and a mount another hold's pass creates stays with that hold when it reads a guess (F-7, F-1); lanes.ts laneStage + enterLane, lane bundles only, +145 B minified; growth accepted by the maintainer 2026-12-20, PR #5486): cap 46.54 -> 46.58 KB, recorded minified 135,570 -> 135,715 B, measured 46,568 B brotli.
    // 2026-12-20 (#5490: a lane pass pending only on a refresh() re-ask no longer makes its lane wait on the frame (S-57, D-34 ¶3); lanes.ts laneWait, lane bundles only, +15 B minified over main @ f61fcd2, CI size job 156203592167, PR #5491): cap 46.58 -> 46.60 KB, recorded minified 135,715 -> 135,744 B, measured 46,587 B brotli.
    // 2026-12-21 (#5505: a reader holding a failed refresh() re-ask's error follows a later guess, as a reader waiting on a re-ask does (D-34); scheduler.ts laneDirty, lane bundles only, +36 B minified over main @ 4f080ec, CI size job 156621442148; growth accepted by the maintainer 2026-12-21, PR #5506): cap 46.60 -> 46.66 KB, recorded minified 135,744 -> 135,782 B, measured 46,649 B brotli (main was already 55 B over this cap within its minified allowance).
    // 2026-12-22 (#5531: a mount another hold built stays with that hold when a guess re-runs it, and a waiting render effect run holds the memos it built, so lowered `<Show>` agrees (F-7); lanes.ts heldCreator + guesses.ts seam hook, lane bundles only, +42 B minified over main @ ec97192, CI size job 157378641525; growth accepted by the maintainer 2026-12-22, PR #5533): cap 46.66 -> 46.68 KB, recorded minified 135,782 -> 135,875 B, measured 46,665 B brotli.
    // 2026-12-22 (#5092: a branch a read-ahead latest() opens waits with the hold when it mounted pending content, and only latest()'s own readers show ahead (D-25, S-46); lanes.ts laneStage + verdict.ts keepReaders, isPending/latest bundles only, +233 B minified over main @ 017ac72, CI size job 157908716700; growth accepted by the maintainer 2026-12-22, PR #5552): cap 46.68 -> 46.77 KB, recorded minified 135,875 -> 136,178 B, measured 46,758 B brotli (main was already 70 B over the recorded minified).
    // 2026-12-24 (#5588, #5578, #5577 and three audit leftovers, one record for the batch: a read-ahead reader does not keep a fallback (D-25), a guess shows beside another hold's request (F-6), a mount keeps its hold under a guess (F-7); boundaries.ts +22 B, lanes.ts/guesses.ts/scheduler.ts lane bundles only; measured locally on the four merged together over main @ 16fa309, minified corrected by CI's constant +37 B on this scenario; growth accepted by the maintainer 2026-12-24, PRs #5591, #5593, #5596, #5597): cap 46.77 -> 46.89 KB, recorded minified 136,178 -> 136,476 B, measured 46,866 B brotli.
    // 2026-12-24 (#5628 for #5622: content that waits only on another hold's request no longer blocks a guess (F-6, F-11); lanes.ts/scheduler.ts/async.ts lane bundles only; measured locally with #5625 and #5627 merged, over main @ 127f6d8, minified corrected by CI's constant +37 B on this scenario; growth accepted by the maintainer 2026-12-24): cap 46.89 -> 46.93 KB, recorded minified 136,476 -> 136,654 B, measured 46,913 B brotli.
    // 2026-12-25 (batch for #5633-#5639, #5651, #5652: optimistic updates beside held changes, refreshes and errors (#5641-#5647, #5654) and a held error kept past `equals` (#5655, the only one outside the optimistic code, +16 B minified); all nine merged over main @ 9f98d758a, +63 B brotli, +104 B minified; the rest is drift of earlier merges; growth accepted by the maintainer 2026-12-25): cap 46.93 -> 47.00 KB, recorded minified 136,654 -> 136,773 B, measured 46,981 B brotli.
    // 2026-12-25 (batch for #5547, #5118, #5608, #5610, #5614 and two linked guesses in one action (#5657-#5660, #5615, #5611): most of it is the re-ask check that refresh() loads (#5659) and the hydration snapshot read (#5615); measured locally on all six merged together over main @ f3aaac803, minified corrected by the CI constant of +37 B, brotli from the largest partial merge (CI size report on #5671), +19 B brotli, +110 B minified; growth accepted by the maintainer 2026-12-25): cap 47.00 -> 47.00 KB, recorded minified 136,773 -> 136,883 B, measured 46,960 B brotli.
    // 2026-12-26 (#5685: readers of isPending() settle beside an async memo over latest() and in a loading mount (D-25, F-7); verdict.ts observeFlight/leave + lanes.ts seam, isPending/latest bundles only, +22 B brotli, +37 B minified over main @ 46286ec03, CI size job 160564724465; growth accepted by the maintainer 2026-12-26, PR #5686): cap 47.00 -> 47.07 KB, recorded minified 136,883 -> 136,904 B, measured 47,054 B brotli.
    // 2026-12-28 (batch for #5721-#5724: optimistic updates beside held changes, errors and refreshes; summed from the CI size reports of #5728-#5731 over main @ da97ee490, +26 B minified; the brotli moves by up to 60 B with the chunk layout alone): cap 47.07 -> 47.18 KB, recorded minified 136,904 -> 136,934 B, measured 47,163 B brotli on #5729.
    // 2026-12-28 (fixes for 30 regressions since 2.0.6 beside guesses, latest(), isPending() and refresh() (#5743-#5757, #5760, #5761, #5765-#5772, #5776, #5785, #5786, #5791, #5792); measured locally over main @ 6276fca9f): cap 47.18 -> 47.32 KB, recorded minified 136,934 -> 137,258 B, measured 47,299 B brotli.
    // 2026-12-28 (#5796: a switch made in an action no longer waits behind an isPending gate (F-1, D-25); scheduler.ts unheld/reruns, isPending/latest bundles only, +73 B brotli, +116 B minified over main @ aa9ad1e4b, CI size job of 887a612a8; growth accepted by the maintainer 2026-12-28, PR #5797): cap 47.32 -> 47.37 KB, recorded minified 137,258 -> 137,390 B, measured 47,353 B brotli.
    limit: "47.37 KB",
    capMinified: 137390,
    alias: pageAlias
  },
  {
    name: "page: base + router (base page + @solidjs/router: createRouter, two routes, preload, useNavigate)",
    // The base page as an application ships it: with a router. The two page
    // floors above carry no router, so the "base case" they gate is a page
    // nobody deploys; this scenario is the same composition plus
    // `@solidjs/router` 2.0 (`2.0.0-next.35` at landing, `2.0.0-next.37`
    // since 2026-10-08, pinned exactly in this directory's package.json —
    // the Solid 2 line; a router upgrade is a re-base recorded like a
    // Rolldown upgrade, below) with `createRouter`, two
    // routes (one `preload`, one lazy), the instance as the hydrated root
    // and `useNavigate` in a route component. Not a floor: an inline cap,
    // and the router's growth is the router's — this scenario attributes it
    // (the `other` package in the report is the router).
    // Landing (2026-10-06, next @ 49a8dca84): measured locally at 57,001 B
    // (184,378 B minified) against the base page's 44,864 (145,599) — the
    // router's contribution +12,137 B br / +38,779 B minified: the router's
    // own 28,008 minified (`createRouterContext`, `setupNativeEvents` incl.
    // the form-action path, `query`'s preload cache, `setupLinkClaims`,
    // scroll restoration, `browserHistory`) plus what it retains of ours —
    // signals +8,583 (`action` and the optimistic lanes: `verdictValue`,
    // `dissolveLane`, `laneRead`, `isPending`/`latest`, `createEffect`,
    // `onSettled`), sf +1,188 (`subscribeFlightData`, `decodeResponsePayload`,
    // the redirect header, `parseServerFunctionAddress`), web +1,137
    // (`takeHydrationValue`, `registerElementClaim`), solid +364
    // (`createContext`, `children`). The router standalone, with solid-js /
    // @solidjs/web external, is 32,430 / 11,216 B.
    // Re-based onto `next` @ 7233451ee (#3838, 2026-10-07), after the frames
    // tiers (#3860): measured at 45,940 B (144,082 B minified) against the
    // base page's 33,908 (105,252) — the router's contribution +12,032 B br
    // / +38,830 B minified, the same as at landing; the page under it is
    // what #3860 cut. The fixture now mounts through `dynamicComponent`, the
    // documented server-component mount the base page uses (#3870); with
    // `dynamic` it measures 48,272 / 151,551 (+2,332 / +7,469: `dynamic`'s
    // tag arm keeps the element runtime). The router does not retain that
    // runtime itself — its `serverRouteComponent` helper mounts with
    // `dynamic`, but this page does not use it. Cap at measured + 10 B
    // rounded up to 0.01 KB; recorded minified 144,082 B (CI-confirmed).
    path: "sc-router-app.js",
    // Size-Exception (a new async memo created over a hold lands its first
    // answer into it, #3800, 2026-10-07): 45.95 KB -> 46.02 KB, measured at
    // 46,010 B by CI (Size run 37684843282) against `next` @ dafad1db3's 45,940
    // (+70 B; 60 B over the cap; +141 B minified, 144,082 -> 144,223; recorded
    // 144,082 -> 144,223) — the signals core: a pending first pass records the
    // transaction it was born into (`_bornIn`), and its first landing stages
    // into it while it is live (`liveTx`, `holdNode`). Cap set at measured + 10
    // B rounded up to 0.01 KB. Accepted by the maintainer 2026-10-07 on the
    // condition hello world stays under 10 KB.
    // Router 2.0.0-next.35 -> 2.0.0-next.37 and the `solid` condition
    // (2026-10-08, next @ 8d23a5a13): 46.02 KB -> 41.26 KB. Two changes,
    // measured apart (local bytes; minified exact, brotli ±tens vs CI):
    // 1. next.37 (solid-router#660, pay-for-use `isRouting`): on the flat
    //    build 45,996 / 144,238 -> 43,931 / 137,617 (−2,065 B br / −6,621
    //    B minified). The router's navigation core no longer reads
    //    `isPending` / `latest` — intent, the redirect hop count, the
    //    leave-guard destination and scroll restoration use its own
    //    location writes and `onSettled` — so signals' verdict machinery
    //    left this page entirely: `core/lanes.js` −5,150 and
    //    `core/verdict.js` −2,585 (signals 41,698 -> 34,081). The router's
    //    own bytes grew +487 (27,395 -> 27,882): scroll restoration now
    //    hands a server-rendered document load back to the browser's
    //    native restore and settles traversals through `onSettled`
    //    (`routers/scrollRestoration.js` 868 -> 1,238 under `solid`), and
    //    the settle-based coordination replaces the verdict reads
    //    (`routing.js` itself shrank, 6,915 -> 6,531); `pending.js` — the
    //    opt-in readers — is exported and shaken. `data-pending` on plain
    //    anchors is opt-in now
    //    (`createRouter({ routes, links: pendingLinks })`); this fixture
    //    never opted in — next.35 applied it by default — so it measures
    //    the default. With the opt-in (measured, not a scenario): +8,635 /
    //    +4,301 under `solid` — `pending.js` 532 and lanes + verdict back
    //    (≈7.5 K minified), plus Rolldown hoisting the shared runtime into a
    //    statically-imported chunk again (two brotli streams). That is the
    //    shape the live + router scenario already carries, so no third
    //    router scenario.
    // 2. The `solid` export condition (solidConditions above; this is what
    //    a Vite app ships): 43,931 / 137,617 -> 41,244 / 129,175 (−2,687 /
    //    −8,442). The flat `default` build inlines the server-form fallback;
    //    under `solid` it is the lazy `serverForms.js` chunk (8,972 B
    //    minified / 3,583 B br: `data/serverForms`, `data/action`,
    //    `data/query`, signals' `core/action.js`, the flight consumer).
    //    The router is 20,237 B minified eager here (`routing.js` 6,531,
    //    `utils.js` 2,785, `routers/factory.jsx` 2,622, `data/events.js`
    //    2,068, `routers/components.jsx` 1,338, `claims.js` 1,263,
    //    `routers/scrollRestoration.js` 1,238, `routers/history.js` 1,051,
    //    `paths.js` 460, `serverRouteShared.js` 435), 28,327 on the flat
    //    build. On next.35 the condition alone was worth −623 / −7,195
    //    (45,373 / 137,043; there the entry split into two eager chunks).
    //    The ledger before this line is flat-build bytes; deltas must not
    //    be read across it.
    // Against the base page's 33,910 / 105,413 the router's marginal is
    // now +7,334 B br / +23,762 B minified (was +12,086 / +38,825). One
    // eager chunk. Cap at measured + 10 B rounded up to 0.01 KB; recorded
    // minified 129,175 B. CI-confirmed to the byte (Size run 37751396603:
    // 41,244 / 129,175).
    // Size-Exception (frames: announcement-gated slot/region scans, one
    // TreeWalker pass for `collectSlots`, #3913, 2026-10-08): 46.02 -> 46.13 KB,
    // measured at 46,120 B by CI (Size run 37756065705) against `next` @
    // 8d23a5a13's 45,996 (+124 B; 100 B over the cap; +334 B minified,
    // 144,238 -> 144,572; recorded 144,223 -> 144,572) — the frames client's
    // bytes from the frames eager note (the `sc:tiers`-gated marker scan, the
    // `TreeWalker` walk). Cap set at measured + 10 B rounded up to 0.01 KB.
    // Accepted by the maintainer (2026-10-08, "perf is important enough —
    // it's the point here").
    // Re-derived on #3909's base (router next.37 + the `solid` condition,
    // `next` @ 893834ca5, 2026-10-08): 41.26 -> 41.40 KB, measured at 41,386 B
    // by CI (Size run 37805628234) against #3909's 41,244 (+142 B; +334 B
    // minified, 129,175 -> 129,509; recorded 129,175 -> 129,509) — the same
    // frames bytes as above. Cap set at measured + 10 B rounded up to 0.01 KB.
    // Size-Exception (hydration: gather hydratable nodes once per adoption,
    // #3916, 2026-10-08, stacked on #3913): measured on the pre-#3909 router
    // at 46,282 B / 144,932 minified (Size run 37765150570; +162 B brotli /
    // +360 B minified over #3913's 46,120 / 144,572) — the adoption-time
    // claim index from the frames eager note. Accepted by the maintainer
    // (2026-10-08, "perf is important enough — it's the point here").
    // Re-derived onto #3913's post-#3909 cap (41,386 / 129,509) by that same
    // delta: 41,548 B / 129,869 minified. Cap at that sum + 10 B rounded up
    // to 0.01 KB.
    // #3923 (2026-10-08): measured at 41,536 B brotli / 129,943 B minified by CI
    // (Size run 37873448792). Cap set to that brotli size, rounded up to 0.01 KB.
    // #3923 stacked on #3884 (2026-10-08): measured at 41,562 B brotli / 130,010 B minified
    // by CI (Size run 37878630604). Cap set to that brotli size, rounded up to 0.01 KB.
    // #3928 (2026-10-09): a select value is reapplied when its options arrive,
    // including multiple. Merged with next @ 617d19511: 41,794 B brotli
    // (130,591 B minified). Cap set to that brotli, not above it.
    // Morph drops a stale text node (2026-10-15): +71 B minified. When a
    // text hole empties (`<!--$--><!--/-->` has no text node), the reconcile
    // removed nothing and relocated the next element in front of the stale
    // text, so every cell that emptied re-inserted its following subtree.
    // server-dbmon, 400 rows, 10% changing, 4x CPU: 28 popover subtrees
    // re-inserted per tick -> 0; main-thread busy 771-910 -> 571-705 ms/s.
    // Recorded minified 130,591 -> 130,653 (the brotli cap is unchanged).
    // Ratchet up (2026-10-15, merged with next @ b8617ecd): 130,653 -> 130,667
    // recorded minified (the brotli cap is unchanged), re-recorded at what the tree measures after
    // createDeferred (#4067) landed in the signals core. Accepted by the
    // maintainer (2026-10-15, "Ratchet up").
    // Morph skips an identical subtree (2026-10-15): +28 B minified. A
    // whole-range morph walked every unchanged element in JS; one native
    // `isEqualNode` compare now skips it. server-dbmon, row ops off, 4x CPU:
    // busy 340-429 -> 214-339 ms/s at 100 rows / 10%; 400 rows no longer
    // saturates. Recorded
    // minified 130,667 -> 130,695; brotli cap unchanged. Accepted by the maintainer (2026-10-15).
    // Size-Exception (a held error waits for its frame, D-41, #4085, 2026-10-15):
    // 41.79 -> 42.22 KB, measured locally at 42206 B against `next` @
    // 4a1ed17's 42100 (+106 B; +434 B minified, 130695 ->
    // 131129) — the signals core: an error a held node finds is staged like a
    // value and published at its frame's commit, a shown error stays the
    // display through its retry, `latest` throws a staged error. Cap set at
    // measured + 10 B rounded up to 0.01 KB. Accepted by the maintainer
    // 2026-10-15 (golf first, then raise by what is left).
    // Ratchet (2026-10-15): 42.22 KB -> 41.96 KB, recorded minified 131,129 ->
    // 130,066 B; measured locally (linux) at 41,944 B (130,066 B minified).
    // Lower only: cap at measured + 10 B rounded up to 0.01 KB; recorded
    // minified never raised.
    // mapArray window-staged commit (perf, #4114, 2026-10-16, from CI run 38867513870 — a local bundle of this scenario resolves the router differently and measures ~7 KB smaller, so CI's bytes set this cap): 41.96 -> 42.25 KB, measured at 42,233 B brotli / 130,720 B minified (+295 B brotli over base, +273 B over the cap, +654 B minified over the recorded size): the same window-staged commit as the other list scenarios.
    // Size-Exception (deferred hydration of slot occurrences, #4120, 2026-10-17, merged over next @ f3973eae):
    // 42.25 -> 43.09 KB, measured at 43,074 B brotli / 133,686 B minified. The adoption pass
    // mounts no slot occurrence; an event, a write or idle slices after load mount them.
    // Cap at measured + 10 B rounded up to 0.01 KB. Accepted by the maintainer (2026-10-16).
    // Size-Exception (slots in live holes, #4127, 2026-10-17, merged over next @ 7ea9e8f1):
    // 43.09 -> 43.26 KB, measured at 43,247 B brotli / 134,047 B minified. A re-run live
    // hole keeps its slot occurrences mounted, mounts new ones and disposes dropped ones.
    // Cap at measured + 10 B rounded up to 0.01 KB. Accepted by the maintainer (2026-10-17).
    // Ratchet (2026-10-17, binding slots removed, #4124, merged over next @
    // 01270641): 43.26 KB -> 40.90 KB, recorded minified 134,047 -> 126,460 B;
    // measured locally (linux) at 40,884 B (126,460 B minified). Lower only:
    // cap at measured + 10 B rounded up to 0.01 KB; recorded minified never
    // raised.
    // record-only writes mount from the last slot walk (#4139, 2026-10-18): 40.90 -> 40.95 KB, measured locally at 40,937 B brotli / 126,936 B minified (+476 B minified over the recorded size): a write carrying only slot records mounts the occurrences it names from the frame's cached walk instead of walking the frame again (eager hydration of a 400-slot page walked it 401 times). Accepted by the maintainer (2026-10-18). Cap at measured + 10 B rounded up to 0.01 KB.
    // Flush content passes walk only non-slot keys (#4139, 2026-10-18): 40.95 KB -> 41.04 KB, measured locally at 41,022 B brotli / 127,132 B minified (+196 B minified over the recorded size): a document's slot record writes no longer each enumerate the whole record store; shop page JS at 4x, eager 564 -> 361 ms, deferred 516 -> 375. Accepted by the maintainer (2026-10-18). Cap at measured + 10 B rounded up to 0.01 KB.
    // Size-Exception (dependency edges for deferred hydration, 2026-10-17, over
    // next @ fb498491): 40.90 -> 41.66 KB, measured locally (linux) at 41,647 B
    // brotli / 128,940 B minified against next's 40,817 / 126,463 (+830 B;
    // +2477 B minified). Deferred hydration mounts only the slot occurrences
    // the server recorded as readers of the written signal or store (an index
    // built from the per-frame `sc:deps` records), falling back to mounting
    // everything on an unnamed, wide or unrecorded write; a dev-only check
    // warns when a mount reads a signal its record lacks. The plain-signal
    // namer (`<owner id>~<n>`, restarted on each owner pass) ships with the
    // frames client, which installs it into a null-checked slot in
    // createSignal; a plain store goes by its root's name on the same count
    // (createStore calls the same slot, and the write hook resolves a store
    // proxy or property node to it); signals and app scenarios keep their
    // minified size, except the compiled hydrating app (+3 B: a store setter
    // hands its proxy to the write hook). Cap at measured + 10 B rounded up to
    // 0.01 KB; recorded minified = measured.
    // Re-measured after merging next @ ed51af36 (#4139 landed first): 41.66 KB -> 41.81 KB, measured locally (linux) at 41,799 B brotli / 129,611 B minified; the edges growth over that next is unchanged in kind. Accepted by the maintainer (2026-10-19). Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Live holes into the lazy `wire` tier (2026-10-19, over next @ a9f7e2d7): 41.81 KB -> 41.58 KB, measured locally (linux) at 41,564 B brotli / 128,499 B minified. The hole and attr-hole appliers move out of the eager frames client into `wire`, which loads only when a response or document has a live hole. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Morph into the lazy `wire` tier (2026-10-19, over the live-holes cut): 41.58 KB -> 40.81 KB, measured locally (linux) at 40,798 B brotli / 125,717 B minified. The range morph (`reconcileChildren`, grafts, keyed range moves) leaves the eager frames client; it runs only when content lands over content, and a frame call on a page that shows frames starts the tier load with its request. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Records on the wire (2026-10-19, over next @ 2aa9e86a): 40.81 KB -> 40.56 KB, measured locally (linux) at 40,543 B brotli / 125,001 B minified. The frames stream carries versioned record batches (`{ id, version, r }`) the host writes as they arrive; the client's chunk-to-record translation (`chunkToRecords`) moves to the server's encoder. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Re-measured on #4137's CI (2026-10-19, over next @ 32652bba): 40.56 -> 40.58 KB, 40,566 B brotli / 125,035 B minified. 0 B minified from #4137 itself (this scenario has no lane engine); next's own bytes since the records-on-the-wire cut had drifted 34 B past the recorded minified. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Re-recorded on next @ fb6006eb (2026-10-19, accepted by the maintainer): recorded minified 125,035 -> 125,074 B, measured locally (linux) at 40,538 B brotli. #4156 grew this scenario without re-recording it, so next sat past the 20 B minified allowance and brotli noise failed unrelated PRs. Cap unchanged.
    // Lazy memo read through a rebuilt child memo (#4142, 2026-10-19, over next @ a9b9f9e4, accepted by the maintainer): 40.58 -> 40.71 KB, recorded minified 125,074 -> 125,181 B, measured locally (linux) at 40,699 B brotli / 125,181 B minified (+107 B minified over the recorded size): a disposal during a pending pass defers releasing lazy memos until the pass ends, so a memo the rebuilt child reads again is not released and re-run. Correctness; CI re-bases.
    // Every comparator call guarded, default comparators on a fast path (#4111, 2026-10-20, over next @ 6371b910): cap 40.71 KB unchanged, recorded minified 125,181 -> 125,207 B (+26 B), measured in CI at 40,645 B brotli. `isSame` is the one guarded comparator call (a NotReady read is a change, any other throw goes to the node's boundary, A3), with `isEqual` on a fast path so the propagation benches keep next's speed. Size-Exception accepted by the maintainer (2026-10-19). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // Writable memo write clears its error without a torn read (#4110, 2026-10-20, over next @ 7014aca4, accepted by the maintainer): 40.71 -> 40.72 KB, recorded minified 125,207 -> 125,267 B, measured locally (linux) at 40,706 B brotli / 125,267 B minified (+60 B minified over the recorded size), which includes #4163's +9 B merged without re-recording: a write to an errored writable memo recovers it at commit and keeps the error shown until then, and clears an error a pass staged under the same hold. Correctness; matches CI's numbers.
    // Verdict-mount lane provenance for nested first passes (#4166, 2026-10-20, over next @ 5a4b2e85): cap 40.72 KB unchanged, recorded minified 125,267 -> 125,252 B (-15 B), measured in CI at 40,652 B brotli. A module-local laneRoot carries the mount's lane through nested first passes, gated on the lane engine, so bundles without it shrink. Size-Exception accepted by the maintainer (2026-10-20). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // Throwing cleanups no longer abort teardown (#4213, 2026-10-21, over next @ a2a5b6f8): 40.72 KB -> 40.78 KB, recorded minified 125,252 -> 125,364 B (+112 B), measured in CI at 40,765 B brotli. Every onCleanup and effect cleanup runs when one throws; the first error is rethrown by a root's dispose() or at the end of the flush. Size-Exception accepted by the maintainer (2026-10-21). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // Off-screen fallback disposed in the pass that picks content (#4282 / #4268, 2026-10-26, over next @ fbd375d1): 40.78 KB -> 40.81 KB, recorded minified 125,364 -> 125,387 B (+23 B; +24 B over next), measured in CI at 40,795 B brotli. A re-armed Loading disposes a fallback its committed output does not show in that pass, so the fallback's pending render effects stop holding the frame. Size-Exception accepted by the maintainer (2026-10-26). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // A derived store's first landing is loading, not pending (async-gen campaign 1, E3 store twin, 2026-10-28, over next @ 6b792a95, after the landing wake): cap 40.81 KB unchanged (brotli already over it on next at 40,998 B; judged on recorded minified), recorded minified 125,387 B unchanged, measured locally (linux) at 41,016 B brotli / 125,220 B minified (+17 B over the wake, +17 B over next). A leaf born staged at a never-committed derive's landing answered `isPending` true for one pass; `nodeValue` now links such a leaf and serves its staging with no verdict, as for a memo born staged (F-9, D-30), and the get trap's absent-key path no longer reads the node before `nodeValue` does. Correctness.
    // A frame node re-run outside its hold re-derives the readers of the staging it replaces (#4378, 2026-10-28, over next @ b68942ca): cap unchanged, recorded minified 125,387 B unchanged, measured locally (linux) at 41,063 B brotli / 125,202 B minified (+16 B minified over next). A held boundary output, and the boundary trees and outputs above it, re-run outside the hold published the committed fallback back unchanged, so their readers kept the hold's stale run of the content and the landing applied it: an empty hole. The re-derive sits in recompute's mainline-publish arm, the one place every frame node drops a staging. Correctness.
    // Batch re-record (2026-10-29, over next @ 3b7ea81c): 40.81 -> 41.32 KB, recorded minified 125,387 -> 125,574 B (+187 B), measured in CI at 41,303 B brotli. Growth is the 2026-10-29 bug-fix batch (#4401, #4397, #4383, #4393, #4406); the maintainer asked for one re-record on next after it (2026-10-29). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // Ratchet (2026-10-29, next @ 5d57e12, after the 2026-10-29 afternoon batch
    // (#4418, #4414)): 41.32 KB -> 41.16 KB, recorded minified 125,574 ->
    // 125,416 B; CI-measured at 41,147 B (125,416 B minified). Lower only: cap
    // at measured + 10 B rounded up to 0.01 KB; recorded minified never raised.
    // Batch re-record (2026-10-30, next @ 32163a9, size job 123956613767): 41.16 KB -> 41.23 KB, recorded minified 125,416 -> 125,435 B, measured in CI at 41,215 B brotli. Growth is the 2026-10-30 merges (#4424, #4436, #4416, #4442); #4416's truncation sweep is the +19 B minified on the hydrating scenarios. Cap at measured + 10 B rounded up to 0.01 KB where over; recorded minified = measured.
    // Batch re-record (2026-10-30, over next @ 563b6b0): cap unchanged, recorded minified 125,435 -> 125,468 B (+33 B), measured locally (linux) at 41,178 B brotli. Growth is the 2026-10-30 merges (#4454, #4457, #4461). Recorded minified = measured.
    // A propagated error reaches a derived store's readers once (#4463, 2026-10-30, over next @ 131ceb8c): 41.23 KB -> 41.25 KB, recorded minified 125,468 -> 125,470 B (+2 B), measured locally (linux) at 41,231 B brotli. familyStatus hands the error to errorFamily so a reader its derive's pass already handed it is skipped; the brotli move is layout from +2 B minified. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Batch re-record (2026-10-30, over next @ 643a7a7: #4473, #4475, #4478, #4459): cap unchanged at 41.25 KB, recorded minified 125,470 -> 125,503 B (+33 B), measured at 41,132 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-10-30, over next @ b5077ea: #4499, #4500, #4493, #4488, #4498): cap unchanged at 41.25 KB, recorded minified 125,503 -> 125,539 B (+36 B), measured at 41,106 B brotli. Re-recorded once after the batch, per the batch process.
    // #4508 (#4444, bound dispose on the public createOwner, which @solidjs/router calls; accepted by the maintainer 2026-10-30, router follow-up to win it back), recorded ahead of its merge from its CI head a4ab913: cap unchanged at 41.25 KB, recorded minified 125,539 -> 125,596 B (+57 B), measured at 41,149 B brotli.
    // Batch re-record (2026-11-01, over next @ 689347f, size job 124769765997 on #4563's head, whose non-test code is next's; batch #4546, #4563, test-only #4571): 41.25 KB -> 41.33 KB, recorded minified 125,596 -> 125,386 B (-210 B), measured at 41,315 B brotli. Minified shrank; the brotli over the old cap is mangle layout. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-01, over next @ 39f951b: #4549, #4551, #4550, #4578; #4549's observe/attribution growth approved by the maintainer by merge, #4578 accepted at review): cap unchanged at 41.33 KB, recorded minified 125,386 -> 125,404 B (+18 B), measured at 41,273 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-01, over next @ 25fb7be, size job 125017213350: #4594): cap unchanged at 41.33 KB, recorded minified 125,404 -> 125,412 B (+8 B), measured at 41,233 B brotli. #4594 (accepted by the maintainer). Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-02, over next @ a56b10b, size job 125156290178: #4596, #4601, #4602, #4603, #4608): cap unchanged at 41.33 KB, recorded minified 125,412 -> 125,625 B (+213 B), measured at 41,318 B brotli. #4602 (accepted by the maintainer, +151 B minified on the router rows). Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-02, over next @ 97e1826, size job 125171473550: #4611): 41.33 KB -> 41.36 KB, recorded minified 125,625 -> 125,770 B (+145 B), measured at 41,349 B brotli. #4611's growth was accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-02, over next @ 7ea8706, size job 125205107698: #4614, #4615): 41.36 KB -> 41.43 KB, recorded minified 125,770 -> 125,844 B (+74 B), measured at 41,415 B brotli. The growth of #4614 and #4615 was accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-02, over next @ f8080f3, size job 125582643125: #4620, #4621, #4604, #4630): cap unchanged at 41.43 KB, recorded minified 125,844 -> 125,880 B (+36 B), measured at 41,413 B brotli. #4620 and #4621 were accepted by the maintainer; #4604 and #4630 are size-neutral on the gated rows. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-03, over next @ 885b99b, size job 125684994005: #4633, #4634, #4637): 41.43 KB -> 41.53 KB, recorded minified 125,880 -> 126,040 B (+160 B), measured at 41,520 B brotli. #4633, #4634 and #4637 were accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-03, over next @ 6e569c7, size job 125766182293: #4639, #4641): cap unchanged at 41.53 KB, recorded minified 126,040 -> 126,108 B (+68 B), measured at 41,439 B brotli. #4639 and #4641 were accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-03, over next @ ccfc7ea, size job 125848841075: #4653, #4655, #4657, #4659): 41.53 KB -> 41.57 KB, recorded minified 126,108 -> 126,300 B (+192 B), measured at 41,557 B brotli. The growth of #4653, #4655 and #4659 was accepted by the maintainer; #4657 and #4654 are size-neutral on the gated rows. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-03, over next @ 061b013, size job 126059550469: #4656, #4658, #4663): 41.57 KB -> 41.59 KB, recorded minified 126,300 -> 126,284 B (-16 B), measured at 41,578 B brotli. The growth of #4656, #4658 and #4663 was accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-03, over next @ ab5b5cb, measured locally: #4667, #4669): 41.59 KB -> 41.60 KB, recorded minified 126,284 -> 126,293 B (+9 B), measured at 41,590 B brotli. The growth of #4667 and #4669 was accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // 2026-11-16 (#4908, Milo's lean.test.ts repros: sync glitches S0-S4, netted ticks, held user effects, T1/E1/K1; over next @ 221b5f9, measured locally with the native compiler, which matched CI's size check to the byte on this branch): 41.60 KB -> 41.66 KB, recorded minified unchanged at 126,293 B (measured 126,181 B), measured at 41,645 B brotli. Growth accepted by the maintainer (2026-11-16). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // 2026-11-16 (#4908 perf follow-up: the T1 commit drop moved to a cold helper so the commit loop keeps commitPendingNode inlined, CodSpeed update1to1; measured locally, matching CI): 41.66 KB -> 41.75 KB, recorded minified unchanged at 126,293 B, measured at 41,733 B brotli. Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // 2026-11-18 (#5011, #5017 from #5013: a delegated container's capture listener clears the event-owner mark so a re-dispatched Event runs its handlers again; +89 B minified on every bundle with delegation; CI Size run 44281451857, over main @ e57fc3f): cap 41.75 KB unchanged, recorded minified 126,293 -> 126,354 B, measured at 41,734 B brotli. Growth accepted by the maintainer (2026-11-18: "We shouldn't block a good pr on size").
    // 2026-11-27 (re-record on main @ f7b6b9c, CI size job 140452073488 on #5241 (94568d1), whose tree is main @ f7b6b9c plus a test-only change; growth from #5221, #5225, #5228, #5235 and #5236 (all merged 2026-11-27)): 41.75 KB -> 41.78 KB, recorded minified 126,354 -> 126,488 B, measured at 41,762 B brotli. Accepted by the maintainer (merges approved 2026-11-27). Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Nested Errored release (#5269, 2026-12-02, over main @ a88836f, measured locally with the CI gate): 41.78 KB -> 41.80 KB, recorded minified 126,488 -> 126,535 B (+57 B minified over base, the parent walk in `keeps()`), measured at 41,783 B brotli. Accepted by the maintainer (2026-12-02, "Fine raise cap"; three trims measured, none smaller). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // 2026-12-02 (#5177: a GET server function throws a clear error when its codec arguments encode to multipart (a file among them), and its long-argument POST fallback sends the encoding it already made instead of encoding the arguments again; +106 B minified on every server-function page; re-recorded over main @ 9f7d51d, measured locally with the CI gate): 41.80 KB -> 41.84 KB, recorded minified 126,535 -> 126,641 B, measured at 41,821 B brotli. Accepted by the maintainer (2026-12-02, "as is and we can revisit"). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // 2026-12-04 (#5319 for #5284: the frame-address argument digest quotes strings and keys, names a class instance by its own string form, and folds with FNV-1a, so different arguments no longer share an address; +110 B minified on every page with the frames client; CI size head job 144913328286 on 4a37e13, over main @ 6e6963b): cap unchanged at 41.84 KB, recorded minified 126,641 -> 126,698 B, measured at 41,828 B brotli. Accepted by the maintainer (2026-12-04, decision card "Accept and raise the cap"). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // Hydration completion and resume fixes (#5320 from #5310/#5312, 2026-12-04, over main @ 5a729a9 after #5319, CI Size run 47317857105): 41.84 KB -> 41.91 KB, recorded minified 126,698 -> 126,922 B, measured at 41,891 B brotli. A pending sibling <Loading> boundary keeps its server elements when another resumes first (+146 B minified), and a root waiting on its module preload holds hydration open (GH5, +83 B). Accepted by the maintainer 2026-12-04. Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // Re-record after the 2026-12-10 merge batch (2026-12-12, main @ 9c6d07c, CI Size run 48944319545; the maintainer agreed to one re-record): the batch's layout shifts moved brotli up while minified fell. Cap 41.91 -> 41.95 KB, recorded minified 126,922 -> 126,881 B, measured 41,937 B brotli.
    // Re-record after optimism batch 1 (2026-12-15: #5352, #5213, #5421, #5193, #5364, and #5422 carrying #5272 and #5333; CI size head job 152482524015 on 6e32771, over main @ 19c38aa; the maintainer agreed to the re-record 2026-12-15): cap 41.95 -> 42.03 KB, recorded minified 126,881 -> 126,976 B, measured 42,019 B brotli.
    // 2026-12-18 (#5461 for #5459: dispose() parks an owner its parent's running pass removes, until that pass commits; offset in the floor by creatorPass() and dropping GlobalQueue._dispose, so hello world stays under 10,000 B; CI size check job 155041181250 on 6d0d9ee, over main @ 3750297; the maintainer chose always-in-dispose with offsets, 2026-12-18): 42.03 KB -> 42.06 KB, recorded minified 126,976 -> 127,128 B, measured 42,042 B brotli. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // 2026-12-19 (#5162: a first load under an open action waits for the commit while a render effect outside its boundary still shows the frame before the write (F-1, F-4); boundaries.ts shownOutside, carries #5227; Loading bundles only; growth accepted by the maintainer 2026-12-19, PR #5477): cap 42.06 -> 42.22 KB, recorded minified 127,128 -> 127,483 B, measured 42,210 B brotli.
    // 2026-12-25 (batch for #5633-#5639, #5651, #5652: optimistic updates beside held changes, refreshes and errors (#5641-#5647, #5654) and a held error kept past `equals` (#5655, the only one outside the optimistic code, +16 B minified); all nine merged over main @ 9f98d758a, +54 B brotli, +16 B minified; the rest is drift of earlier merges; growth accepted by the maintainer 2026-12-25): cap 42.22 -> 42.28 KB, recorded minified 127,483 -> 127,639 B, measured 42,267 B brotli.
    limit: "42.28 KB",
    capMinified: 127639,
    alias: pageAlias,
    conditions: solidConditions,
    compile: { hydratable: true }
  },
  {
    name: "page: live + router (live page + @solidjs/router: createRouter, two routes, preload, useNavigate)",
    // The live page with the same router (see the base + router note).
    // Landing (2026-10-06, next @ 49a8dca84): measured locally at 58,243 B
    // (188,800 B minified) against the live page's 48,527 (157,562) — the
    // router's contribution +9,716 B br / +31,238 B minified, less than on
    // the base page because the live page already carries `action` and
    // `isPending`/`latest`, which the router retains on every page.
    // Re-based onto `next` @ 7233451ee (#3838, 2026-10-07), after the frames
    // tiers (#3860): measured at 47,197 B (148,526 B minified) against the
    // live page's 37,512 (117,301) — the router's contribution +9,685 B br /
    // +31,225 B minified. Mounted through `dynamicComponent` as the live page
    // is (the base + router note); with `dynamic`: 49,475 / 155,995. Cap at
    // measured + 10 B rounded up to 0.01 KB; recorded minified 148,526 B
    // (CI-confirmed).
    path: "sc-live-router-app.js",
    // Size-Exception (a new async memo created over a hold lands its first
    // answer into it, #3800, 2026-10-07): 47.21 KB -> 47.29 KB, measured at
    // 47,277 B by CI (Size run 37684843282) against `next` @ dafad1db3's 47,197
    // (+80 B; 67 B over the cap; +142 B minified, 148,526 -> 148,668; recorded
    // 148,526 -> 148,668) — the signals core: a pending first pass records the
    // transaction it was born into (`_bornIn`), and its first landing stages
    // into it while it is live (`liveTx`, `holdNode`). Cap set at measured + 10
    // B rounded up to 0.01 KB. Accepted by the maintainer 2026-10-07 on the
    // condition hello world stays under 10 KB.
    // Router 2.0.0-next.35 -> 2.0.0-next.37 and the `solid` condition
    // (2026-10-08, next @ 8d23a5a13; see the base + router note): 47.29 KB
    // -> 46.93 KB. Measured apart (local bytes):
    // 1. next.37 on the flat build: 47,326 / 148,683 -> 47,347 / 148,933
    //    (+21 B br / +250 B minified). Nothing left: this page reads
    //    `isPending` / `latest` on its own signal and ships an `action`, so
    //    signals' lanes (5,171) and verdict (2,596) are the page's, not the
    //    router's — what left the base page is exactly what this page keeps
    //    for itself. The +250 is the router's own (27,512 -> 27,801), the
    //    price of the pay-for-use seam on a page that pays for use.
    // 2. The `solid` condition: 47,347 / 148,933 -> 46,919 / 142,472 (−428
    //    / −6,461). The server-form fallback is the lazy `serverForms.js`
    //    chunk (8,283 / 3,310; smaller than on the base page because
    //    signals' `action` is already eager here). The eager graph is TWO
    //    chunks on this page: Rolldown hoists the runtime the entry shares
    //    with that lazy chunk into `client.js` (85,618 / 27,801), imported
    //    statically by the entry (56,854 / 19,118) — counted, as bundle.mjs
    //    counts it (the compiled live page splits the same way). Two brotli
    //    streams cost 1,393 B over the same bytes as one (45,526), which is
    //    why −6,461 minified is only −428 br. The base + router page does
    //    not split: with lanes/verdict out of its entry, nothing the lazy
    //    chunk needs is shared.
    //    With `links: pendingLinks` (measured, not a scenario): +516 /
    //    +154 — `pending.js` 532 and the claims plugin's wiring; the verdict
    //    machinery is already here.
    // Against the live page's 37,610 / 117,456 the router's marginal is
    // now +9,309 B br / +25,016 B minified (was +9,716 / +31,227). Cap at
    // measured + 10 B rounded up to 0.01 KB; recorded minified 142,472 B.
    // CI-confirmed to the byte, two chunks included (Size run 37751396603:
    // 46,919 / 142,472; `client.js` 85,618 / 27,801).
    // Size-Exception (frames: announcement-gated slot/region scans, one
    // TreeWalker pass for `collectSlots`, #3913, 2026-10-08): 47.29 -> 47.47 KB,
    // measured at 47,460 B by CI (Size run 37756065705) against `next` @
    // 8d23a5a13's 47,326 (+134 B; 170 B over the cap; +334 B minified,
    // 148,683 -> 149,017; recorded 148,668 -> 149,017) — the frames client's
    // bytes from the frames eager note (the `sc:tiers`-gated marker scan, the
    // `TreeWalker` walk). Cap set at measured + 10 B rounded up to 0.01 KB.
    // Accepted by the maintainer (2026-10-08, "perf is important enough —
    // it's the point here").
    // Re-derived on #3909's base (router next.37 + the `solid` condition,
    // `next` @ 893834ca5, 2026-10-08): 46.93 -> 47.10 KB, measured at 47,084 B
    // by CI (Size run 37805628234) against #3909's 46,919 (+165 B; +332 B
    // minified, 142,472 -> 142,804; recorded 142,472 -> 142,804) — the same
    // frames bytes as above. Cap set at measured + 10 B rounded up to 0.01 KB.
    // Size-Exception (hydration: gather hydratable nodes once per adoption,
    // #3916, 2026-10-08, stacked on #3913): measured on the pre-#3909 router
    // at 47,556 B / 149,377 minified (Size run 37765150570; +96 B brotli /
    // +360 B minified over #3913's 47,460 / 149,017) — the adoption-time
    // claim index from the frames eager note. Accepted by the maintainer
    // (2026-10-08, "perf is important enough — it's the point here").
    // Re-derived onto #3913's post-#3909 cap. The carried +96 B brotli delta
    // landed at 47.19 KB; CI on this merge (Size run 37852899252) measured
    // 47,281 B / 143,158 minified (+197 B brotli / +354 B minified over
    // #3913's 47,084 / 142,804). Cap at measured + 10 B rounded up to 0.01 KB.
    // #3884 stacked on next (2026-10-08): measured at 47,306 B brotli / 143,256 B minified
    // by CI (Size run 37877131031). Cap set to that brotli size, rounded up to 0.01 KB.
    // #3923 stacked on #3884 (2026-10-08): measured at 47,329 B brotli / 143,381 B minified
    // by CI (Size run 37878630604). Cap set to that brotli size, rounded up to 0.01 KB.
    // #3923 stacked on #3898 (2026-10-08): measured at 47,337 B brotli / 143,543 B minified
    // by CI (Size run 37879895994). Cap set to that brotli size, rounded up to 0.01 KB.
    // #3928 (2026-10-09): a select value is reapplied when its options arrive,
    // including multiple. Merged with next @ 617d19511: 47,493 B brotli
    // (144,124 B minified). Cap set to that brotli, not above it.
    // Morph drops a stale text node (2026-10-15): +71 B minified. When a
    // text hole empties (`<!--$--><!--/-->` has no text node), the reconcile
    // removed nothing and relocated the next element in front of the stale
    // text, so every cell that emptied re-inserted its following subtree.
    // server-dbmon, 400 rows, 10% changing, 4x CPU: 28 popover subtrees
    // re-inserted per tick -> 0; main-thread busy 771-910 -> 571-705 ms/s.
    // Recorded minified 144,124 -> 144,190 (the brotli cap is unchanged).
    // Ratchet up (2026-10-15, merged with next @ b8617ecd): 144,190 -> 144,205
    // recorded minified (the brotli cap is unchanged), re-recorded at what the tree measures after
    // createDeferred (#4067) landed in the signals core. Accepted by the
    // maintainer (2026-10-15, "Ratchet up").
    // Morph skips an identical subtree (2026-10-15): +28 B minified. A
    // whole-range morph walked every unchanged element in JS; one native
    // `isEqualNode` compare now skips it. server-dbmon, row ops off, 4x CPU:
    // busy 340-429 -> 214-339 ms/s at 100 rows / 10%; 400 rows no longer
    // saturates. Recorded
    // minified 144,205 -> 144,233; brotli cap unchanged. Accepted by the maintainer (2026-10-15).
    // Size-Exception (a held error waits for its frame, D-41, #4085, 2026-10-15):
    // 47.49 -> 48.05 KB, measured locally at 48036 B against `next` @
    // 4a1ed17's 47857 (+179 B; +519 B minified, 144233 ->
    // 144752) — the signals core: an error a held node finds is staged like a
    // value and published at its frame's commit, a shown error stays the
    // display through its retry, `latest` throws a staged error. Cap set at
    // measured + 10 B rounded up to 0.01 KB. Accepted by the maintainer
    // 2026-10-15 (golf first, then raise by what is left).
    // Source locations on diagnostics (#4107, 2026-10-15): 48.05 -> 48.16 KB,
    // measured at 48,150 B (144,773 B minified) by CI and locally alike.
    // +2 B minified over the PR's base (`createComponent`'s fourth parameter,
    // read only in the observe tier), the rest brotli layout: the base
    // already sat 19 B over the recorded minified, so the allowance was spent.
    // Re-based on the measurement: cap at measured + 10 B rounded up to
    // 0.01 KB, recorded minified 144,773.
    // mapArray window-staged commit (perf, #4114, 2026-10-16, from CI run 38867513870 — a local bundle of this scenario resolves the router differently and measures ~7 KB smaller, so CI's bytes set this cap): 48.16 -> 48.46 KB, measured at 48,444 B brotli / 145,422 B minified (+294 B brotli over base, +284 B over the cap, +649 B minified over the recorded size): the same window-staged commit as the other list scenarios.
    // Size-Exception (deferred hydration of slot occurrences, #4120, 2026-10-17, merged over next @ f3973eae):
    // 48.46 -> 49.37 KB, measured at 49,352 B brotli / 148,410 B minified. The adoption pass
    // mounts no slot occurrence; an event, a write or idle slices after load mount them.
    // Cap at measured + 10 B rounded up to 0.01 KB. Accepted by the maintainer (2026-10-16).
    // Size-Exception (slots in live holes, #4127, 2026-10-17, merged over next @ 7ea9e8f1):
    // 49.37 -> 49.47 KB, measured at 49,458 B brotli / 148,771 B minified. A re-run live
    // hole keeps its slot occurrences mounted, mounts new ones and disposes dropped ones.
    // Cap at measured + 10 B rounded up to 0.01 KB. Accepted by the maintainer (2026-10-17).
    // Ratchet (2026-10-17, binding slots removed, #4124, merged over next @
    // 01270641): 49.47 KB -> 47.02 KB, recorded minified 148,771 -> 141,204 B;
    // measured locally (linux) at 47,001 B (141,204 B minified). Lower only:
    // cap at measured + 10 B rounded up to 0.01 KB; recorded minified never
    // raised.
    // A held error reaches a derivation of `latest` (#4113, #4106, 2026-10-17,
    // merged over next @ 7010268d): 47.02 -> 47.05 KB, measured locally at
    // 47,040 B brotli / 141,255 B minified (+51 B minified): `laneRead` and
    // `verdictValue` hand a held error to an override/derived read the way
    // they hand a value, and `stageError` schedules the verdict wake. Cap at
    // measured + 10 B rounded up to 0.01 KB. Accepted by the maintainer
    // (2026-10-17).
    // record-only writes mount from the last slot walk (#4139, 2026-10-18): 47.05 -> 47.19 KB, measured locally at 47,173 B brotli / 141,725 B minified (+470 B minified over the recorded size): a write carrying only slot records mounts the occurrences it names from the frame's cached walk instead of walking the frame again (eager hydration of a 400-slot page walked it 401 times). Accepted by the maintainer (2026-10-18). Cap at measured + 10 B rounded up to 0.01 KB.
    // Flush content passes walk only non-slot keys (#4139, 2026-10-18): 47.19 KB -> 47.23 KB, measured locally at 47,220 B brotli / 141,921 B minified (+196 B minified over the recorded size): a document's slot record writes no longer each enumerate the whole record store; shop page JS at 4x, eager 564 -> 361 ms, deferred 516 -> 375. Accepted by the maintainer (2026-10-18). Cap at measured + 10 B rounded up to 0.01 KB.
    // Size-Exception (dependency edges for deferred hydration, 2026-10-17, over
    // next @ fb498491): 47.02 -> 47.74 KB, measured locally (linux) at 47,722 B
    // brotli / 143,747 B minified against next's 47,006 / 141,205 (+716 B;
    // +2542 B minified). Deferred hydration mounts only the slot occurrences
    // the server recorded as readers of the written signal or store (an index
    // built from the per-frame `sc:deps` records), falling back to mounting
    // everything on an unnamed, wide or unrecorded write; a dev-only check
    // warns when a mount reads a signal its record lacks. The plain-signal
    // namer (`<owner id>~<n>`, restarted on each owner pass) ships with the
    // frames client, which installs it into a null-checked slot in
    // createSignal; a plain store goes by its root's name on the same count
    // (createStore calls the same slot, and the write hook resolves a store
    // proxy or property node to it); signals and app scenarios keep their
    // minified size, except the compiled hydrating app (+3 B: a store setter
    // hands its proxy to the write hook). Cap at measured + 10 B rounded up to
    // 0.01 KB; recorded minified = measured.
    // Re-measured after merging next @ ed51af36 (#4139 landed first): 47.74 KB -> 47.97 KB, measured locally (linux) at 47,954 B brotli / 144,465 B minified; the edges growth over that next is unchanged in kind. Accepted by the maintainer (2026-10-19). Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Live holes into the lazy `wire` tier (2026-10-19, over next @ a9f7e2d7): 47.97 KB -> 47.69 KB, measured locally (linux) at 47,675 B brotli / 143,353 B minified. The hole and attr-hole appliers move out of the eager frames client into `wire`, which loads only when a response or document has a live hole. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Morph into the lazy `wire` tier (2026-10-19, over the live-holes cut): 47.69 KB -> 46.92 KB, measured locally (linux) at 46,908 B brotli / 140,570 B minified. The range morph (`reconcileChildren`, grafts, keyed range moves) leaves the eager frames client; it runs only when content lands over content, and a frame call on a page that shows frames starts the tier load with its request. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Records on the wire (2026-10-19, over next @ 2aa9e86a): 46.92 KB -> 46.72 KB, measured locally (linux) at 46,701 B brotli / 139,850 B minified. The frames stream carries versioned record batches (`{ id, version, r }`) the host writes as they arrive; the client's chunk-to-record translation (`chunkToRecords`) moves to the server's encoder. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Lane frame member cancels its lane dirty (#4137, 2026-10-19, over next @ 32652bba): 46.72 KB -> 46.76 KB, measured in CI at 46,748 B brotli / 140,020 B minified (+136 B minified over next): GlobalQueue._update drops a lane-dirty zombie whose parking owner is lane work (a lane-derived node, or an effect listed in the lane) instead of re-running it, so a <Show> branch its own lane withdrew no longer reads a stale condition. Correctness; gated on laneStageHook (core floor unchanged). Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Stale staged error cleared on re-run (#4109, 2026-10-19, over next @ fda29a4c): 46.76 KB -> 46.79 KB, measured in CI at 46,776 B brotli / 140,055 B minified (+29 B minified over next): a re-run pass drops an earlier pass's staged error before it computes, so a recompute that no longer throws does not publish the old one. Correctness; Size-Exception accepted by the maintainer (2026-10-19). Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Lazy memo read through a rebuilt child memo (#4142, 2026-10-19, over next @ a9b9f9e4, accepted by the maintainer): 46.79 -> 46.86 KB, recorded minified 140,055 -> 140,165 B, measured locally (linux) at 46,845 B brotli / 140,165 B minified (+110 B minified over the recorded size): a disposal during a pending pass defers releasing lazy memos until the pass ends, so a memo the rebuilt child reads again is not released and re-run. Correctness; CI re-bases.
    // Every comparator call guarded, default comparators on a fast path (#4111, 2026-10-20, over next @ 6371b910): 46.86 KB -> 46.90 KB, recorded minified 140,165 -> 140,198 B (+33 B), measured in CI at 46,884 B brotli. `isSame` is the one guarded comparator call (a NotReady read is a change, any other throw goes to the node's boundary, A3), with `isEqual` on a fast path so the propagation benches keep next's speed. Size-Exception accepted by the maintainer (2026-10-19). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // Writable memo write clears its error without a torn read (#4110, 2026-10-20, over next @ 7014aca4, accepted by the maintainer): 46.90 -> 46.91 KB, recorded minified 140,198 -> 140,258 B, measured locally (linux) at 46,896 B brotli / 140,258 B minified (+60 B minified over the recorded size), which includes #4163's +9 B merged without re-recording: a write to an errored writable memo recovers it at commit and keeps the error shown until then, and clears an error a pass staged under the same hold. Correctness; matches CI's numbers.
    // Verdict-mount lane provenance for nested first passes (#4166, 2026-10-20, over next @ 5a4b2e85): cap 46.91 KB unchanged, recorded minified 140,258 -> 140,296 B (+38 B), measured in CI at 46,884 B brotli. A module-local laneRoot carries the mount's lane through nested first passes, gated on the lane engine, so bundles without it shrink. Size-Exception accepted by the maintainer (2026-10-20). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // Throwing cleanups no longer abort teardown (#4213, 2026-10-21, over next @ a2a5b6f8): 46.91 KB -> 46.96 KB, recorded minified 140,296 -> 140,292 B (-4 B), measured in CI at 46,942 B brotli. Every onCleanup and effect cleanup runs when one throws; the first error is rethrown by a root's dispose() or at the end of the flush. Size-Exception accepted by the maintainer (2026-10-21). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // Keyed optimistic guess folds a correction (D-34, #4210, 2026-10-21, accepted by the maintainer 2026-10-22, re-measured over next @ db8241ce): 46.96 -> 47.01 KB, recorded minified 140,292 -> 140,402 B (+110 B: the page carries the lane engine's fold hooks, as `signals: + isPending/latest`), measured locally (linux) at 46,993 B brotli. Correctness. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Bug-fix batch (2026-10-26, over next @ 95dd480f): 47.01 KB -> 47.11 KB, recorded minified 140,402 -> 140,456 B (+54 B), measured in CI at 47,099 B brotli. Same growth as the live floor: the 2026-10-26 bug-fix batch: #4279 hydrated Errored runs its content in the hydration pass (+82 B minified), #4281 latest()-first throw (+51), #4280 derived store follows a memo's pending/errors (+15), #4277 outer boundary recovers after an inner rethrow (+11), #4278 per-key isPending (+11), net of #4261 moveBefore (-39) and layout. Accepted by the maintainer (2026-10-26). Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Off-screen fallback disposed in the pass that picks content (#4282 / #4268, 2026-10-26, over next @ fbd375d1): 47.11 KB -> 47.16 KB, recorded minified 140,456 -> 140,480 B (+24 B; +24 B over next), measured in CI at 47,148 B brotli. A re-armed Loading disposes a fallback its committed output does not show in that pass, so the fallback's pending render effects stop holding the frame. Size-Exception accepted by the maintainer (2026-10-26). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // An isPending() probe wakes a dormant memo outside its window (#4366, 2026-10-28, over next @ 5f60713a): cap 47.16 KB unchanged, recorded minified 140,480 -> 140,442 B (+24 B minified over next), measured locally (linux) at 47,465 B brotli. A lazy or dormant memo (an unowned memo left with no reader) woken by a read inside `isPending`/`latest` recomputed inside the probe's window, so it derived from its sources' committed values; the wake now runs outside it, as a pull does (A31). Correctness. Recorded minified = measured; CI re-bases.
    // A served rejection re-serves in its claim window's round (#4375, 2026-10-28, over next @ b68942ca): cap 47.16 KB unchanged, recorded minified 140,442 -> 140,451 B (+9 B minified over next), measured locally (linux) at 47,479 B brotli. A reader the hydration resume creates in the claim window's own round, on a later round than the one a served rejection landed in, re-served the rejection instead of re-asking it (an `isPending` of a memo over it, outside the claim, re-asked). The `ssrSource` check stays inline at its three sites (hoisting it to a local saved 12 B minified but cost up to +92 B brotli on the server-component pages; the maintainer chose inline, 2026-10-28). Correctness; Size-Exception accepted by the maintainer 2026-10-28. Recorded minified = measured; CI re-bases.
    // A frame node re-run outside its hold re-derives the readers of the staging it replaces (#4378, 2026-10-28, over next @ b68942ca): cap unchanged, recorded minified 140,442 B unchanged, measured locally (linux) at 47,474 B brotli / 140,439 B minified (+16 B minified over next). A held boundary output, and the boundary trees and outputs above it, re-run outside the hold published the committed fallback back unchanged, so their readers kept the hold's stale run of the content and the landing applied it: an empty hole. The re-derive sits in recompute's mainline-publish arm, the one place every frame node drops a staging. Correctness.
    // A frame node re-run outside its hold re-derives the readers of the staging it replaces (#4378, #4390, 2026-10-28, re-recorded over next @ cbc0eebd): recorded minified 140,451 -> 140,463 B (+12 B minified over next's record), measured locally (linux) at 47,529 B brotli. Recorded minified = measured; CI re-bases.
    // An Errored heals when the last reader that caught its error is disposed (#4373, 2026-10-28, re-recorded over next @ b68942ca): cap 47.16 KB unchanged, recorded minified 140,442 -> 140,485 B (+43 B minified over next's record), measured locally (linux) at 47,463 B brotli. A boundary's readers become a reader -> source map, so an error boundary waits on what threw only while a reader that caught it is alive. Correctness (Ryan's ruling on #4373). Recorded minified = measured; CI re-bases.
    // Batch re-record (2026-10-29, over next @ 3b7ea81c): 47.16 -> 48.29 KB, recorded minified 140,983 -> 142,390 B (+1407 B), measured in CI at 48,273 B brotli. Growth is the 2026-10-29 bug-fix batch (#4401, #4397, #4383, #4393, #4406); the maintainer asked for one re-record on next after it (2026-10-29). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // Verdict and lane upkeep folds out of builds without those engines (2026-10-29, over next @ 9545058d): 48.29 -> 48.31 KB, recorded minified 142,390 -> 142,427 B (+37 B), measured in CI at 48,298 B brotli. The engines' hook guards: the floors drop 285 B minified (hello world 10,059 -> 9,967 B brotli, back under the 10 KB stop), a build with the verdict engine carries the guards. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Re-record after the 2026-10-29 afternoon batch (#4418, #4414; 2026-10-29, over next @ 5d57e12a): 48.31 KB -> 48.31 KB (unchanged), recorded minified 142,427 -> 142,528 B (+101 B), measured in CI at 48,293 B brotli. Growth is #4414 (a truncated fragment's fresh render computes what the server never sent: the truncation sweep deletes unsettled records at DOMContentLoaded, +~100 B minified in solid's hydration client); the maintainer said merge (2026-10-29). Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Batch re-record (2026-10-30, next @ 32163a9, size job 123956613767): 48.31 KB -> 48.38 KB, recorded minified 142,528 -> 142,547 B, measured in CI at 48,368 B brotli. Growth is the 2026-10-30 merges (#4424, #4436, #4416, #4442); #4416's truncation sweep is the +19 B minified on the hydrating scenarios. Cap at measured + 10 B rounded up to 0.01 KB where over; recorded minified = measured.
    // A held memo's parked reader re-derives at the seam (#4439, 2026-10-30, over next @ b249ad96): 48.38 KB -> 48.42 KB, recorded minified 142,547 -> 142,631 B (+84 B), measured locally (linux) at 48,402 B brotli. `laneSeams` also re-derives a reader whose pass read a held node, so `isPending` of a memo parked behind a held one turns true. Correctness. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // A probe beside `latest()` outside any Loading no longer loops on a refetch (F-6, D-23; 2026-10-30, over next @ 7135a77a): 48.42 KB -> 48.44 KB, recorded minified 142,631 -> 142,706 B (+75 B), measured locally (linux) at 48,421 B brotli. `pendingVerdict` remembers the transaction a `latest` read of an unheld flight opened, and a probe in it joins the verdict lane without asking to re-run at its landing (the re-run re-opened it every flush). Correctness. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Batch re-record (2026-10-30, over next @ 563b6b0): cap unchanged, recorded minified 142,706 -> 142,735 B (+29 B), measured locally (linux) at 48,365 B brotli. Growth is the 2026-10-30 merges (#4454, #4457, #4461). Recorded minified = measured.
    // D-28's verdict-seat reset compares holds, not lane objects: a seated leaf reading a merged transaction's verdict lane stays the hold's verdict reader (`laneRead`) (#4427, #4455, 2026-10-30, over next @ cddaa76): cap unchanged at 48.44 KB, recorded minified 142,735 -> 142,780 B (+45 B), measured locally (linux) at 48,394 B brotli. Correctness. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // A staged error reaches the memos and derived stores that derive from it (#4456, 2026-10-30, re-measured over next @ b773146): 48.44 KB -> 48.51 KB, recorded minified 142,780 -> 142,918 B (+138 B), measured locally (linux) at 48,498 B brotli. The settle walk marks a derivation of a staged error with it, and a derived store's family hears it (D-41), with the verdict engine alone. Correctness; Size-Exception in #4456. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // A verdict reader born into a hold joins it at its re-pass (#4471, #4467, 2026-10-30, re-measured over next @ 749b0d7): cap unchanged at 48.51 KB, recorded minified 142,918 -> 142,947 B (+29 B), measured locally (linux) at 48,462 B brotli. Correctness (D-25, D-13); Size-Exception in #4471 for the floor. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // A derived store with no live leaf skips its flight's observe (#4479, 2026-10-30, re-measured over next @ 663ecb0): cap unchanged at 48.51 KB, recorded minified 142,947 -> 142,969 B (+22 B), measured locally (linux) at 48,496 B brotli. Correctness (F-3, D-11); Size-Exception in #4479 for the floor. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // A lane's held reader never makes the flush join the lane (D-37, #4440, 2026-10-30, over next @ d0fc2851): cap unchanged at 48.51 KB, recorded minified 142,969 -> 142,987 B (+18 B), measured locally (linux) at 48,491 B brotli. joinFuture returns on a lane's transaction, gated on the lane engine (bundles without lanes pay 0 B). Correctness. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Batch re-record (2026-10-30, over next @ 643a7a7: #4473, #4475, #4478, #4459): 48.51 KB -> 48.58 KB, recorded minified 142,987 -> 143,269 B (+282 B), measured at 48,569 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-10-30, over next @ b5077ea: #4499, #4500, #4493, #4488, #4498): 48.58 KB -> 48.65 KB, recorded minified 143,269 -> 143,439 B (+170 B), measured at 48,640 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-10-30, over next @ 71a6a75: #4512, #4506, #4509): cap unchanged at 48.65 KB, recorded minified 143,439 -> 143,454 B (+15 B), measured at 48,620 B brotli. Re-recorded once after the batch, per the batch process.
    // #4508 (#4444, bound dispose on the public createOwner, which @solidjs/router calls; accepted by the maintainer 2026-10-30, router follow-up to win it back), recorded ahead of its merge from its CI head a4ab913: 48.65 KB -> 48.67 KB, recorded minified 143,454 -> 143,527 B (+73 B), measured at 48,652 B brotli.
    // #4510 (a committed memo keeps its posture over a pending verdict read; #4408, D-25), measured over next @ 6bde511 with #4510 merged in: 48.67 KB -> 48.69 KB, recorded minified 143,527 -> 143,570 B (+43 B), measured at 48,678 B brotli. Growth accepted by the maintainer (2026-10-31).
    // Batch re-record (2026-11-01, over next @ 62745f6 with #4535 merged in, size job 124750323866; batch #4547, #4554, #4558, #4555, #4560, #4535): 48.69 KB -> 48.74 KB, recorded minified 143,570 -> 143,463 B (-107 B), measured at 48,722 B brotli. Minified shrank (#4560's savings); the brotli over the old cap is #4558's accepted growth plus mangle layout. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-01, over next @ 8a8e950: #4564, whose growth on the optimistic-engine rows the maintainer accepted 2026-11-01 07:10, "Accept with cut"): 48.74 KB -> 48.81 KB, recorded minified 143,463 -> 143,495 B (+32 B), measured at 48,791 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-01, over next @ 39f951b: #4549, #4551, #4550, #4578; #4549's observe/attribution growth approved by the maintainer by merge, #4578 accepted at review): 48.81 KB -> 48.82 KB, recorded minified 143,495 -> 143,513 B (+18 B), measured at 48,805 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-01, over next @ 77be406, size job 124886513372: #4582, #4583, #4586, #4572, #4567, #4585, #4581): 48.82 KB -> 48.92 KB, recorded minified 143,513 -> 143,739 B (+226 B), measured at 48,905 B brotli. #4582 and #4581 (accepted), #4585 (accepted). Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-01, over next @ 25fb7be, size job 125017213350: #4594): 48.92 KB -> 48.93 KB, recorded minified 143,739 -> 143,762 B (+23 B), measured at 48,912 B brotli. #4594 (accepted by the maintainer). Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-02, over next @ a56b10b, size job 125156290178: #4596, #4601, #4602, #4603, #4608): 48.93 KB -> 48.97 KB, recorded minified 143,762 -> 143,961 B (+199 B), measured at 48,956 B brotli. #4602 (accepted by the maintainer, +165 B minified on the router rows). Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-02, over next @ 97e1826, size job 125171473550: #4611): 48.97 KB -> 49.00 KB, recorded minified 143,961 -> 144,106 B (+145 B), measured at 48,989 B brotli. #4611's growth was accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-02, over next @ 7ea8706, size job 125205107698: #4614, #4615): 49.00 KB -> 49.08 KB, recorded minified 144,106 -> 144,195 B (+89 B), measured at 49,061 B brotli. The growth of #4614 and #4615 was accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-02, over next @ 592a43b, size job 125384016098: #4623): 49.08 KB -> 49.32 KB, recorded minified 144,195 -> 145,033 B (+838 B), measured at 49,304 B brotli. #4623's growth was accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-02, over next @ 343f007, size job 125476580572: #4625): 49.32 KB -> 49.51 KB, recorded minified 145,033 -> 145,519 B (+486 B), measured at 49,498 B brotli. #4625's growth was accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-02, over next @ f8080f3, size job 125582643125: #4620, #4621, #4604, #4630): 49.51 KB -> 49.53 KB, recorded minified 145,519 -> 145,556 B (+37 B), measured at 49,513 B brotli. #4620 and #4621 were accepted by the maintainer; #4604 and #4630 are size-neutral on the gated rows. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-03, over next @ 885b99b, size job 125684994005: #4633, #4634, #4637): 49.53 KB -> 49.63 KB, recorded minified 145,556 -> 145,796 B (+240 B), measured at 49,614 B brotli. #4633, #4634 and #4637 were accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-03, over next @ 6e569c7, size job 125766182293: #4639, #4641): cap unchanged at 49.63 KB, recorded minified 145,796 -> 145,917 B (+121 B), measured at 49,608 B brotli. #4639 and #4641 were accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-03, over next @ ccfc7ea, size job 125848841075: #4653, #4655, #4657, #4659): 49.63 KB -> 49.78 KB, recorded minified 145,917 -> 146,123 B (+206 B), measured at 49,770 B brotli. The growth of #4653, #4655 and #4659 was accepted by the maintainer; #4657 and #4654 are size-neutral on the gated rows. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-03, over next @ 061b013, size job 126059550469: #4656, #4658, #4663): 49.78 KB -> 49.81 KB, recorded minified 146,123 -> 146,299 B (+176 B), measured at 49,793 B brotli. The growth of #4656, #4658 and #4663 was accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-03, over next @ ab5b5cb, measured locally: #4667, #4669): 49.81 KB -> 49.86 KB, recorded minified 146,299 -> 146,432 B (+133 B), measured at 49,845 B brotli. The growth of #4667 and #4669 was accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // Re-record (2026-11-05, over next @ 5208944, measured locally: #4682, #4677): 49.86 KB -> 50.10 KB, recorded minified 146,432 -> 146,967 B (+535 B: #4682 +7 B, #4677 +528 B), measured at 50,082 B brotli. Re-recorded in the fix's own change rather than in a batch, at the maintainer's request.
    // 2026-11-07: the producer clause (M1 lanes + S-51..S-57, S-46's plain row,
    // #4689): measured 50,507 B / 148,650 B minified; the cap raised in
    // its PR with the growth accepted (the rulings' cost on this chunk).
    // 2026-11-08: S-58 (the gate with any hop count), the isPending/latest chunk this
    // scenario carries — measured 50,559 B / 148,799 B minified.
    // Batch re-record (2026-11-08, over next @ 2789ca9, measured locally: #4714, #4711, #4717, #4719, #4720): 50.57 KB -> 50.59 KB, recorded minified 148,799 -> 148,802 B (+3 B), measured at 50,580 B brotli. Re-recorded once after the batch, per the batch process.
    // 2026-11-09 (#4726, over next @ db3d13d, measured locally, matching the PR's size job): a zombie does not retry an errored source (#4405's one-hop livelock, +11 B) and the S-46 mount stamp passes through a boundary in the mount (S-58, +33 B, lane engine only): cap unchanged at 50.59 KB, recorded minified 148,802 -> 148,938 B (+136 B), measured at 50,574 B brotli. Growth accepted by the maintainer.
    // 2026-11-09 (#4732, ports #4705, over next @ 5eaaf93, size job on 99197e4): an error seen through latest() shows ahead as a held value would (D-41, ruled 2026-11-09), lane engine only: 50.59 KB -> 50.71 KB, recorded minified 148,938 -> 149,164 B, measured at 50,696 B brotli. 0 B without the lane engine. Growth accepted by the maintainer.
    // 2026-11-09 (store guess carrier, over next @ eef34fd9d): store.ts gained the optimistic hook call sites for the guess carrier (read, presence, descriptor, enumeration, the landing's silence and judgement — each a null check on a plain store; S-59/#4724), net of the LaneView/asBacking/follow code it lost: measured 50,594 B / 148,999 B minified (+4 B brotli, +61 B minified over the record). 0 B on the core floor and the compiled floor.
    // 2026-11-09 (merge of next @ 5eaaf93 into #4729, measured locally): the guess carrier and #4732 together: 50.61 KB -> 50.64 KB, recorded minified 148,999 -> 149,188 B, measured at 50,629 B brotli. Both growths accepted by the maintainer.
    // Batch re-record (2026-11-10, over next @ b3731b0, size job 129684675089: #4734, #4735): 50.64 KB -> 50.71 KB, recorded minified 149,188 -> 149,263 B (+75 B), measured at 50,696 B brotli. #4734 (+29 B minified wherever mapArray is bundled) and #4735 (+46 B minified wherever the web runtime is bundled) were accepted by the maintainer. Re-recorded once after the batch, per the batch process.
    // 2026-11-10 (the guess layer split, over next @ 083a0bd78, size job 42782123117): the arms only a written guess reaches — `optimisticWrite`, `applyGuesses`, `take`, `supersede`, `laneCorrections`, `laneOutcome`, a write landing on a guess, a revert landing's give-back — move from lanes.ts to guesses.ts, installed with `createOptimistic`/`createOptimisticStore` (lanes.ts `installGuessLayer`, scheduler.ts `installGuessHooks`); the sub-hold core every lane needs stays in lanes.ts. This page no longer carries the layer: 50.71 KB -> 50.20 KB, recorded minified 149,263 -> 147,688 B, measured at 50,193 B brotli. Pay-for-use: the §8.6 split (b3926358b) ported onto today's lanes.ts; rules untouched, 50k × 3 seeds diffed against next's recording, no screen moves.
    // Batch re-record (2026-11-12, over next @ b3e9fb8, size job 131359742569, after #4793 and #4804): 50.20 KB -> 50.28 KB, recorded minified 147,688 -> 147,579 B, measured at 50,280 B brotli / 147,579 B minified. Minified is below the old record; the brotli is layout. Size sweep requested by the maintainer.
    // Batch re-record (2026-11-12, over next @ bc423eb, size job 131510061057, after #4816 and #4810): 50.28 KB -> 50.41 KB, recorded minified 147,579 -> 147,964 B (+385 B), measured at 50,394 B brotli. #4816 (#4806: a display-ahead mount is born held for fragment, text and function children, lane engine only) after its shrink pass; growth accepted by the maintainer (2026-11-12).
    // 2026-11-12 (#4826, over next @ 4de85c2b8, size job 131576088944): 50.41 KB -> 50.60 KB, recorded minified 147,964 -> 148,630 B (+666 B), measured at 50,585 B brotli. A pass that asks reads ahead on the screen as a sync pass does (S-51 re-ruled 2026-11-12, #4778): the asker guard is out; the hold waits on the frame flight the seam parked, a second write supersedes it, and memos over a re-derived verdict memo adopt it (verdict.ts `r5`, `park`, `reask`, `adoptParked`) — behind the verdict engine's hooks, so only bundles with isPending/latest carry it (core floor -20 B minified, every-store -561 B). Growth accepted by the maintainer 2026-11-12. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // 2026-11-13 (#4827, #4824 and #4825: two guesses on one optimistic store around another action's refresh; over next @ 5755ddd, size job 131653758345 on 9e71e43): 50.60 KB -> 50.71 KB, recorded minified 148,630 -> 148,821 B (+191 B), measured at 50,699 B brotli. A dropped hold staging re-notifies its readers in a guess lane (#4825), a render effect pending on another hold's re-asks is seated (#4824), and a memo a guess lane's re-run creates reads its parent's flight as the screen (the compiled `{c ? a : b}` row). Lane engine only; growth accepted by the maintainer (2026-11-13).
    // 2026-11-13 (#4831: a render effect born in a held lane's frame (a `<For>` row's binding) gets its first run on the committed world when a correction ends the lane and drops its parked runs; over next @ ccb438d, size job 131986272150 on 9e8fceb): cap unchanged at 50.71 KB, recorded minified 148,821 -> 148,844 B (+23 B), measured at 50,687 B brotli. Lane engine only; growth accepted by the maintainer (2026-11-13).
    // 2026-11-14 (#4842, #4840: a reader of a shown, unheld lane's own flight is not re-queued at every reveal; over next @ 8a6de0f, size job 132241640190 on 795d0bc): 50.71 KB -> 50.73 KB, recorded minified 148,844 -> 148,896 B (+52 B: +18 B this fix, +34 B carried on next), measured at 50,719 B brotli. Lane engine only; growth accepted by the maintainer (2026-11-14).
    // 2026-11-14 (#4865, #4861 and #4863: a memo born in a shown lane's pass re-derives on the truth when the lane's correction voids its staging; over next @ b4647d5, size check job 132568667279 on de2e25c): 50.73 KB -> 50.77 KB, recorded minified 148,896 -> 149,085 B (+189 B: +54 B this fix, the rest carried on next), measured at 50,752 B brotli. Lane engine only; growth accepted by the maintainer (2026-11-14). Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // 2026-11-14 (#4866, #4862: lane work served a flight's committed value keeps that flight's pending when its pass succeeds, so the boundary waiting on it keeps its fallback; over next @ 9e02d02 (after #4865), size check job 132577191614 on 5c38c67): cap unchanged at 50.77 KB, recorded minified 149,085 -> 149,129 B (+44 B: this fix), measured at 50,700 B brotli. Lane engine only (the arm is behind the lane hook, 0 B on core floors); growth accepted by the maintainer (2026-11-14). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // 2026-11-14 (#4867, #4864: a lane render effect reading a member pending only on refresh() re-asks shows that member's latest value (D-34 ¶3); over next @ 2801faf (after #4865, #4866), size check job 132581668765 on cf7f056): 50.77 KB -> 50.84 KB, recorded minified 149,129 -> 149,133 B (+4 B: this fix; the +126 B brotli over next is mangle/layout noise on +4 B minified), measured at 50,826 B brotli. Lane engine only; growth accepted by the maintainer (2026-11-14). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // 2026-11-15 (#4879, #4870: a loading boundary behind a shown error fallback keeps a reader that answered with that error, so a failed memo is not re-asked forever; over next @ c3e48a5, size check job 132636871548 on ea1c0ac): 50.84 KB -> 50.88 KB, recorded minified 149,133 -> 149,198 B (+65 B: this fix), measured at 50,864 B brotli. Boundary module only (+65 B minified on boundary pages); growth accepted by the maintainer (2026-11-15). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // 2026-11-15 (#4893, #4889: a lane's leaf reads a member pending only on refresh() re-asks as the screen (D-34 ¶3, F-11); over next @ 4195272 (after #4892, #4894, #4895), measured locally (local matched CI's size check to the byte on this branch)): cap unchanged at 50.88 KB, recorded minified 149,198 -> 149,224 B (+26 B: this fix plus growth carried on next), measured at 50,845 B brotli. Lane engine only; growth accepted by the maintainer (2026-11-15). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // 2026-11-16 (#4908, Milo's lean.test.ts repros: sync glitches S0-S4, netted ticks, held user effects, T1/E1/K1; over next @ 221b5f9, measured locally with the native compiler, which matched CI's size check to the byte on this branch): 50.88 KB -> 51.30 KB, recorded minified 149,224 -> 150,507 B (+1283 B), measured at 51,252 B brotli. The flush-time D-8 check (CodSpeed fix: the per-write one had cost setSignal its inlining) is part of it. Growth accepted by the maintainer (2026-11-16). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // 2026-11-16 (#4908 perf follow-up: the T1 commit drop moved to a cold helper so the commit loop keeps commitPendingNode inlined, CodSpeed update1to1; measured locally, matching CI): cap unchanged at 51.30 KB, recorded minified 150,507 -> 150,540 B (+33 B), measured at 51,294 B brotli. Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // Batch re-record (2026-11-16, over next @ f57cc89, Size run 43933689471: #4930, #4933, #4934, #4942, #4943, #4944, #4945, #4946, #4947, #4948): 51.30 KB -> 51.32 KB, recorded minified 150,540 -> 150,598 B (+58 B), measured in CI at 51,304 B brotli. #4948 (#4927) lane module growth. Each fix was accepted by the maintainer (2026-11-16). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // Batch re-record (2026-11-17, over main @ 3b544ea, measured locally with the native compiler, matching CI's size check to the byte on #4980's base: #4976, #4978): 51.32 KB -> 51.33 KB, recorded minified 150,598 -> 150,635 B (+37 B), measured at 51,313 B brotli. #4976 (#4966: a first read behind isPending() is not held as a mount) and #4978 (#4969: reasks() walks a pending-source cycle once), lane/verdict engine only; both merged on the maintainer's go with their growth accepted (2026-11-17). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // Re-record (2026-11-17, over main @ d0967849a, measured locally with the native compiler, matching CI's size check to the byte): 51.33 KB -> 51.36 KB, recorded minified 150,635 -> 150,675 B (+40 B), measured at 51,348 B brotli. #4979 (#4971: a corrected lane's void staging re-notifies the readers that showed it), lane engine only; growth accepted by the maintainer (2026-11-17). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // 2026-11-18 (#4999, #5004: a held Loading `on`'s top-level children show a later guess beside a For (D-33, F-1); lane engine and boundary output only, gated on the lane hook so non-lane bundles pay 0 B; CI Size run 44247054761, over main @ ac2f97c): cap 51.36 -> 51.41 KB, recorded minified 150,675 -> 150,822 B, measured at 51,395 B brotli. Growth accepted by the maintainer (2026-11-18).
    // 2026-11-18 (#5011, #5017 from #5013: a delegated container's capture listener clears the event-owner mark so a re-dispatched Event runs its handlers again; +89 B minified on every bundle with delegation; CI Size run 44281451857, over main @ e57fc3f): cap 51.41 KB unchanged, recorded minified 150,822 -> 150,907 B, measured at 51,382 B brotli. Growth accepted by the maintainer (2026-11-18: "We shouldn't block a good pr on size").
    // 2026-11-19 (#5085, carries #5075 for #5073: a mount pending only on its own lane's reveal no longer blocks that lane (S-30); lanes.ts heldMountUnder, lane bundles only; CI size head job 135764846606, over main @ bab8a53): cap 51.41 KB unchanged, recorded minified 150,927 -> 150,999 B, measured at 51,373 B brotli. Growth accepted by the maintainer (2026-11-19: "we can raise caps"). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // 2026-11-21 (#5153: a hydrated stream claims its first buffered value before later yields or a throw; normalizeIterator guards its later pulls and a settled promise of a stream goes through it; +153 B minified on hydrating bundles; CI size run 44910497132 on 6cdfec9, over main @ 8399755a): 51.41 KB -> 51.47 KB, recorded minified 150,999 -> 151,124 B, measured at 51,458 B brotli. Correctness. Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // 2026-11-26 (re-record on main @ 5420b4a, after the 11-24 fix batch and 2.0.4): measured 51,501 B brotli / 151,135 B minified (was over its cap with the minified allowance nearly spent). Cap at measured + 10 B; recorded minified reset to the measure.
    // 2026-11-27 (re-record on main @ f7b6b9c, CI size job 140452073488 on #5241 (94568d1), whose tree is main @ f7b6b9c plus a test-only change; growth from #5221, #5225, #5228, #5235 and #5236 (all merged 2026-11-27)): 51.52 KB -> 51.63 KB, recorded minified 151,135 -> 151,366 B, measured at 51,612 B brotli. Accepted by the maintainer (merges approved 2026-11-27). Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Nested Errored release (#5269, 2026-12-02, over main @ a88836f, measured locally with the CI gate): 51.63 KB -> 51.64 KB, recorded minified 151,366 -> 151,413 B (+57 B minified over base, the parent walk in `keeps()`), measured at 51,626 B brotli. Accepted by the maintainer (2026-12-02, "Fine raise cap"; three trims measured, none smaller). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // 2026-12-02 (#5177: a GET server function throws a clear error when its codec arguments encode to multipart (a file among them), and its long-argument POST fallback sends the encoding it already made instead of encoding the arguments again; +106 B minified on every server-function page; re-recorded over main @ 9f7d51d, measured locally with the CI gate): 51.64 KB -> 51.69 KB, recorded minified 151,413 -> 151,519 B, measured at 51,671 B brotli. Accepted by the maintainer (2026-12-02, "as is and we can revisit"). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // 2026-12-04 (#5319 for #5284: the frame-address argument digest quotes strings and keys, names a class instance by its own string form, and folds with FNV-1a, so different arguments no longer share an address; +110 B minified on every page with the frames client; CI size head job 144913328286 on 4a37e13, over main @ 6e6963b): cap unchanged at 51.69 KB, recorded minified 151,519 -> 151,576 B, measured at 51,646 B brotli. Accepted by the maintainer (2026-12-04, decision card "Accept and raise the cap"). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // Hydration completion and resume fixes (#5320 from #5310/#5312, 2026-12-04, over main @ 5a729a9 after #5319, CI Size run 47317857105): 51.69 KB -> 51.74 KB, recorded minified 151,576 -> 151,805 B, measured at 51,727 B brotli. A pending sibling <Loading> boundary keeps its server elements when another resumes first (+146 B minified), and a root waiting on its module preload holds hydration open (GH5, +83 B). Accepted by the maintainer 2026-12-04. Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // 2026-12-05 (#5340 for #5335: a live request is sent with cache: "no-store", so Firefox no longer holds a second tab's live connection behind the first's open response; +17 B minified on the live pages only (the live loop's wire options; plain reads unchanged); CI size check job 145669773133 on 123afcf, over main @ e3bee61; the rest of the minified over the old record is the growth merged since #5320): 51.74 KB -> 51.78 KB, recorded minified 151,805 -> 151,841 B, measured at 51,765 B brotli. Bug fix, under the 20 B brotli threshold for this PR. Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // Re-record after the 2026-12-10 merge batch (2026-12-12, main @ 9c6d07c, CI Size run 48944319545; the maintainer agreed to one re-record): the batch's layout shifts moved brotli up while minified fell. Cap 51.78 -> 51.83 KB, recorded minified 151,841 -> 151,800 B, measured 51,814 B brotli.
    // Re-record after optimism batch 1 (2026-12-15: #5352, #5213, #5421, #5193, #5364, and #5422 carrying #5272 and #5333; CI size head job 152482524015 on 6e32771, over main @ 19c38aa; the maintainer agreed to the re-record 2026-12-15): cap 51.83 -> 51.88 KB, recorded minified 151,800 -> 152,133 B, measured 51,863 B brotli.
    // Re-record after the 2026-12-15/17 merges (2026-12-17: #5427, #5432, #5438, #5437, #5435, #5436, #5429, #5418, #5446, #5447, #5413, #5448; CI size head job 154677168952 on main @ 29691e3; the maintainer agreed to the re-record 2026-12-17): cap 51.88 -> 51.90 KB, recorded minified 152,133 -> 152,140 B, measured 51,884 B brotli.
    // 2026-12-18 (#5451 for #5192: a lane pass over a held map mounts its own row in place of one a held pass mounted, whose bindings had not run; +308 B minified on pages with both For and lanes, 0 B elsewhere; CI size check job 154767173964 on d374999, over main @ 5c3dca8; accepted by the maintainer 2026-12-18, decision card "Accept and raise caps"): cap 51.90 -> 52.10 KB, recorded minified 152,140 -> 152,528 B, measured 52,084 B brotli (+80 B minified of it from the follow-up that never drops a row that has shown, CI check job 155005513223 on 1b425ad). Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // 2026-12-19 (#5162: a first load under an open action waits for the commit while a render effect outside its boundary still shows the frame before the write (F-1, F-4); boundaries.ts shownOutside, carries #5227; Loading bundles only; growth accepted by the maintainer 2026-12-19, PR #5477): cap 52.10 -> 52.20 KB, recorded minified 152,528 -> 153,029 B, measured 52,190 B brotli.
    // 2026-12-19 (#5255: a guess's new question re-runs the readers that probed it inside isPending (S-44, F-9, D-23); verdict.ts link stamp + async.ts guess branch, verdict bundles only, +34 B minified; growth accepted by the maintainer 2026-12-19, PR #5478): cap 52.20 -> 52.23 KB, recorded minified 153,029 -> 153,063 B, measured 52,215 B brotli.
    // 2026-12-19 (#5292: the lane hooks install with the first lane or isPending/latest read, not at import; lanes.ts armLanes, verdict bundles only; growth accepted by the maintainer 2026-12-19, PR #5479): cap 52.23 -> 52.28 KB, recorded minified 153,063 -> 153,089 B, measured 52,270 B brotli.
    // 2026-12-20 (#5484, #5485: a lane pass no longer keeps waiting on a frame it stopped asking for (S-57), and a mount another hold's pass creates stays with that hold when it reads a guess (F-7, F-1); lanes.ts laneStage + enterLane, lane bundles only, +145 B minified; growth accepted by the maintainer 2026-12-20, PR #5486): cap 52.28 -> 52.30 KB, recorded minified 153,089 -> 153,234 B, measured 52,285 B brotli.
    // 2026-12-20 (#5490: a lane pass pending only on a refresh() re-ask no longer makes its lane wait on the frame (S-57, D-34 ¶3); lanes.ts laneWait, lane bundles only, +15 B minified over main @ f61fcd2, CI size job 156203592167, PR #5491): cap 52.30 -> 52.32 KB, recorded minified 153,234 -> 153,253 B, measured 52,304 B brotli.
    // 2026-12-21 (#5509: a memo created inside a guess's render effect reads another hold's flight as that effect does, so a compiled `a() ? x : y` prop no longer leaves a guess-mounted element without its attributes (D-25); core.ts frameRead, lane bundles only, +21 B minified over main @ 5387ef4, CI size job 156638400608; growth accepted by the maintainer 2026-12-21, PR #5510): cap 52.32 -> 52.36 KB, recorded minified 153,253 -> 153,327 B, measured 52,349 B brotli.
    // 2026-12-22 (#5239, #5251, #5257: an action started inside a flush is its own frame, so its guess and its wait do not reach later work (D-4, D-9, D-33); action.ts + scheduler.ts endSlice, bundles with action() only, +94 B minified over main @ 4a36957, CI size job 157628084441; growth accepted by the maintainer 2026-12-22, PR #5549): cap 52.36 -> 52.39 KB, recorded minified 153,327 -> 153,489 B, measured 52,372 B brotli (main was already 68 B over the recorded minified).
    // 2026-12-22 (#5092: a branch a read-ahead latest() opens waits with the hold when it mounted pending content, and only latest()'s own readers show ahead (D-25, S-46); lanes.ts laneStage + verdict.ts keepReaders, isPending/latest bundles only, +245 B minified over main @ 017ac72, CI size job 157908716700; growth accepted by the maintainer 2026-12-22, PR #5552): cap 52.39 -> 52.48 KB, recorded minified 153,489 -> 153,734 B, measured 52,462 B brotli.
    // 2026-12-24 (#5588, #5578, #5577 and three audit leftovers, one record for the batch: a read-ahead reader does not keep a fallback (D-25), a guess shows beside another hold's request (F-6), a mount keeps its hold under a guess (F-7); boundaries.ts +22 B, lanes.ts/guesses.ts/scheduler.ts lane bundles only; measured locally on the four merged together over main @ 16fa309, minified corrected by CI's constant +37 B on this scenario; growth accepted by the maintainer 2026-12-24, PRs #5591, #5593, #5596, #5597): cap 52.48 -> 52.63 KB, recorded minified 153,734 -> 154,012 B, measured 52,605 B brotli.
    // 2026-12-24 (#5628 for #5622: content that waits only on another hold's request no longer blocks a guess (F-6, F-11); lanes.ts/scheduler.ts/async.ts lane bundles only; measured locally with #5625 and #5627 merged, over main @ 127f6d8, minified corrected by CI's constant +37 B on this scenario; growth accepted by the maintainer 2026-12-24): cap 52.63 -> 52.68 KB, recorded minified 154,012 -> 154,189 B, measured 52,664 B brotli.
    // 2026-12-25 (batch for #5633-#5639, #5651, #5652: optimistic updates beside held changes, refreshes and errors (#5641-#5647, #5654) and a held error kept past `equals` (#5655, the only one outside the optimistic code, +16 B minified); all nine merged over main @ 9f98d758a, +30 B brotli, +104 B minified; the rest is drift of earlier merges; growth accepted by the maintainer 2026-12-25): cap 52.68 -> 52.72 KB, recorded minified 154,189 -> 154,308 B, measured 52,701 B brotli.
    // 2026-12-25 (batch for #5547, #5118, #5608, #5610, #5614 and two linked guesses in one action (#5657-#5660, #5615, #5611): most of it is the re-ask check that refresh() loads (#5659) and the hydration snapshot read (#5615); measured locally on all six merged together over main @ f3aaac803, minified corrected by the CI constant of +37 B, brotli from the largest partial merge (CI size report on #5671), +15 B brotli, +110 B minified; growth accepted by the maintainer 2026-12-25): cap 52.72 -> 52.74 KB, recorded minified 154,308 -> 154,418 B, measured 52,717 B brotli.
    // 2026-12-26 (#5685: readers of isPending() settle beside an async memo over latest() and in a loading mount (D-25, F-7); verdict.ts observeFlight/leave + lanes.ts seam, isPending/latest bundles only, +16 B brotli, +37 B minified over main @ 46286ec03, CI size job 160564724465; growth accepted by the maintainer 2026-12-26, PR #5686): cap 52.74 -> 52.76 KB, recorded minified 154,418 -> 154,445 B, measured 52,749 B brotli.
    // 2026-12-28 (batch for #5721-#5724: optimistic updates beside held changes, errors and refreshes; the four PRs measured locally together over main @ da97ee490, +7 B brotli, +32 B minified): cap 52.76 -> 52.78 KB, recorded minified 154,445 -> 154,476 B, measured 52,764 B brotli.
    // 2026-12-28 (fixes for 30 regressions since 2.0.6 beside guesses, latest(), isPending() and refresh() (#5743-#5757, #5760, #5761, #5765-#5772, #5776, #5785, #5786, #5791, #5792); measured locally over main @ 6276fca9f): cap 52.78 -> 52.94 KB, recorded minified 154,476 -> 154,829 B, measured 52,916 B brotli.
    // 2026-12-28 (#5796: a switch made in an action no longer waits behind an isPending gate (F-1, D-25); scheduler.ts unheld/reruns, isPending/latest bundles only, +74 B brotli, +109 B minified over main @ aa9ad1e4b, CI size job of 887a612a8; growth accepted by the maintainer 2026-12-28, PR #5797): cap 52.94 -> 53.03 KB, recorded minified 154,829 -> 154,954 B, measured 53,012 B brotli.
    limit: "53.03 KB",
    // An Errored heals when the last reader that caught its error is disposed (#4373, #4384, 2026-10-28, re-recorded over next @ cbc0eebd): recorded minified 140,451 -> 140,509 B (+58 B minified over next's record), measured locally (linux) at 47,516 B brotli. Recorded minified = measured; CI re-bases.
    // Boundary readers keyed by the source they wait on (#4373), with enterLane's tail folded into one else-chain as an offset (-29 B on lane pages) (#4384, 2026-10-28, re-recorded over next @ 1b32ff2e): recorded minified 140,463 -> 140,485 B (+22 B minified over next's record), measured locally (linux) at 47,547 B brotli. Recorded minified = measured; CI re-bases.
    // latest() read inline and through a memo show the same screen (#4284 through a memo; a plain write beside an async memo), 2026-10-29, over next @ 7ebd4a32: recorded minified 140,485 -> 140,983 B (+405 B minified over next), measured locally (linux) at 47,722 B brotli (+162 B over next). A render effect a verdict memo's change re-runs reads as its verdict reader for that pass (`laneDirty`), a pass that read a staging before the frame had a transaction re-derives once as a verdict reader only if the frame parks, `latest()` of a first load in flight in a verdict lane is loading (also through an identity memo, a derived store and `isPending`), a lane's dissolution leaves such a load and the nodes pending on it uninitialized instead of committing `undefined`, a verdict lane born at a seam is judged at it, a pass born in a staged reader stays the frame's on a verdict-memo read (C4, #4010), a plain write beside `latest()` computes once (the seam re-derives a pre-transaction staged reader only if the frame parks), a verdict reader's plain read of a staging in a transaction only a `latest()` opened is the frame's read, so a memo of `latest()` computes once too (D-22; not a pass with no value yet, D-6), and an error stays the display while the memo it came through re-asks, a Loading fallback behind it included (D-39, async-gen 91501 #1831). recompute's CONFIG_VERDICT clear now sits behind the lane engine: -21 B minified on every floor. Correctness; the maintainer: "only flag me if brotli goes more than 20kb" (2026-10-29). Cap unchanged; recorded minified = measured.
    // 2026-11-19 (#5055: markRaw accepts a class; CI size head job 135428351139 on 8d9bf2b, over main @ 7f86b2d): recorded minified 150,907 -> 150,927 B, measured 51,339 B brotli; cap unchanged. Recorded minified = measured.
    capMinified: 154954,
    alias: pageAlias,
    conditions: solidConditions,
    compile: { hydratable: true }
  },
  {
    name: "server: floor (getRequestEvent + isServer)",
    // What a server module that only asks "am I on the server / which
    // request is this" retains of the server entry — the import an
    // isomorphic helper or a middleware makes. Nothing here serializes, so
    // seroval-plugins/web and the event-stream heartbeat must not be
    // retained.
    // Landing (2026-09-30): the harness had no server scenario, and
    // module-level statements Rollup shakes but Rolldown and esbuild keep
    // (the frozen default plugin set, `Feature` reads, the stub gap-fill
    // set, the heartbeat's `TextEncoder`) held all of seroval-plugins/web
    // here: 3,451 B (13,402 B minified) on `next` @ 5efaf260b, 1,331 B
    // (3,324 B minified) with them fixed; cap 1.34 KB, measured rounded up
    // to the next 0.01 kB. What remains is seroval's own `__SEROVAL_REFS__`
    // global and the server entry's module-level registrations (container
    // trace resolver and stream mint, async-iterable sharer — the solid-js
    // bytes are the two functions they register), which are behavior, not
    // shaking.
    path: "../../packages/web/dist/server.js",
    import: "{ getRequestEvent, isServer }",
    // Ratchet (2026-10-06, seed, next @ fff1615ee, Size run 37443080193): cap
    // unchanged at 1.34 KB, recorded minified 3,324 B (first record);
    // CI-measured at 1,331 B (3,324 B minified). Lower only: cap at measured +
    // 10 B rounded up to 0.01 KB; recorded minified never raised.
    // Batch re-record (2026-10-29, over next @ 3b7ea81c): cap 1.34 KB unchanged, recorded minified 3,324 -> 3,255 B (-69 B), measured in CI at 1,275 B brotli. Growth is the 2026-10-29 bug-fix batch (#4401, #4397, #4383, #4393, #4406); the maintainer asked for one re-record on next after it (2026-10-29). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // Ratchet (2026-10-29, next @ 5d57e12, after the 2026-10-29 afternoon batch
    // (#4418, #4414)): 1.34 KB -> 1.29 KB, recorded minified 3,255 -> 3,255 B;
    // CI-measured at 1,275 B (3,255 B minified). Lower only: cap at measured +
    // 10 B rounded up to 0.01 KB; recorded minified never raised.
    // seroval 1.8 (#4909, 2026-11-16, over next @ ba3ec25, size job of #4909): 1.29 KB -> 1.33 KB, recorded minified 3,255 -> 3,355 B (+100 B), measured in CI at 1,311 B brotli. The growth is inside seroval 1.8 (split read/write/shared entries). Server only: client eager chunks are unchanged. Size-Exception accepted by the maintainer (2026-11-16: "Server size growth is fine"). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    limit: floorCaps["server: floor (getRequestEvent + isServer)"],
    capMinified: floorMinified["server: floor (getRequestEvent + isServer)"],
    alias: serverAlias,
    platform: "node",
    conditions: serverConditions
  },
  {
    name: "server: renderToString (the server-render floor)",
    // The synchronous server render with nothing else imported: the SSR
    // runtime, the hydration serializer (seroval and the default plugin set
    // are genuinely used here), solid-js's server build and signals.
    // Landing (2026-09-30): 20,471 B (71,985 B minified) on `next` @
    // 5efaf260b, 20,356 B (71,723 B minified) with the floor scenario's
    // shaking fixes (the stub gap-fill set, the heartbeat, `Feature` reads);
    // cap 20.36 KB, measured rounded up to the next 0.01 kB.
    // Size-Exception (#3714, 2026-09-30): 20.36 ->
    // 20.38 KB, measured at 20,372 B against #3713 @ 73640f5cd's 20,356
    // (+16 B; 12 B over the cap; -35 B minified, 71,723 -> 71,688). The
    // resolvers call a text writer the stand-in carries instead of writing
    // text positions themselves, so none of that code is retained here; the
    // code shrinks and brotli layout grows. Accepted by the maintainer. The
    // cap is frozen again at 20.38 KB.
    // Size-Exception (#3763, 2026-10-03): 20.38 -> 20.42 KB, measured at
    // 20,412 B against `next` @ 4738c6dfe's 20,377 (+35 B; 32 B over the cap;
    // +72 B minified, 71,741 -> 71,813). A synchronous throw out of
    // `renderToString` is reported to the server error hook as
    // `render`/`failed` before it is rethrown, so a request handler's
    // `reportRequestFailure` of the same error is deduped instead of being
    // heard as `request`. The cost is the `catch` and its one
    // `reportServerError` call (already retained here). Accepted by the
    // maintainer. The cap is frozen again at 20.42 KB.
    // Size-Exception (#4002, 2026-10-13): 20.42 -> 20.48 KB, measured at
    // 20,473 B against `next` @ 6232d18e's 20,403 (+70 B; 53 B over the cap;
    // +199 B minified, 71,813 -> 72,012). A render that emits
    // `<HydrationScript />` ends its shell with the #3971 marker script and
    // its bootstrap declares the `_$HY.s` ledger, so a `hydrate()` started
    // mid-parse by an `async` entry parks until the whole shell is parsed.
    // The cost is the marker helper, the bootstrap split and the ledger
    // flag, all retained by renderToString. Accepted by the maintainer
    // (2026-10-13). The cap is frozen again at 20.48 KB.
    // Size-Exception (#4030, 2026-10-13): 20.48 -> 20.51 KB, measured at
    // 20,497 B against `next` @ 9f4174b6's 20,473 (+24 B; 17 B over the cap;
    // +75 B minified, 72,012 -> 72,087). The shell-end marker is spliced in
    // before `</body>` instead of appended after `</html>`, so a whole
    // document ends with `</html>` again; the cost is the tail search and
    // splice in the marker helper, retained by renderToString. Accepted by
    // the maintainer (2026-10-13). The cap is frozen again at 20.51 KB.
    // Size-Exception (#4043, 2026-10-14): 20.51 -> 20.55 KB, measured at
    // 20,531 B against `next` @ d1cb8013's 20,497 (+34 B; 21 B over the cap;
    // +155 B minified, 72,087 -> 72,242). A hole that escalates inside a
    // server component carries the component's claims arming into its
    // retry, so a boundary outside the component that resumes it still
    // writes handler-position markers (`_s:on:click`); the cost is the arm
    // in `buildAsyncWrap`'s retry wrapper, retained by renderToString.
    // Accepted by the maintainer (2026-10-14), together with #4055's growth
    // under one combined cap of about 20.58 KB: whichever of the two merges
    // second re-measures on top of the first (#4055, below).
    // Size-Exception (#4032, 2026-10-14): 20.51 -> 20.56 KB, measured
    // locally at 20,555 B against `next` @ c8186046's 20,497 (+58 B; 45 B over
    // the cap; +131 B minified, 72,087 -> 72,218). An in-tag hole that
    // escalates drops the `data-lha` its attr capture spliced in, so the
    // resume's own address is the element's only one; the cost is the
    // capture's splice record and the removal written inline at the three
    // escalation sites (a closure in `ssr()` was 10 B smaller but cost ~13%
    // on the link-claim bench, one allocation per template instance),
    // retained by renderToString. Accepted by the maintainer (2026-10-14) as
    // one combined cap with #4043 (+34 B); whichever of the two merges
    // second re-measures and sets the cap. Merged second, on top of #4043:
    // measured at 20,570 B against `next` @ f048691f's 20,531 (+39 B;
    // +131 B minified, 72,242 -> 72,373). The combined cap is frozen at
    // 20.58 KB, as the maintainer accepted.
    path: "../../packages/web/dist/server.js",
    import: "{ renderToString }",
    // Ratchet (2026-10-06, seed, next @ fff1615ee, Size run 37443080193): cap
    // unchanged at 20.42 KB, recorded minified 71,813 B (first record);
    // CI-measured at 20,412 B (71,813 B minified). Lower only: cap at measured
    // + 10 B rounded up to 0.01 KB; recorded minified never raised.
    // Binding slots removed (2026-10-16): 20.58 KB -> 20.51 KB, measured
    // locally (linux) at 20,492 B brotli / 72,065 B minified
    // (-80 B brotli / -316 B minified against the
    // #4120 head's 20,572 / 72,381).
    // Cap at measured + 10 B rounded up to 0.01 KB; recorded minified = measured.
    // Size-Exception (slots in live holes, merged onto the binding-slot removal,
    // 2026-10-17): 20.51 -> 20.55 KB, measured at 20,538 B brotli / 72,150 B
    // minified against this branch's 20,492 / 72,065 (+46 B; +85 B minified).
    // Slot occurrences in a live hole are scoped to the hole (render-id table,
    // per-scope counters), and a re-run sends a record only for a new occurrence
    // or changed args. Cap at measured + 10 B rounded up to 0.01 KB.
    // Ratchet (2026-10-17, binding slots removed, #4124, merged over next @
    // 01270641): 20.65 KB -> 20.59 KB, recorded minified 72,466 -> 72,154 B;
    // measured locally (linux) at 20,573 B (72,154 B minified). Lower only: cap
    // at measured + 10 B rounded up to 0.01 KB; recorded minified never raised.
    // Throwing cleanups no longer abort teardown (#4213, 2026-10-21, over next @ a2a5b6f8): 20.59 KB -> 20.65 KB, recorded minified 72,154 -> 72,189 B (+35 B), measured in CI at 20,632 B brotli. Every onCleanup and effect cleanup runs when one throws; the first error is rethrown by a root's dispose() or at the end of the flush. Size-Exception accepted by the maintainer (2026-10-21). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // seroval 1.7.0 (#4234, 2026-10-23, over next @ b9b6f333): 20.65 KB -> 22.80 KB, recorded minified 72,189 -> 77,473 B (+5,925 B over base), measured in CI at 22,786 B brotli (+2,178 B). The growth is inside seroval 1.7's crossSerializeStream path (its live-stream support); 1.7 is 21-37% faster at serializing. Server-only: client eager chunks are unchanged. Size-Exception accepted by the maintainer (2026-10-23: "only client size really matters"). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // Batch re-record (2026-10-30, over next @ 71a6a75: #4512, #4506, #4509): 22.80 KB -> 22.87 KB, recorded minified 77,473 -> 77,739 B (+266 B), measured at 22,854 B brotli. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-02, over next @ f8080f3, size job 125582643125: #4620, #4621, #4604, #4630): cap unchanged at 22.87 KB, recorded minified 77,739 -> 77,768 B (+29 B), measured at 22,857 B brotli. #4620 and #4621 were accepted by the maintainer; #4604 and #4630 are size-neutral on the gated rows. Re-recorded once after the batch, per the batch process.
    // Batch re-record (2026-11-03, over next @ ccfc7ea, size job 125848841075: #4653, #4655, #4657, #4659): cap unchanged at 22.87 KB, recorded minified 77,768 -> 77,792 B (+24 B), measured at 22,856 B brotli. The growth of #4653, #4655 and #4659 was accepted by the maintainer; #4657 and #4654 are size-neutral on the gated rows. Re-recorded once after the batch, per the batch process.
    // SSR nodes stamped as runtime-made (#4700, 2026-11-06, over next @ 45648f7, size job 128035426016): 22.87 KB -> 22.92 KB, recorded minified 77,792 -> 77,875 B (+83 B), measured in CI at 22,908 B brotli. Every SSR node carries `$: Symbol.for("solid.ssrNode")` and each insert position checks it, so a plain object with a `t` key is data, never markup. Server only: client eager chunks are unchanged. Size-Exception accepted by the maintainer (2026-11-06: "the server size is less important than the performance"). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // Batch re-record (2026-11-08, over next @ 2789ca9, measured locally: #4714, #4711, #4717, #4719, #4720): cap unchanged at 22.92 KB, recorded minified 77,875 -> 77,888 B (+13 B), measured at 22,903 B brotli. A frozen floor, Size-Exception in this PR's body. Re-recorded once after the batch, per the batch process.
    // seroval 1.8 (#4909, 2026-11-16, over next @ ba3ec25, size job of #4909): 22.92 KB -> 23.47 KB, recorded minified 77,888 -> 79,975 B (+2,087 B), measured in CI at 23,451 B brotli (+531 B). The growth is inside seroval 1.8 and seroval-plugins 1.8. Server only: client eager chunks are unchanged (the lazy decode.js grows 7.09 -> 7.41 KB). Size-Exception accepted by the maintainer (2026-11-16: "Server size growth is fine"). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    // Batch re-record (2026-11-16, over next @ f57cc89, Size run 43933689471: #4930, #4933, #4934, #4942, #4943, #4944, #4945, #4946, #4947, #4948): 23.47 KB -> 23.62 KB, recorded minified 79,975 -> 80,405 B (+430 B), measured in CI at 23,604 B brotli. A frozen floor, Size-Exception in this PR: #4947 (#4938) puts the Cache-Control directive parser on the render path so a shared-cacheable document carries no trace ("Server growth is ok", maintainer, 2026-11-16). Each fix was accepted by the maintainer (2026-11-16). Cap at measured + 10 B rounded up to 0.01 KB, never lowered here; recorded minified = measured.
    // Entry assets as a `Link` header (#5230, 2026-11-28, over main @ 8fa0476, measured locally): 23.62 KB -> 23.81 KB, recorded minified 80,405 -> 80,953 B (+511 B over base), measured at 23,791 B brotli (+195 B). A render under a request event adds the client entry's scripts and stylesheets to the response as one `Link` preload header, so hosts that build 103 Early Hints from `Link` headers (Cloudflare) can start them before the page arrives. Server only: client eager chunks are unchanged. Size-Exception accepted by the maintainer (2026-11-28, "Go"; core is the home for it). Cap at measured + 10 B rounded up to 0.01 KB, never lowered; recorded minified = measured.
    limit: floorCaps["server: renderToString (the server-render floor)"],
    capMinified: floorMinified["server: renderToString (the server-render floor)"],
    alias: serverAlias,
    platform: "node",
    conditions: serverConditions
  }
];
