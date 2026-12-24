# Server Components: The Derivation

**Status:** Accepted design basis for the post-`0.50.0-next.35` architecture pass.
**Audience:** anyone changing `frame-client.js`, `frame-transport.js`, `frame-sink.js`, the
document inline scripts in `server.js`, or Solid's frames integration
(`@solidjs/web/frames`, `solid-js` hydration).
**Relationship to other docs:** [`server-components.md`](server-components.md) is the
usage-first spec, [`frame-streams-rfc.md`](frame-streams-rfc.md) is the wire format.
This document sits underneath both: it states the axioms the system is derived from,
maps every existing mechanism to the axiom it serves (or marks it compensatory), and
records the decisions of the first-principles pass. Where this document and the older
docs disagree, this document wins and the others get revised.

---

## 1. Why this document exists

The feature was specified by invariants (single-copy, hydrate-once, per-args identity,
state survival) but *implemented* by accretion: each bug got a locally-correct fix, and
several fixes created the conditions for the next bug. Three seams paid interest
repeatedly:

- **Reveal/claim ownership** needed fixes three rounds running — solidjs/solid#2964
  (late-settling boundary never mounts), then the reveal-policy rework (`_$HY.f`),
  then solidjs/solid#2967 (the rework changed what `_$HY.done` means, breaking
  `documentStreaming()`; plus a claim scope severing slot reactivity). Each fix was
  correct and each spawned the next, because *two* runtimes (document hydration and
  the frame client) own the same placeholder vocabulary.
- **Record shape per transport** produced the #547 cluster (`#refArgsUnchanged`, the
  `ctx.adopted` fork, `hy.r` absorption) and then solidjs/solid#2968 (adopt-time slot
  sync can run before its record is resolvable, misclassifying an invoked slot as
  argless content).
- **Boundary identity straddling cache and call site** produced the hover-preload
  morph bug, the sidebar-collapse bug, solidjs/solid#2965 (fast navigation permanently
  showing the wrong route), and the machinery stack that fixed them: call-site
  handoff, `forwards`, `rebind`, retention snapshots, live slot props, and the
  "preloads never hand off" rule.

Meanwhile the client surface reached ~3,400 lines / 8.5 KB min+gzip and the CI size
ceiling was ratcheted upward nearly every round. Ratcheting a guard to match actuals
is the guard failing.

The async work in Solid 2.0 established the antidote: state the axioms, derive the
mechanism set from them, and delete everything that exists only to compensate for a
mechanism that shouldn't exist. This is that pass for server components.

---

## 2. Axioms

Everything below is derived from one equivalence, seven statements, and one liveness
rule. A mechanism that cannot cite an axiom is a bug in the architecture even if it
fixes a bug in the behavior. **And (2026-10-05): a mechanism that cites only A3–A7
for something the hold model already decides is likewise a bug — cite the L2 rule.**
A1–A7 are SC-internal; each one is the SC *form* of a rule Solid 2 already has
(named per axiom below), and a mechanism that satisfies the SC form while
duplicating what the core rule already provides — a second version space, a second
gate, a second "done" — has cited the wrong document.

- **A0 — Equivalence** (maintainer, 2026-10-05). *"SCs are no different than other
  rendered data."* *"Hydration ending follows non-SC Solid 2."* *"SCs participate in
  `<Loading>` until their first flush the same way, and can have their own internal
  loading states the client doesn't care about."* A server component's output —
  frame markup, records, traces — is async rendered data, and
  [`packages/signals/docs/SPEC-ASYNC-SEMANTICS.md`](../../packages/signals/docs/SPEC-ASYNC-SEMANTICS.md)
  (the L2 hold model: rulings 1–9 and the A-rules) is the governing document for
  anything async in this layer, with `documentation/solid-2.0/05-async-data.md` for
  the `<Loading>` rules and `solid-js` hydration for "done": **the frames layer adds
  a transport, never a second model.** Outward, a frame is one async value — the
  enclosing `<Loading>` and hydration-done wait for its first flush, a refetch or
  switch is a new question under the supersession rules; inward, its server
  boundaries are the server's — markup the client renders and tracks nothing of.
  Applied to the frames client, ruling by ruling, in
  [`frames-rulings.md`](frames-rulings.md) ("Principle"), which marks every ruling
  `Restates: <core rule>` or `Frames-specific: <transport property>`.
- **A1 — Single-copy.** Server content travels exactly once: as HTML if it is
  markup, as a data record if the client needs the value. Never both. (At t = 0,
  values recoverable from the rendered page are recovered, not re-sent.)
  *Transport-specific* — a property of the wire; no core analogue, nothing to
  restate.
- **A2 — Hydrate once.** Client components hydrate at t = 0 and never again. After
  boot the server never renders a client component; post-load responses carry server
  content and slot records only.
  *SC form of* the non-SC hydration rule — hydration is the one-time adoption of the
  document, finished when `_pendingBoundaries` reaches zero (`hydration.ts`
  `checkHydrationComplete`); a frame's hold on that is a pending boundary like any
  other, not a second end (A0; `frames-rulings.md` 3.1, ruled).
- **A3 — Addresses key content, not mounts.** Every byte the server produces belongs
  to a `(function, arguments)` address. Arrival — any transport: preload, refetch,
  single-flight region, document inline — *only writes the address's store*. There is
  no code path from arrival to DOM.
  *SC form of* supersession / provenance — L2 ruling 5 and A18: an address is a
  source, a response is a flight answering one question on it, and an older
  question's landing is not the answer. "Only writes the store" is "a landing
  replaces the value; readers pull."
- **A4 — Sites own mounts.** A consumption site owns one mounted frame, bound to one
  address at a time. DOM changes are pulls: the bound address's store advanced a
  version, or the site rebound to a different address. Binding follows the site's own
  reactive expression, nothing else.
  *SC form of* latest-wins — L2 ruling 1 / A15 / A30: the mount reads the source's
  current value; a rebind is a new read, and the version it sees is the one the hold
  model says is current, not a frame-side counter.
- **A5 — One record shape.** A slot/region record has one meaning and one
  availability point on every transport. The t = 0 document emits the same records a
  stream would; a consumer never branches on "how did this arrive."
  *Transport-specific* — the wire's own uniformity rule; its core echo is only that
  `ssrSource` adoption (`05-async-data.md`) treats a serialized value and a streamed
  one as the same value.
- **A6 — One reveal owner.** A pending placeholder has exactly one owner: the frame
  store/flush model. The document is the t = 0 frame (id `""`), not a parallel
  system with its own policy.
  *SC form of* the one-frame concept — L2 ruling 1 and A15 ("one reveal"): a flush is
  one landing, and a landing has one owner. DR-4 is this axiom applied to the
  document.
- **A7 — Identity-first matching.** Occurrence identity is frame-wide. Reconciliation
  matches client-owned ranges by identity first and position second; a live range is
  *never* detached because of where it sat.
  *Transport-specific* — a morph rule for server-produced markup around client-owned
  ranges; the core has no reconciliation of foreign markup to restate.
- **L1 — Liveness.** Every pending state resolves to exactly one of: content, error,
  or detectable truncation. Nothing pends silently forever. (This is the axiom
  solidjs/solid#2958 showed was missing: a truncated stream must be observable, and
  the `_$HY.fe` seam it relies on must actually exist.)
  *SC form of* A19 / A27 liveness — a hold that can never land is a bug, not a
  state; an unreachable source settles as an error (A5 for the escaping case).
  Truncation is the transport's way of making the source unreachable *observably*.

A1, A2 are unchanged from the shipped design and have never been the source of a bug
class. A3–A7 and L1 are the corrective ones. A0 is the one the maintainer had stated
and this document had not caught: the axioms above were written SC-internally, so a
mechanism could satisfy A3 or A6 to the letter while building a second copy of what
the hold model already provides — see §4's 2026-10-05 note.

### The derived data flow

```
  preload ──────┐
  refetch ──────┤ writes                    pulls (bound address, version)
  single-flight ├──────► store[(fn, args)] ◄──────── mounted frame ──── site
  t=0 document ─┘                                        (one per site)
```

Preload isolation, retention, and "morph on refetch" stop being rules anyone
maintains; they are unrepresentable-failure consequences of A3/A4:

- A hover-preload for `getNote(2)` writes `store[getNote,2]`. The viewer is bound to
  `store[getNote,1]`. Nothing observes the write. (The hover-morph bug cannot be
  expressed.)
- Navigating rebinds the site's frame from address 1 to address 2 — the same morph
  path as a version update on a bound address. If `store[2]` is warm, the morph is
  synchronous: that *is* retention, with no snapshot mechanism.
- A refetch of the bound address advances its store version; the frame pulls and
  morphs. Client-owned ranges survive by A7.

---

## 3. Decision records

### DR-1: The identity split (supersedes "boundary identity is the call", contract §3)

**Shipped design:** the `(function, args)` address keys *everything* — the component
identity `dynamic` sees, the DOM boundary element, and the content store. Every args
change is therefore a component swap, which is a remount — so the design immediately
needed machinery to undo the remount for live sites: `COMPONENT_HANDOFF` (a brand the
new component uses to steal the old component's live mount), the path-compressed
`forwards` map, `FrameImpl.rebind` (change a live frame's id without teardown),
retention snapshots (a departing boundary stashes `{version, records}`), and an
explicit rule that preloads never trigger handoff. That stack is where the
hover-preload bug, the sidebar-collapse bug, and solidjs/solid#2965 lived.

**Previously rejected design (for the record):** one boundary per call *site*,
owner-captured, morphing across argument changes — with the *cache* keyed by site.
Rejected correctly: a fresh per-args cache hit could resolve a component that was
mounted showing different arguments' content. That failure was a cache-honesty
violation.

**Adopted design:** split the two roles the address was playing.

- The **store** is keyed per-address (cache-honest; 1:1 with a data layer's per-args
  cache entries by construction — the half of the shipped design that was right).
- The **mount** is keyed per-site. The component `dynamic` resolves is stable per
  *function*; args changes at a live site deliver a new binding to the same instance
  ("same component, new props" — the semantics compiled components already have),
  and the instance's frame rebinds its pull to the new address's store.

The rejected design's failure mode is unrepresentable here: a cache hit fills a
per-args store; a mount bound to a different address never observes it. The shipped
design's machinery is unnecessary here: there is no component swap to undo, so
handoff, forwards, rebind-by-id, retention snapshots, and the preload rule all
delete. What remains is the one genuinely-needed mechanism the patches were
approximating: a "new binding into the same live instance" delivery path — the same
shape `liveSlotProps` already has one level down, now applied at the boundary level
where it belongs.

State semantics are preserved exactly: slot occurrences whose ids persist across a
rebind keep their client state (what the collapse-bug fix was reaching for);
occurrences that disappear unmount (per-call state does not bleed across calls);
teardown is still disposal, never a version bump.

### DR-2: Async values at the slot border

**Where a read renders determines where it suspends.** A read rendered into
*markup* suspends on the server, into the fragment model — `Loading`,
placeholders, deferred reveals — because that is where a placeholder exists
by construction (DR-3). A read crossing as a *slot arg* never suspends the
server: the stream, the record, and every sibling arg ship immediately, and a
value that isn't ready yet crosses *as* pending. Suspension for data is
**client-side, at the consumption read** — a prop read through the live-props
proxy follows the normal async read path into the reading component's own
nearest `Loading`, exactly as a promise prop behaves between two client
components. Initial SSR's shape, applied to data: emit now, settle later,
reveal at the read site.

"Nearest `Loading`" is a **border-blind search**, and that is what makes the
no-boundary case already solved rather than a new hole. The frames client
reconstructs a client `Loading` at the seam of every server `<Loading>` it
reveals (`revealSeam`), precisely so a client fill that suspends top-level
without a boundary of its own defers to the *server's* boundary. The first
design deferred such fills to the parent *client* boundary outside the slot
instead, and was walked back: that boundary has already latched by reveal
time, so the suspension either re-collapses settled UI around the slot or
orphans entirely, and it answers with the wrong fallback — the server
already rendered the fallback for exactly this footprint, so the client
must hold *that*, at *that* granularity. (Pinned: the seam test asserts the
segment fallback holds while the outer fallback must **not** re-engage;
`boundaryScope` guards the ownership half — re-parenting a fill to the
frame's outer owner would let it escape the seam boundary that exists to
cover it.) A pending slot arg read at mount is just one more way top-level
suspension arises, and it escalates by the same path: the author's server
`Loading` covers unboundaried pending *data* exactly as it covers
unboundaried fill *markup*. One boundary tree spans both owners; what
differs across the border is who rendered the fallback, not where suspension
resolves. DR-2 completes the picture that seam decision started — together
they mean an author places boundaries by UX intent alone, never by which
side a value happens to arrive from.

**Data args are live bindings for the response window.** No node kind is
special: from the graph's perspective an expression, a sync memo, an async
memo, and a projection are all equally downstream of sources, so the border
must not draw a liveness cliff between them. (An earlier draft's "only
self-driving primitives stream" drew exactly that cliff — it described the
server implementation's shape, not the model's, and is superseded.) The
mechanism buys graph-consistent behavior without building a dependency graph
into SSR mode:

- At record emission, each arg getter becomes an open **binding** —
  `(record, arg, getter, last emitted state)`. Nothing holds; the record
  ships with its mix of settled values and pending marks. The server side is
  a binding ledger, not a boundary — the suspense boundary is the client
  component's own `Loading` at the prop read.
- The server has exactly one kind of update event: a **commit** — a generator
  yields, a promise settles — already funneled through the settlement choke
  points. Each commit bumps a global **epoch** and triggers one
  equality-gated re-evaluation sweep over the open bindings; changed values
  re-emit as ordinary live-props record updates. Between commits nothing
  runs: correctness by re-evaluation instead of by tracking, over the
  dumbest possible topology (sources → all bindings) — the right trade at
  SSR scale, where response windows are short, commits few, getters cheap.
- Server memos cache **per epoch** (one integer compare at pull; no
  subscriptions), so derivations recompute lazily when a sweep pulls them.
  Memos are pure by contract; re-running per epoch is the client contract
  applied to the server.
- **Lifecycle:** a binding opens at emission, updates on commits, and closes
  at response completion or region teardown. Completion latches the last
  value as final — principled, not truncation: the request-scoped graph is
  disposed, so its last value *is* its final value. A binding that never
  successfully evaluated **rejects** with a diagnosable error (the fragment
  ledger's truncation pattern), so a client `Loading` errors instead of
  hanging. Cross-request updates are owned by re-invocation (invalidate →
  the address re-streams → live props update the mounted instance).
  Unmounting the frame aborts the in-flight response, which disposes the
  sources — no new teardown protocol.
- Implementation notes settled in review: equality gating is *reference*
  equality (a getter minting a fresh object re-emits per commit — exactly
  what the client graph does with that getter; structural comparison would
  be a silent divergence); sweeps coalesce per flush (a burst of yields in
  one tick is one sweep, at most one emission per binding); a binding that
  emitted and later throws not-ready re-enters pending as
  pending-with-previous-value — the client async source already models
  latest-vs-suspend; bindings ride the sink's existing response-window
  context (it already holds projection taps and deferred holes), and a
  superseded region closes its bindings mid-response.

Classification (by the value's nature, before resolution — DR-3) decides each
binding's **wire shape**, never its liveness:

1. **Plain values** — including the results of expressions
   (`value={proj.a + 1}`) and sync memos: the value itself; re-emissions
   replace it, latest-wins. Pending-at-first-evaluation ships as a pending
   async value and resolves on a later sweep.

2. **Async values passed whole** (promises, async iterables, async memos):
   a pending record streams on, resolutions/yields ride later data chunks
   (seroval's streaming serialization is already this shape). Revives as a
   client **async source**; reads suspend at consumption. The receiving side
   already exists (the signal-backed live-props proxy plus the async read
   path) — this tier ships first.

3. **Containers passed whole** (projections and stores, or *parts* of them)
   cross as their **bounded async trace**: one snapshot, then patch batches,
   for as long as the response is open. Committed work, not demand-gated —
   solidjs/solid#2966's repro *is* this crossing.
   - *Why a trace and not a channel:* the server graph is request-scoped, so
     a reactive value's entire observable life fits inside the response
     window; a channel bounded by the response IS streaming serialization,
     and one that outlives it would require server sessions this
     architecture does not have. The binding lifecycle above applies
     unchanged — settle-at-completion, re-invocation for cross-request
     updates, abort-on-unmount.
   - *Why patches and not snapshots:* seroval dedupe is identity-keyed and
     in-place mutation keeps identity while changing content, so
     snapshot-per-frame back-references pin *stale* serializations.
     Immutable updates make snapshots cheap; in-place updates make patches
     cheap — Solid chose in-place, so the aligned wire format is the
     mutation log, which is also the single-copy answer: snapshot once,
     deltas after.
   - *The producer already ships:* projection hydration wraps the draft in a
     `PatchOp`-recording deep proxy (set/delete/array-splice ops by
     root-relative path) and serializes a tapped async iterable — one full
     snapshot, then `patches.splice(0)` per yield — consumed by
     `applyPatches`. It doesn't fire at this border only because its gate is
     the hydration-owner record path (`ctx.serialize(owner.id, …)`), which
     `NoHydration` — where server components render — correctly blocks.
   - *Hydration's trace, the frame store's envelope:* the trace is reused;
     hydration's transport identity is not. At the border it is addressed as
     `(occurrence, arg)` inside the slot record — a capability of the
     record, not a registry entry — version-gated by the store's existing
     discipline (a superseding stream's arrival means the old version's
     pending patch batches are *dropped*, never applied), and lifetime-bound
     to region teardown. The snapshot serializes through seroval directly
     (hydration's JSON-clone freeze would sever shared references within a
     record).
   - *The receiver is minted:* unlike hydration — where the client's own
     `createProjection` call is the patch target because the same component
     code runs on both sides — no user code runs on the client here, so the
     frames integration mints the counterpart: `createStore(snapshot)`
     pumped by `applyPatches`, handed to the live-props read. Fine-grained
     client reads work because it *is* a store.
   - *Parts ship as what you pass.* A nested node of a projection is itself
     a store proxy, so classification sees it; the unit that crosses is the
     passed subtree, never its root — the wire is an exposure contract
     (`{ first: state.items[0] }` must not leak siblings/ancestors), which
     rules out the hydration-equivalent root-reference design despite its
     free aliasing. Each arg gets a server-side filtered/rebased view of the
     one root-relative trace: ops strictly below the arg's path strip the
     prefix; an op at or above it projects the new value down as a sub-store
     root replacement (`[[], v]`); ops elsewhere are dropped *before* the
     wire. A part whose ancestor is deleted settles at its final projection.
     Overlapping parts are independent containers — share identity by
     passing the common ancestor once (also the cheaper wire).
   - *"Serialize what is read" holds at the author's granularity:* the
     client's reads happen after the server is gone, so narrowing to them is
     impossible without SSR-ing the client component or a demand-fetch
     waterfall against a disposed source. The projection (or passed part)
     is the author-declared read set and snapshot+deltas its minimal
     encoding — "ship less" = "project less," and passing a part is
     projecting less ad hoc. Single-copy is preserved because the record is
     the only copy when the client is the only consumer; render-AND-pass
     duplication is the authored, bounded concession DR-3 rule 2 names.
   - ***Build record (2026-08-10).*** Shipped as designed. The identity
     rationale that settled the wire format, recorded: granular patches
     carry **framework-owned identity** (root-relative paths recorded at
     write time by the producer's own proxy — never computed by diffing),
     which is what rules out the snapshot-plus-reconcile alternative:
     reconciliation needs domain keys the framework cannot assume, while
     the mutation log needs none. The letter was refined in four places
     the build discovered:
     - *The trace is multi-consumer.* Hydration's single-consumer tap became
       a shared pump: one source iterator drives an append-only patch log,
       and every `subscribe()` (hydration resume, each slot crossing) replays
       from its own cursor — snapshots captured only at stable points (no
       in-flight `next()`), so undrained writes can't double-apply.
     - *The receiver is a minted projection, not a bare store.* The client
       materializes the trace through `createProjection` under its own root:
       the container REFERENCE is available synchronously, reads INTO it
       suspend until the snapshot (the fill's own `<Loading>` covers them,
       same contract as the value tier), patch batches apply through
       `applyPatches`, and the result is readonly — writes stay
       producer-owned by construction.
     - *The envelope.* Seroval's own classification runs before plugin
       tests — it reads `.constructor` (detonating a pending proxy) and
       claims arrays outright — so raw containers can't be intercepted
       reliably. The sink swaps each traced container, at any depth of an
       argument, for a module-private `{ [TRACE] }` envelope (copy-on-write
       walk) and the plugin matches THAT. On the document face the record
       carries a `{ $tr, $ta }` marker literal instead, revived at arg-read
       and memoized per trace — one live container, however many references.
     - *Classification is trap-safe on BOTH faces, containers first.* The
       server probes by WeakMap (`isContainerTraced`) before any content or
       async probe; the client mirrors it by WeakSet
       (`isMaterializedContainer`) in the props proxy and the record-dedupe
       compare — where containers compare by identity only (same
       materialized instance adopts silently; a re-serialized trace is a new
       generation, a live-props change). The matrix surfaced this as a real
       gap: `.then` probes and serialization compares detonate pending
       containers.

     Scope lines, recorded: this round crosses **whole containers**
     (settled plain stores still ship as plain data — the trace registry
     only claims async projections). *Parts* (nested-node exposure with
     filtered/rebased traces, above) and *case 4* (async at container
     paths) remain the designed extensions; a part of a PENDING projection
     is not yet classifiable and must not be passed. And the write
     discipline stands as documented but **unenforced**: raw reactive
     writes during server render are wrong for ordinary SSR already
     (the markup may have flushed); enforcement is parked with case 4's
     diagnostics, not a Stage 5 deliverable.

4. **Async at container paths** (promises/pending nodes stored IN a
   projection): two clocks interleave at one path — the mutation log (a path
   may be reassigned before its promise settles; a superseded settlement must
   lose, so per-path latest-wins sequencing) and the settlement events
   ("pending" is a node state, not a value: minted-store reads of such paths
   must suspend through the async read path, and the sink must serialize from
   the raw target so a pending node cannot suspend the serializer). Excluded
   from the first container round with a diagnosable error naming the path;
   the sequencing discipline is designed into the container spec so this is
   an extension, not a retrofit.

5. **The serializer never crashes.** An unserializable value is a diagnosable
   error naming the slot and the type, not `Seroval Error (step: 1)`
   (solidjs/solid#2966's presenting symptom). With cases 1–3 unwrapping
   reactive values into their traces, this remains only as the guard for
   genuinely unserializable *outputs*.

Rejected alternatives, for the record: **holding** (deferring the slot record,
or the stream, on one arg — coarse, and contradicts case 1's granularity);
**resolving passed primitives server-side to dead values** (two suspension
sites for one kind of data, and updates the source produces later in the
response would be dropped); **write-once expressions** (settle at first
successful evaluation, then latch — a liveness cliff between `value={memo()}`
and `value={memo}` that no client border has; superseded by response-window
bindings); **persistent channels** (duplicate re-invocation with worse
lifetime semantics); **snapshot-per-frame dedupe** (stale back-references,
above). Server-content async (`<Loading>` inside server JSX)
is a different async and keeps the fragment model wholesale: one is markup the
server owns, the other is data the client owns.

**Status — the value tier (case 2) is implemented** (`dr2-value-tier`
branches, dom-expressions + solid, verified end-to-end in the chat example):

- *Server:* the record never waits — promises and async iterables serialize
  through the codec as pending data refs (seroval streams resolutions/yields);
  a not-ready thunk ships via retry-until-settled and rejections ride the data
  channel, never the stream face.
- *Client:* the slot-props proxy routes an async-valued prop through a lazy
  async memo under the occurrence's owner, so the read suspends into the
  covering boundary and, for iterables, IS the latest yield thereafter. Fresh
  call-driven mounts shell-gate (the covering `Loading` holds until the
  frame's first apply — content or error), giving a t=0 fill's pending arg
  read its boundary.
- *Typing:* `Slot<P>` deliberately keeps the fill's props settled;
  `asyncArg<T>(...): T` is the identity that types the async value at the
  border (widening `Slot`'s parameter would leak async unions into every
  fill's contextual typing).
- *Found under it:* signals' iterate loop assumed protocol-strict iterators;
  seroval's deserialized streams return buffered steps as bare
  `IteratorResult`s, which crashed the graph — fixed on `next` with
  `for await` assimilation semantics (plus the latent post-gap sync-settle
  drop). The value tier's consumption path depends on that fix.

**Status — the document face (t=0) has the value tier.** Everything
above was built call-driven-first; `createDocumentSlotProps` (the t=0
face, where the *server* is the consumer and the fill renders inline into
the document) predates DR-2, so its behavior was probed empirically and
then completed (`document-face-arg-tiers.spec.tsx`, solid-web server
suite; the shim-backed twins in the runtime's own
`frame-server-component.spec.js`):

- **Not-ready args were already handled — coarsely.** A thunk/getter
  throwing not-ready at the unwrap, or an eager call suspending in the
  component's render, propagates into the server component's own
  `<Loading>`: the section defers as a fragment and the retry delivers
  the settled value in markup. This is the "holding" alternative DR-2
  rejected for the stream face's granularity — the whole section holds
  instead of pending marks per arg — but at t=0 it is functional,
  orphan-free, and consistent with "markup is the snapshot." (One
  artifact: the retry re-invokes the slot, so the occurrence renumbers —
  markers and record stay consistent with each other.) Pinned as passing.
- **Async values passed whole now suspend at the inline read.** The
  document face wraps them in a full async-aware memo (rxcore's
  `ssrAsyncValue`, implemented over the reactive core's server memo): the
  read throws not-ready into the engine's hole machinery — the covering
  boundary holds, the re-pull delivers the settled value in markup — and
  since the throw happens in the *fill's own* template hole, the holding
  is finer than the thunk case's whole-section defer. The record is
  untouched: the async value itself still ships there, its resolution
  streaming through the document's data scripts, so page markup and the
  adopted client's read now agree (previously the markup shipped an
  empty hole over a raw promise read — a hydration mismatch).
- **Async iterables tap their first yield** — one source, every reader:
  the inline read settles on the first yield (markup is the V1 snapshot;
  later yields are the adopted client's story, per §10 of
  generator-only-model.md) and the record ships the complete sequence.
  Both are SEATS on the runtime's shared multicast of the source
  (`shareAsyncIterable`, solid-js/server: one pump, a log trimmed to the
  slowest open seat, the last seat out closes the source) — the same seat
  the server component's own memo over that source takes, and the same one
  the border walk (`toBorderForm`) hands the serializer for an iterable
  nested anywhere in a memo's answer or a slot arg. A generator yields to
  one reader; under a render the serializer is rarely the only one, so
  every read the runtime makes goes through a seat. (Superseded: the
  first build's per-site replay wrapper — one cursor handed between two
  consumers — which left a third reader splitting the yields.) This is the
  first-value lock's semantics arrived at from the transport side.

Mode invariance holds at the border: the same authored crossing behaves
identically whether the mount is call-driven or the initial document.
The Case 1 ledger still does not run on the document sink — deliberate
("the document is a snapshot"; within-response liveness is exclusively
the frame render's story) — and the matrix's document-adoption suite now
carries the arg-tier rows on both halves (the inline server render and
the adopted client's record read).

**Status — case 1 (expression bindings) is implemented**
(`dr2-expression-bindings` branches, stacked on the value tier, verified
end-to-end through Solid's SSR compile). The watched tier is live: `<props.slot
thing={thing()} />` — the compiled getter, the common authored form — now
re-evaluates at every commit the response observes and re-emits the
occurrence's record when the value changed, for the response window. What
shipped, against the design above:

- *The ledger rides the sink*, as designed: bindings open after the
  occurrence's record emits, for every re-runnable arg that classified as
  data — compiled getters (captured from the property DESCRIPTOR, which also
  fixed a latent crash: a not-ready getter re-thrown from the classifier's
  catch killed the stream), author thunks, memos passed whole. Eagerly
  evaluated call-expression args (`props.slot({ thing: thing() })`) stay
  write-once — JS evaluated them before the border, same as any client call.
- *The commit funnel needs no dependency graph*, as designed, but its choke
  points are two, not one: settlements the sink already SEES (a data flush —
  a serialized promise resolving, an iterator yielding; a fragment
  resolving; a pending arg's retry succeeding) schedule the sweep directly,
  and settlements a server-owned render makes INVISIBLE (noHydrate
  serializes nothing — the HTML is the data) reach it through a `ctx.commit`
  hook the frame render installs and the reactive core pokes at its settle
  sites. Sweeps coalesce per microtask, bump the epoch once per batch, and
  are gated per binding: a plain object or array built at each read by its
  contents, an object the app holds by reference. Refs MINTED by sweeps are
  excluded from the funnel, so a getter returning a fresh class instance
  re-emits at most once per real commit instead of looping the response.
- *Server memos cache per epoch*, as designed, with one precision the design
  glossed: epoch recompute applies to **sync-valued** computes only (the
  sync memo path and full memos whose last result was plain). Async memo
  values advance through their own settle machinery — re-running them would
  mint new promises/iterators. Iterator memos get their liveness from a
  **ledger-gated pump**: in a server-owned render nothing consumes the
  iterator past the first value (there is no serialization tap), so when —
  and only when — `ctx.commit` exists, the core keeps pulling, advancing the
  memo's value and committing per yield. The pump never HOLDS the response;
  completion latches the last yielded value.
- *Document SSR keeps the first-value lock, deliberately.* The tapped
  (hydration-serialized) iterator path still never advances the memo's
  value: markup rendered from V1 must keep reading V1 or a mid-stream
  boundary retry bakes V2 into HTML the client claims against V1's replay.
  Within-response liveness is exclusively the frame render's story, where no
  hydration claim exists. This is the one place case 1 is narrower than "no
  liveness cliff anywhere": the cliff at t=0 document SSR is hydration's
  consistency requirement, not a missing engine.
- *Re-emission is wire-only, as predicted:* re-emitted records ride the
  existing slot-record protocol (changed scalars inline; changed objects
  under write-once VERSIONED refs, `arg:<occ>:<key>@<n>`), the client's
  live-props path applies them, and the value-tier async wrap already reads
  a re-shipped pending ref as suspend-with-latest — settled → not-ready
  re-enters pending-with-previous exactly as specified. The end-of-response
  latch runs one final synchronous sweep once every write has settled and
  while the serializer still takes more, so a commit in the last flush still
  ships, its objects included.
- *Two lifecycle edges intentionally deferred:* a superseded region does not
  yet close its bindings mid-response (the enclosing response's sweeps just
  find them equality-stable), and a never-successful binding HOLDS
  completion through its serialized pending ref (the value tier's existing
  semantics) rather than rejecting at truncation — the diagnosable-reject
  pattern remains the design for abort/timeout handling when that lands.

Case 3 (container traces) is built — whole containers on both faces, per
its build record above. Case 4 (async at container paths) and the parts
extension remain design-settled, not yet implemented; case 5's
diagnosable-error guard exists for function args and unserializable
outputs at the record path.

The load-bearing distinction the value tier left ("live = self-announcing,
latched = watched") is retired: watched values — memo reads, expression
evaluation, state mutated by async settles — are live within the response
window through the ledger, which was the missing engine. Async memos are now
fully in the shipped column: whole or evaluated, first success ships and
later commits re-emit. What remains latched is only what the design says
must latch: values crossing at t=0 document SSR (hydration's first-value
lock — since upgraded by Stage 4's `sc:live` channel, which makes the
document face live within its own response window; see §9) and anything
after the response window closes (cross-request updates are
re-invocation's, by architecture).

**Ratified: liveness is exclusive to the slot border — markup holes settle
once.** *[Superseded 2026-08-07 by the reactive pole (§9): live markup
holes generalize the ledger to insert positions, built as Stage 3
(call-driven) and Stage 4 (t=0). What survives of this record is its
boundary conditions — the explicit-authoring concern is answered by holes
being commit-driven and impurity-gated rather than implicit re-renders,
and the "value at render time" / document first-value-lock analysis below
carried forward into Stage 3/4's latch semantics.]* `<p>{iterMemo()}</p>`
in server component markup renders the value
the hole resolved with and never retro-updates; only slot args get the
ledger. The line is ownership, not implementation budget: a slot arg crosses
into the client's LIVE reactive graph — something exists on the other side
to apply an update, and re-emitting a record is a value update. A flushed
markup hole has no live consumer; "updating" it means re-rendering and
re-shipping markup, which is not an update but a NEW RENDER — and markup
that advances is deliberately an explicit authoring form (the
progressive-emission proposal's generator components, one snapshot per
yield), never an implicit property of reading an async value in JSX.
Implicit markup liveness would hold responses open and re-ship HTML without
any author intent visible in the code. The author story has no dead ends:
ticking *data* passes the async value through a slot arg to a client fill;
ticking *markup* is a generator component. One precision: within a frame
response "first value" means **value at render time** — a fragment that
renders late reads the memo's then-current value (the pump may have advanced
it), which is client time-semantics (a later render reads later state).
Document SSR alone pins the strict first value, because hydration's replay
starts at V1 and the claimed markup must agree. Two consumers, two
consistency contracts, each matching what is alive on the other end.

### DR-3: Classification precedes resolution (template detection stays tractable)

Two rules keep the sink's content-vs-data decision and reverse templating decidable:

1. **Async slot args are data-only.** The wire shape — an HTML placeholder in the
   stream vs. a data chunk — is fixed at markup-emission time; a placeholder cannot
   be inserted retroactively after surrounding markup has flushed. Therefore a value
   that cannot be classified synchronously is data by definition: async slot args
   must resolve to serializable values, never JSX. Async *server content* goes
   through `Loading`/fragments, where the placeholder exists by construction.
   (Function-valued args keep the existing "resolve, then classify" treatment — they
   *can* be resolved synchronously.)
2. **Async args are never reverse-templatable.** Rendered markup shows a settled
   value; the async wrapper type (`Promise`? projection? plain value?) is not
   recoverable from content. Async args always ship as typed records. This is a
   bounded single-copy concession (the settled value may appear in both markup and
   record when the wrapper's value is displayed), accepted because inferring wrapper
   types from markup is precisely the kind of guessing this pass exists to remove.

### DR-4: The document is the t = 0 frame (one reveal owner)

The document inline scripts (`$df`, `$dfl`, `$dfs`/`$dfc`, the deferred/held queues)
and the frame client (`#segmentReady`/`#revealSegment`/style gating) are two
implementations of one concept: *a keyed pending segment with prerequisites,
revealed when ready*. The dual ownership is what made "who may swap this
placeholder after hydration is done" unanswerable — #2964, the `_$HY.f` policy
patch, and #2967's `documentStreaming()` breakage are all this seam.

Adopted: **one buffer, one consumer.** The inline bootstrap stays a dumb recorder
(tiny, no policy): fragment arrivals, style counts, and data records go into the
buffer exactly as they do today. The frames store/flush model becomes the *only*
consumer: at runtime boot, document state drains into frame `""`'s store, and every
reveal — document fragment or frame segment — is the same readiness predicate
(content present + structural prerequisite + declared deps + style gate) evaluated
by the same flush. Boundary claims are store reads by the owning boundary, not a
side-channel policy negotiated between two runtimes. `_$HY.done`, the fragment-claim
registry, the held-fragment replay, and `boundaryMayArrive`-style heuristics all
dissolve: "may this swap apply" becomes "is this write's owner bound," the same
question every other store write answers.

**Stage 3 refinement — the buffer is a ledger, not a frame instance.** Two
constraints sharpen the implementation without weakening the axiom. First, the
0 B non-consumer budget (§6): plain streaming apps use document fragments
without importing frames, so the one consumer for *document* fragments must
live in the hydration runtime, not the frames bundle — frame segments keep
`#revealSegment` for frame transports (disjoint content, same model). Second,
the record set that answers "what may the document still deliver?" already
mostly exists: the serializer's `<id>_fr` writes are the DECLARATIONS, seroval's
`.s` status marks are SETTLEMENT, and one added inline mark (`_$HY.v[id] = 1`
in `$dfr`, recording — not policy) is REVEAL, valid across the pre-boot window.
The hydration runtime owns the ledger (declared → settled → revealed, plus its
post-boot claimed/held policy state) and publishes it as `_$HY.fr`
(`{ pending, subscribe }`): the frames client's document adoption reads
"may a boundary still arrive" and learns of reveals from the ledger — the
`pl-*` document scans and the `_$HY.fe` monkey-patch delete. One scoped residue:
a settled-but-unswapped fragment (style-gated, retry-queued, reveal-grouped,
policy-held) reads as pending via its content template's continued presence —
a per-id `getElementById` at query time, an id-table lookup rather than the
tree scan this replaces. Pre-boot reveals stay inline mechanics ($dfr): before
the runtime exists there is no second writer, so no policy question — one
owner *at any moment* is the invariant, not one code location.

### DR-5: Identity-first reconciliation

The morph is currently position-first (two-cursor sibling reconcile) with a
frame-wide displaced-range index bolted on as a repair pass — grown across three
fixes (cross-parent relocation, teardown release, wholesale-insert restore, the
notes search-clear bug). Under A7 the index *is* the model: client-owned ranges
match by occurrence identity anywhere in the frame, and position governs only
server-owned nodes. The repair pass becomes the primary path; "a live range was
detached because its parent didn't match" stops being a reachable state.

---

## 4. Mechanism audit

Every mechanism in the current client surface, its axiom, and its disposition.
**Derived** = follows from an axiom, stays (possibly simplified). **Compensatory** =
exists to undo another mechanism's consequences; deletes with its cause.
**Presentation** = per-mount state, stays but is explicitly not content (see §5.4).

| # | Mechanism (current location) | Axiom | Disposition |
|---|---|---|---|
| 1 | Chunk→record store writes (`chunkToRecords`) | A3 | Derived — unchanged. |
| 2 | Multi-mount routing + pending buffer (frame host) | A3/A4 | **Done (Stage 2):** resident per-id stores; writes land mounted or not, mounts seed from the store. The pending buffer and sibling seeding deleted into it. |
| 3 | Retention snapshots (`snapshot`, last-unregister-wins) | — | **Done (Stage 2):** deleted — a warm store *is* retention. One residue: a last-unmount capture of a document-adopted interior (its content never rode chunks). Lifetime policy in §5.1. |
| 4 | HTTP pump (`applyFrameResponse`: `as`/`route`/restamp) | A3 | **Done (Stage 2):** responses apply as their call's address; the `route` map deleted (region roots address stores directly). |
| 5 | Version gating, policy A (stale-guard, not reset) | A3/A4 | Derived — unchanged, now explicitly per-address with client-stamped authority (§5.2). |
| 6 | Slot-record identity dedupe (`argsEquivalent`) | A5 | Derived, simplified: with one record shape the conservative `$ref` special-casing shrinks. |
| 7 | Prerequisite flush loop (`#flush`) | A6 | Derived — becomes THE reveal engine for document + frames (DR-4). |
| 8 | `frame:applied` event | — | Derived (router affordance) — unchanged. |
| 9 | Zero-allocation morph (`reconcileChildren`) | A7 | **Done (Stage 4):** identity-first (DR-5) — the reconcile records every wholesale-inserted root as a graft site. |
| 10 | Displaced-range index + stash/restore | A7 | **Done (Stage 4):** the index is the primary matching path; the O(frame) end-of-morph rescan (`restoreDisplacedRanges`) deleted into one walk over recorded graft sites (`flushGrafts`). |
| 11 | Root materialize vs morph split | A4 | Derived — unchanged. |
| 12 | Slot marker collection/parsing | A1 | Derived — unchanged. |
| 13 | Occurrence mount/re-call/unmount (`#syncSlots`) | A4 | Derived — unchanged in role; simpler inputs (A5). |
| 14 | Invoke context (`ctx`: adopted/invoked/existing/…) | A5 | Derived, shrinks: the `adopted` fork exists because t = 0 records differ (A5 removes the difference). |
| 15 | Live slot props (`ctx.onUpdate`, signal-backed proxy) | A4 | Derived — and generalized upward: the same "new binding, same instance" shape serves boundary rebinds (DR-1) and async arg updates (DR-2). |
| 16 | `#refArgsUnchanged` value-compare | A5 | **Done (Stage 2):** the #547 `$frame`-addition leniency deleted with unified records; the plain value-compare stays (it is the dedupe, not the patch). |
| 17 | `$ref`/`$frame` arg resolution + per-stream tables | A1/A3 | Derived; table scoping revisited under per-address stores (§5.2). |
| 18 | Region discovery from markup (`#discoverRegions`) | A5 | **Done (Stage 2, first half):** with A5, used regions have records on every transport; discovery remains only as claim wiring — and membership is now structural (outermost dotted id in this interior), not producer-prefix-matched, so address-keyed mounts adopt fn-id-prefixed markup. |
| 19 | Region bind/rebind/`renameRegion` (wire-id renames) | A3 | Compensatory: regions become store substructure keyed `(parent address, occurrence, arg)` (§5.3); wire-relative renames delete **with that normalization — not before it.** Frames savings pass C4 (2026-10-06) found the rename LIVE, not dead: a single-flight response renders a shown boundary's regions under the call's address while a direct response and the document render them under the function id, so a flight refresh renames every region of the boundary (`preview`'s region check anticipates it; `lifecycle-matrix/call-driven-args` › regions and `frames-optimistic-hold` pin the rebind). C4 moved bind / rename into the regions tier chunk (`@solidjs/web/frames/regions`: `bind`, `rename`, the rename arm of `resolve`) — 0 eager bytes — and left the deletion to S7's store-boundary normalization. |
| 20 | `hy.r` occlusion absorption (adopt-time fake chunks) | A5/A6 | Compensatory. Deletes: occluded content is ordinary records in the one buffer, drained by the one consumer (DR-4). |
| 21 | Segment reveal + placeholder discovery (`#revealSegment`) | A6 | Derived — and becomes the only implementation (DR-4). |
| 22 | Stylesheet gating + modulepreload | A6/L1 | Derived — unchanged, one instance instead of two. |
| 23 | Boundary-driven reveal seam (`options.reveal`) | A6 | Derived — unchanged. |
| 24 | Element claim sweeps (`CLAIM_SEAM`) | A2 | Derived — unchanged. |
| 25 | `<dx-frame>` element boundary | A4 | Derived — unchanged. |
| 26 | Dispose/rebind lifecycle (`FrameImpl.rebind`) | — | **Done (Stage 2):** rebind survives — but demoted from handoff protocol to delivery mechanics (the site's binding-follow effect calls it); dispose stays (teardown is disposal). |
| 27 | Address-keyed component registry (`byAddress` minting) | A3/A4 | **Done (Stage 2):** per-function components + per-address bindings (`COMPONENT_BINDING`, address as a second-argument accessor); `byAddress` is now a pure binding cache. |
| 28 | `COMPONENT_HANDOFF` brand + `forwards` map | — | **Done (Stage 2):** deleted. `dynamic` keeps its instance on component equality and delivers the address into per-site signals. |
| 29 | `ServerComponentPlugin` + flight codec refs | A1 | Derived — unchanged (component references serialize as addresses, never markup-as-data). |
| 30 | Single-flight application (`applyFlightResponse`) | A3 | Derived, simplified: regions address stores directly; no mount lookup, no per-frame `as`. |
| 31 | `slotsFor`/`claimRender`/reactive insert (Solid) | A2 | Derived; the claim-scope tracking hole (#2967's second bug) is fixed by construction: claims wrap the insert *call*, reads stay tracked. |
| 32 | Document boot: boundary index/claim/wait (`documentBoundary`) | A2/A6 | **Done (Stage 3):** "may a boundary still arrive" is the ledger's answer (`_$HY.fr.pending()`), reveal/exhaustion arrive by subscription; the `pl-*` document scans and `_$HY.fe` patch deleted. |
| 33 | Per-stream seroval tables (Solid `tables`) | A3 | Derived; keyed by address root (§5.2). |
| 34 | Boundary resume/scope capture (hydration.ts) | A2 | Derived — unchanged (multi-root hydrate is orthogonal). |
| 35 | Fragment reveal policy + claim registry (`_$HY.f`, `claimFragment`, `hasPendingFragment`) | — | **Done (Stage 3):** restructured into the fragment ledger (declared/settled/revealed/claimed/held, one Map) that also answers row 32 and detects truncation (§5.5); the ad-hoc claim/held Sets deleted into it. `hasPendingFragment` (claimRender's range-scoped template check) stays — the range is its own record. |

Score: 24 derived (several simplified), 8 compensatory deletions, 3 restructured.
The deletions are precisely the mechanisms with the worst bug-per-line record.

**2026-10-05 — what A0 would have made unrepresentable.** The consistency
contract (`frames-consistency-contract.md` on
[solidjs/solid#3813](https://github.com/solidjs/solid/pull/3813), 22 `test.fails`)
pinned reds that each pass the audit above —
every one of them cites A3, A4 or A6 honestly — and each is an A0 violation: a
second copy of something the hold model already decides.

- **Two version spaces** (rows 5, 7 above; contract C5–C7, rulings 1.1–1.2, 2.1–2.2):
  `#version` on the frame store and the applied-version in the DOM, each
  bookkeeping that A3/A4's "latest version" already is — L2 ruling 1 / A18 decide
  which landing is current; there is one.
- **Two gates** (row 32; C17, rulings 1.5–1.6): a frame-side shell gate beside the
  enclosing `<Loading>`'s pending state, where A0's outward face says the boundary
  *is* the gate for the frame's first flush.
- **A second notion of done** (rows 32, 34; C3, ruling 3.1 — ruled): a frames-side
  hydration-end beside `_pendingBoundaries`, where A2 + A0 say a frame's hold is a
  pending boundary registered with the one counter.
- **Client-side error state for a server boundary** (row 23; C12 (c), ruling 3.3):
  a client `<Errored>` for a boundary the server owns, where A0's inward face says
  the client shows whatever the server rendered for the outcome and never invents
  one.

The rulings, their fixes and byte estimates are in
[`frames-rulings.md`](frames-rulings.md); the lesson for this document is the
standard added to §2 — a mechanism that cites only A3–A7 for what the L2 rule
decides cites the wrong document.

---

## 5. Settled questions

### 5.1 Store lifetime and eviction

A3 makes stores accumulate: preloads fill stores that may never mount. Policy:

- A store's lifetime couples to its **data-layer cache entry** where one exists: the
  transport exposes an eviction hook, and a `query`-wrapped call's cache eviction or
  invalidation evicts/marks the store. 1:1 addressing makes this coupling exact.
- For addresses never wrapped in a cache, the store follows the **response
  lifecycle + LRU floor**: bounded count, mounted-address stores are pinned,
  eviction of an unbound store is silent (a later bind refetches — the same behavior
  as a cold cache).
- Eviction of a *bound* address is not the eviction layer's call: teardown is
  disposal (the site unmounts), never a cache event morphing DOM (A3).

### 5.2 Versions, staleness, tables

- Versions are **per-address**, client-stamped at request time (the client is the
  only party that observes ordering across transports). Policy A is unchanged:
  stale writes drop, newer writes morph, teardown is disposal.
- A stream for address `A` racing a later refetch of `A`: the refetch's stamp is
  higher; the older stream's remaining chunks drop on arrival. No transition or
  navigation bookkeeping involved (solidjs/solid#2965's class is a version compare).
- In-flight streams for addresses no longer bound anywhere **write through** — they
  warm the store (arrival never touches DOM, so there is nothing to protect); actual
  request cancellation is the data layer's concern, not the transport's.
- Seroval cross-reference tables scope to the **response**, as today, but are
  indexed by address root rather than mounted-frame root (drops the mount lookup).

### 5.3 Regions under the split

A region is **store substructure**: identity `(parent address, occurrence, arg)`,
storage inside the parent address's store namespace. Consequences:

- The wire may still ship producer-relative child ids; they normalize to canonical
  region identity at the store boundary (one normalization, replacing scattered
  `renameRegion` calls at bind/resolve time).
- A parent rebind (site moves from address 1 to 2) leaves address 1's regions in
  address 1's store — retained with it, evicted with it. Region client state follows
  occurrence identity exactly as slot state does.
- Regions never register independently with the transport; nested `dx-frame`
  elements are mounts pulling substructure, so "route a region's async fragment to
  the region, not the root" (a shipped bug fix) becomes addressing, not routing.

### 5.4 Content vs presentation state

The store holds **content**: records, versions, completion/error. Everything
observable per-mount is **presentation**: segment-reveal progress, style waits,
fallback visibility, `frame:applied` reasons. The line matters for multi-mount
fan-out (two mounts of one address may be mid-reveal at different moments — reveal
state cannot live in the store) and it prevents the class of bug where a mount's
transient state leaks into retained content. Rule: nothing in the store references
DOM; nothing per-mount survives unmount.

### 5.5 Errors and truncation (L1)

- `:error` is content-level state in the store, per address+segment, cleared by a
  newer version's corresponding write (refetch-clears-error).
- `Errored` composes at the border exactly as `Loading` does: the mount surfaces the
  bound store's error state through the boundary seam; client boundaries decide UI.
- **Truncation is detected, not inferred:** a response ending without its terminal
  record marks every still-pending key of that version as truncated — an error-class
  store write (distinguishable from a server-sent error). **Document side done
  (Stage 3):** the parser finishing (DOMContentLoaded) is the transport's close;
  any `_fr` declaration still unsettled then is marked rejected with a truncation
  error, releasing its boundary through the normal rejection path and its
  document-adoption waiters through the ledger (closes solidjs/solid#2958 for
  documents). A runtime that boots after parsing sweeps at boot, but only under
  the in-render bootstrap (`_$HY.s`): every declaration and settle there is a
  parser-inserted script, so a declaration still pending can no longer settle.
  Under a host-placed bootstrap a late runtime stays out. Frame-stream truncation
  (pump ends without the root's `complete` chunk) lands with the `:error`
  content-state records above, not before them.

### 5.6 Head and assets

Head effects from server content ride the same shape as styles do today: **typed
asset records in the store, applied by the flush at reveal time**, deduplicated by
the head-management layer's identity rules (the in-flight head RFC owns element
identity; frames own delivery timing). Server components do not get a parallel head
mechanism. This seam is deliberately minimal until the head RFC lands; the only
commitment is that head effects are store records (A3) applied at reveal (A6).

### 5.7 Optimistic UI at the border

Single-copy has a consequence worth stating so users don't discover it as a bug:
**server content cannot be optimistically updated** — the client has no template to
re-render it (A1, A2). The blessed pattern: optimistic state lives in client slots
(which can overlay, badge, strike-through, or hide server content); server content
itself settles when the mutation's single-flight response morphs it. The transport
guarantees the two compose: a slot's optimistic state survives the settling morph
(A7), so the overlay never flickers. (Stage 7 refines, not repeals, this line:
transaction-scoped predictions may temporarily perturb server-rendered DOM,
re-asserted over every authoritative apply and evaporating at settlement — the
invariant that only server records make output durable stands. See §9.2.
*Revised 2026-09-27, §9.2.2: predictions are retired and this paragraph is
again literally the design — the slot that holds optimistic state may be an
attribute of a server element, so "hide" and "strike-through" are `hidden` and
`class` fills, not perturbations of server-owned output.*)

### 5.8 Producer-side symmetry

The sink gets the same audit in Stage 2/3 implementation:

- **Record shape (A5) lands server-side first**: t = 0 document emission writes the
  same slot/region records a stream would (used regions included), into the one
  buffer. The occlusion-lock machinery simplifies to "content not rendered by the
  wrapper ships as records" — one rule, no lock negotiation.
- Document assembly emits frame `""` (DR-4): the existing `$df`-family scripts
  become arrival recorders; policy code in inline scripts deletes.
- Per-root boundary scopes and hole-owner ids are unaffected (they serve A1/A2).

---

## 6. Size budget

Derived from the mechanism set, not ratcheted from actuals. Current measured
(min+gzip, CI-guarded): **8,228 B** full frames consumer, **1,097 B** morph
slice. Stage 2 delivered −402 B against the 8,610 B it started from: A5's
consumer patches −98, the resident-store host −88, the identity split −216
(handoff/forwards/route-map deleted, net of the binding wrapper). Stage 4
(DR-5) cost +20 consumer / +30 slice: graft sites recorded at insertion are
a *derived* mechanism (rows 9–10) — the by-construction guarantee costs the
recording, against which the deleted rescan was slightly smaller but O(frame)
per apply and scan-based ("roughly size-neutral" below was optimistic by 30 B;
the slice stays under its ≤ 1,100 budget). The #2968 deferral (+105 inside
these figures) stays until record delivery is ordered by construction; the
remaining distance to the ≤ 7,800 B budget is row 20's `hy.r` occlusion drain
and that deferral — both gated on the document sink emitting frame-shaped
records (producer work deferred to the wire freeze).

Deletions and simplifications from §4 (handoff stack, retention snapshots,
`#refArgsUnchanged`, `hy.r` absorption, rename machinery, reveal-policy glue,
registry restructure) remove machinery; DR-1's binding delivery and DR-2's async
revive add small derived mechanisms. Budget:

| Scenario | Budget | Rationale |
|---|---|---|
| frames: full consumer | **≤ 7,800 B** | ≥ 700 B of compensatory machinery deletes; new derived mechanisms are ≤ 200 B combined. |
| frames: morph slice | **≤ 1,100 B** | Identity-first restructure is roughly size-neutral (index becomes primary, repair pass deletes). |
| non-consumer | **0 B** | Unchanged: apps that don't import frames pay nothing. |

**Ratchet rule (replaces "actual + headroom"):** a ceiling increase requires a new
mechanism row in §4 citing its axiom. A fix that needs bytes without a new mechanism
is compensatory by definition — fix the cause instead.

---

## 7. What this supersedes

- Contract §3 in `server-components.md` ("Boundary identity is the call") is
  superseded by DR-1: *content* identity is the call; *mount* identity is the site.
  §3's cache-honesty guarantee (per-args stores 1:1 with cache entries, retained
  re-materialization) is preserved verbatim.
- The `_$HY.f` reveal-policy routing (`0.50.0-next.35`) is an interim step that
  DR-4 replaces wholesale.
- `frame-streams-rfc.md` §"Versioning" gains the per-address, client-stamped
  clarification of §5.2; §"Slot usage tracking and the streaming-occlusion case"
  is superseded by §5.8's one-rule record shape.
- The open questions in Solid RFC 11 (`documentation/solid-2.0/11-server-components.md`)
  resolve as: reverse templating — constrained by DR-3; router retention — absorbed
  into A3/A4 (warm stores); template/block payload mode — unaffected, still a
  post-stabilization optimization; stabilization criteria — this document's
  implementation (Stages 2–4) plus wire freeze.

## 8. Staging

1. **Interim triage** (pre-derivation architecture): land the solidjs/solid#2967
   fixes and #2968 — user-facing breakage doesn't wait for redesigns. Annotated
   below:
   - #2967 fix 1 (`boundaryMayArrive`): does **not** survive — DR-4 deletes the
     heuristic it improves. Land it anyway; correctness now matters.
   - #2967 fix 2 (claim wraps the insert call): **survives** — it is the derived
     shape (audit row 31).
   - #2968 (records resolvable before adopt sync): the *symptom* fix is interim;
     A5 removes the timing skew that causes it.
2. **Stage 2 — DR-1 + A5** (identity split + record shape) in dom-expressions and
   `@solidjs/web/frames`. Wire changes acceptable; the feature is experimental.
   **Done:** A5 producer (t=0 records stream-identical, every region as a
   `$frame` ref) + consumer patch deletions; resident-store host (buffer/
   retention/sibling-seeding subsumed); identity split (per-function
   components, `COMPONENT_BINDING` bindings, per-site delivery in `dynamic`,
   `followBinding` → `rebind`; handoff/forwards/`documentComponent`/route-map
   deleted). Verified end-to-end on notes + hackernews (navigation, search
   state retention, single-flight save, rapid history, preload isolation).
3. **Stage 3 — DR-4** (one reveal owner). Touches `server.js` inline scripts and
   Solid hydration; the largest single surgery.
   **Done** (as refined in DR-4 above): the fragment ledger in Solid's hydration
   runtime (declared `_fr` records + seroval settlement + the inline `_$HY.v`
   reveal mark) published as `_$HY.fr`; frames document adoption reads/subscribes
   instead of scanning for `pl-*` templates and patching `_$HY.fe`; document
   truncation detection (#2958). Remaining under this decision record: frame-side
   truncation (with §5.5's `:error` records) and row 20's `hy.r` occlusion drain
   (deletes when the document sink emits frame-shaped records — producer work
   deferred until the wire freeze forces it).
4. **Stage 4 — DR-5** (identity-first morph).
   **Done:** the reconcile records each wholesale-inserted subtree root at
   insertion (through nested morph levels), and one post-reconcile walk
   (`flushGrafts`) swaps bare marker pairs in those subtrees for live ranges
   from the index — every place a range could be owed is on the list by
   construction, so no full-frame repair scan and no reachable "detached
   because the parent didn't match" state. `restoreDisplacedRanges` and its
   frame-wide `collectSlots` rescan deleted; range placement unified in
   `placeRange` (stashed fragment vs attached start).
5. **Re-verify** (notes, hackernews, hackernews-spa end-to-end), set §6 budgets as
   the CI ceilings, close the issue sweep.
   **Done, with one residual:** all three examples verified end-to-end post-DR-5
   (notes: search filter/clear with expansion state, single-flight save, viewer
   intact through list morphs; hackernews: rapid top-level nav without blank
   pages, comment threads through back/forward, pagination, hover-preload
   isolation; hackernews-spa baseline: list/item round trip). Issue sweep:
   #2958/#2964/#2965/#2967/#2968 closed; #2966 stays open by design (DR-2's
   async-args tiers are the plan of record for it). CI ceilings are ratcheted
   to actual+20 (8,248 / 1,117) rather than set to the §6 budgets — the
   ≤ 7,800 consumer budget is unreachable until the two producer-gated
   deletions land (row 20's `hy.r` occlusion drain and the #2968 deferral,
   both waiting on document-sink frame-shaped records at the wire freeze),
   so pinning it now would just fail CI without forcing the right work.

## 9. Roadmap after DR-2 (revised 2026-08-07)

§8's stages are the derivation-architecture build and are complete. This
section is the forward roadmap from the DR-2 merge onward; its stage
numbers are the working vocabulary and are distinct from §8's.

The reactive pole is **ratified** (2026-08-07; the lean and its reasoning
are recorded in `generator-only-model.md` §9). Live markup holes — the
binding ledger generalized from `(occurrence, arg)` slot bindings to
insert positions — are the plan of record; the generator-only model is
retired as a pole and survives only as potential authoring sugar.

1. **Stage 1 — Close out DR-2.** **Done.** The value tier on both faces
   (call-driven; document face via the `ssrAsyncValue` rxcore seam), the
   Case 1 binding ledger with commit-epoch sweeps and server memo
   liveness, `asyncArg` border typing, the arg-tier matrix rows, and the
   chat example. Merged to `next` and released.
2. **Stage 2 — Ratify the pole.** **Done** (decision, not build): the
   reactive pole, ratified 2026-08-07.
3. **Stage 3 — Live holes, call-driven face.** **Built (2026-08-08, the
   `live-holes` branches) — the ship line.** After this stage the model
   is announceable: the complete reactive story for everything after
   load, standard SSR semantics at load. What shipped, per the scope:
   - Ledger generalization: **done.** Thunk-compiled content holes in
     live frame renders wrap in identified comment pairs
     (`<!--lh:N-->…<!--lh:/N-->`) and open ledger bindings; commits
     re-run them, equality-gate the resolved HTML (marker-stripped
     baselines), and re-emit changes as keyed `hole` chunks the client
     morphs in place. Convergence is commit-driven and impurity-gated:
     an evaluation that creates reactive scopes latches (the rxcore
     creation stamp), retry chains resolve mint-suppressed
     (`$lhSuppress` through `buildAsyncWrap`), and boundary/slot
     machinery is `$lhSkip`-tagged out. *[Shipped with a record gate
     too: a hole whose evaluation called a slot latched, records being
     emit-once. Retired (2026-10-17): a hole is an occurrence scope, a
     call's position in it keeps the id the render gave it, and a re-run
     re-sends a record only for a new occurrence or changed args; the
     client's hole morph resolves slot ranges against the frame's
     displaced-range index, as the root morph does, so a surviving
     occurrence stays mounted. A client component in a slot inside
     markup that re-renders from a live source is an ordinary case.]*
   - Content holes + the chat slice: **done.** The chat demo streams
     markdown token-by-token through a `<Loading>`-wrapped iterable-fed
     `innerHTML` hole, no client component; `ctx.hold()` keeps the
     response window open for bounded async traces.
   - Attribute holes: **done.** Markers can't sit inside tags, so a tag
     with in-tag thunk holes is element-addressed: `ssr()`'s position
     scan (extended with per-segment tag geometry) splices
     ` data-lha="N"` at the tag open and captures the attribute area as
     re-runnable parts — including positions dequeued from
     cross-element `ssrGroup` batches, split per element. Rebuilds ship
     as element-keyed `attr` chunks with explicit `removed` name lists
     (the server holds the previous text; the client tracks no name
     history) and the client patches the addressed element in place.
     Mid-attr escalations latch the tag.
   - Lifetime and error semantics: **done, one scoped deviation.**
     Stream end latches (the end-latch sweep is the floor); supersession
     spans evaluation (`ssr()` resolves interior holes at construction,
     so nested mints land in the parent's retire list — a parent
     re-emission retires the child ranges it replaces); a mid-window
     throw is terminal — the hole latches at its last markup and the
     failure ships as a hole-keyed error chunk, surfaced client-side as
     a one-time diagnostic. The deviation: "escalates to the owning
     boundary" is deferred — true escalation means boundary-region
     re-emission (server) or a frame error-throw surface (client), and
     the latter does not exist for ANY error tier yet (stream-level
     `:error` only releases gates today). The hole-keyed error record is
     the hook that surface will consume when it lands.
   - The t=0 latch: **done and pinned** — document renders mark nothing
     and inject nothing; bytes are untouched (first-value lock).
     Correct-but-static is the accepted degraded mode at t=0; catch-up
     liveness is Stage 4's upgrade, not a Stage 3 repair.
   - Matrix rows and docs: **done** — engine cells in dom-expressions
     `frame-live-holes.spec.js`, integration cells in solid-web
     (`frame-live-holes*.spec.tsx`), rows in the lifecycle matrix's
     "Live markup holes" section.
4. **Stage 4 — Liveness at t=0.** **Built (2026-08-09, the
   `document-liveness` branches).** The t=0 design made real: hole
   markers and `data-lha` addresses armed in document renders inside
   server component scope (plain document content keeps its exact
   bytes — the scope barrier); ops ride ONE `sc:live` channel record,
   serialized eagerly; adoption reconstructs the morph substrate from
   page bytes; catch-up replays ops that landed before a boundary
   adopted (geometry-routed); document ops go quiet when a call-driven
   version supersedes them; the end latch ships last values and closes
   the channel before flush. Case-1 getter args are live at t=0 too:
   document arg bindings re-emit fid-tagged `slot` ops on the same
   channel. Fill interiors are mint-suppressed (client-owned; the
   record is their liveness story).
5. **Stage 5 — Container tier (DR-2 case 3).** **Built (2026-08-10, the
   `container-traces` branches).** Projections cross the slot border as
   bounded async traces on both faces; the client materializes them
   into live read-only projections. See the case-3 build record in DR-2
   for what shipped and the scope lines (whole containers this round;
   parts and case 4 remain the designed extensions).
6. **Stage 6 — Behavior across the border: ref props and event
   props.** **Next build target (re-scoped 2026-08-18; supersedes
   the 08-16 predictions design, whose surviving model moved to
   Stage 7; the 08-13 claims sketch was folded in and then cut the
   same day — claims stay internal, see §9.1).** Functions already
   cross the slot border as render props; Stage 6 completes the
   taxonomy: a slot-arg function in *ref position* on a server
   element delivers the element to the client closure — typed
   through the server component's props, claim-engine lifecycle
   (fire on adoption, re-fire on morph re-materialization), owner
   and cleanup from the passing scope — and *event position*
   resolves through delegation at dispatch. The transform is behind
   the server-components compiler option (non-SC apps compile
   byte-for-byte as today); with it on, SSR cost is gated at
   evaluation by the render context's frame flag. One grammar: a
   prop, used in a JSX position — interactive elements are authored
   as JSX (hole thunks interleave `innerHTML` content with real JSX
   affordances), so no attribute-claim author surface exists. More
   fundamental than optimism and lands first: no transaction
   machinery, the claim engine already exists, and event wiring /
   third-party mounts / observers justify it standalone. Retires
   `$ref`/`frame.refs` as author surface. See §9.1.
7. **Stage 7 — Predictions.** **Design settled 2026-08-18 after a
   same-night four-shape search (§9.2's decision record): one
   declarative verb.** `predict(anchor, patch)` — transaction-scoped
   claims about server markup, anchored by elements in hand (Stage 6
   event/ref props; no names, no frame handle). The patch vocabulary
   is JSX attribute semantics (per-key baselines captured at apply,
   re-asserted over authoritative applies via the claim sweep,
   baseline-restored at settlement) plus four relational content
   keys — `before`/`prepend`/`append`/`after` — whose JSX renders
   under a transaction-scoped owner into foreign ranges the morph
   flows around; removal is their entire undo. No snapshots
   anywhere; `children` replacement is excluded by that rule.
   Content-key nodes persist across morphs, so predicted content may
   be interactive — the old display-only caveat is repealed.
   Substrate shipped 2026-08-15: keyed element matching in the morph
   (`$key` → `_key`). See §9.2. **Amended 2026-09-22 (§9.2.1):
   settlement is convergence** — a prediction settles when the
   authoritative markup agrees with it (keyed content matched,
   attribute value asserted), on any arrival path; pending indicators
   settle with the transaction. No watermark, no dependency on Stage 8.
   **Amended 2026-09-27 (§9.2.2): `predict` retired before build;
   Stage 7 is attribute slots.** **Amended again 2026-10-16 (§9.2.6): binding
   slots, attribute slots' final form, are removed.** A server component spreads a
   *called* slot onto one of its own elements
   (`{...props.check({ id, completed })}`); the client fill returns
   attributes over slot args and `createOptimistic*` state; the
   engine `spread`s them. Server owns every node, client owns the
   attribute values it declared — the missing row in Stage 6's
   taxonomy (ref lifecycle + slot-arg reactivity). No baselines, no
   re-assertion, no new engine, and no compiler change — spread is
   the one attribute position SSR already hands to the runtime
   whole, so `ssrElement` brand-checks the source and both compilers
   stay untouched. Optimism is pay-for-use and live-safe by
   construction. Retroactivity is the one thing given up. Adds stay client JSX in a pre-placed content slot (§9.2.1's
   `$key` convergence still covers off-response). Gate unchanged:
   the TodoMVC port.
8. **Stage 8 — Connection-shaped transport.** Promoted from parked: the
   sink-lifetime separation means SSE/socket transports turn the same
   authored component non-terminating (generator-only-model.md §9,
   "transport-indifference"). Includes making the discipline
   enforceable, not just documented: the live graph is a re-derivable
   projection of durable state — reconnection is re-invocation, and dev
   should surface violations. Seed recorded 2026-08-17 (§9.3): no new
   APIs on either side — a connection is a response that doesn't end;
   resume is supersession with settled emission; the document face is
   bounded by an opt-in window; mutations settle against a watermark.
   The related data-API question (top-level async iterators from plain
   `"use server"` calls) is scoped separately and comes first.
   **Design drafted 2026-09-22 (§9.5); pulled ahead of Stage 7.** The
   data-API prerequisite has landed (`live()` in
   `@solidjs/web/server-functions`, with its reconnect loop), and a
   frame render already stays connected to any unbounded source it
   reads — what is missing is the warranty. The design revises the
   seed on one line: liveness is declared, by `live` at the export,
   not observed — `live` extends to the response's lifetime (RFC 10)
   so nested-async answers and server components are one case, and
   frames consume its loop rather than mirror it. The transport is
   today's per-source stream framed as server-sent events — no
   declaration, no configuration; a backend that holds connections
   over HTTP/2 is the precondition. The seed's watermark (causal settlement for Stage 7) is retired:
   settlement is convergence (§9.2 amendment), and the two stages are
   independent. Plan: `documentation/archive/plans/stage8-connection-transport.md`.
9. **Stage 9 — Mutations through a live connection.** Seed recorded
   2026-09-28 (§9.6); not scheduled.

Ordering note (revised 2026-09-22): Stage 8 now precedes Stage 7,
and the two are independent. The 08-18 reasoning below still holds
for Stage 6; what changed is that `live()` shipped, which both
satisfied Stage 8's prerequisite and created an asymmetry — a
stream consumed on the client through `live()` reconnects, while a
server component reading the same feed on the server goes silently
static when its response dies (and so does any nested stream inside
a plain answer, which is the same gap one level down). Stage 8
closes that gap by extending `live` rather than adding beside it,
and completes the story (t=0 document → post-load liveness →
liveness that survives the connection). The
08-18 note's one coupling — "Stage 8 must eventually add causal
settlement" for predictions — is retired: predictions settle by
convergence (the §9.2 amendment), which needs nothing from the
transport, so neither stage waits on the other. Stage 8 first because
it completes a story; Stage 7 can land before, after, or alongside.

Ordering note (revised 2026-08-18): Stage 6 is the next target and
now *precedes* optimism — it is dependency-shallow (a compiler round
plus the existing claim engine; no solid-core or transaction changes)
and carries standalone value (event wiring, third-party mounts, the
chat demo's copy button). Stage 7 consumes Stage 6's anchors and its
re-assertion rides the same sweep. Stage 8 is independent afterward; it
must eventually add causal settlement (a mutation's transaction
remains open until the separate connection has applied its
authoritative frame version), but Stage 7 is first proved against
today's simpler single-flight ordering, where the response morph
lands before the action transaction settles.

**Parked here (2026-08-11), state of the world for whoever resumes:**
Stages 1–5 are built, merged to `next` in both repos, and released
(dom-expressions `0.50.0-next.41`; the paired solid release verified
against it — full suites plus browser passes over the chat and notes
examples). Nothing is in flight: no unmerged branches, no uncommitted
work; the `container-traces` worktree branches (`solid-dr2/`,
`dom-expressions-dr2/` siblings of the main checkouts) are fully folded
into `next` and exist only as workspaces. Development pairing
convention: solid's `pnpm-workspace.yaml` gains a
`'@dom-expressions/runtime': link:../dom-expressions-dr2/packages/runtime`
override marked DO NOT COMMIT; commits that touch the lockfile drop the
link, run `pnpm install --lockfile-only`, commit, then restore it.
Release-order invariant: dom-expressions publishes before solid bumps
its pins; solid's turbo cache can report a suite green without running
it — force-execute `packages/solid-web` and `packages/solid` tests when
verifying a release.

Still parked, deliberately: generator authoring sugar (the ledger's
supersession is already generator-ready); per-hole diff emission as a
wire optimization (contained by hole scope; adopted only where
measurement earns it). The chat demo's honest form sharpened the diff
case (2026-08-10): one hole over a growing reply re-ships the whole
rendered message per yield — O(n²) bytes over a generation for a few
words of new information each time. The first rung is NOT general
diffing (markup holes have no patch recorder; a wire diff would have to
be computed — the same line that parked the generator model's
server-side diffing): streamed text is append-mostly, and the hole
binding already retains its last emission for the equality gate, so a
prefix check yields an `append` op that ships just the tail, falling
back to full re-emission + morph whenever the prefix breaks (a code
fence closing retroactively). Additive to the chunk protocol; adopt
when measurement earns it.

### 9.1 Stage 6 design — behavior across the border: ref props and event props (2026-08-18)

Collapsed out of two prior sections during the 2026-08-17/18 design
pass (Dev's ref-prop sketch; the SSR-cost resolution that followed):
the 2026-08-16 predictions design that previously lived here is
superseded — its surviving model moved to §9.2 (Stage 7) — and the
2026-08-13 generalized-claims sketch that lived in §9.2 was folded
in as a "class direction" for a few hours before being cut the same
day (the internal-claims section below records why; the sketch
survives in git history). One grammar remains: a prop, used in a
JSX position. Stage 6 also moved *ahead* of optimism in the roadmap:
it is dependency-shallow (one compiler round plus the claim engine
that already exists — no transaction machinery, no solid-core
changes) and carries standalone value. Names remain provisional.

**The reframe that makes this one stage.** Functions already cross
the slot border: a function-valued slot arg *called* during server
render is a render prop — the call becomes a slot record, the client
executes the real closure, and the output fills the marked range.
The closure never ships; a coordinate does. Stage 6 completes that
taxonomy with the two remaining use sites, riding the same
occurrence/binding bookkeeping:

```text
use site         server emits                    client resolves via
────────         ────────────                    ───────────────────
called           slot record (id + args)         a range it renders into
ref position     claim marker on the element     claim engine (per-element scope)
event position   claim marker on the element     delegation (dispatch-time lookup)
```

One exposure story covers all three: what ships is never behavior,
only an address where behavior resolves from the passing scope. But
the two marker positions resolve through different machinery, and
the split is a real tiering (2026-08-18): events are the cheap,
common tier — no per-element lifecycle at all — while refs are the
powerful tier that pays for one.

**Ref props — the instance direction, typed.** The server component
uses a function prop in ref position; the client passes a closure:

```tsx
// client
<CodeBlock copyBtn={el => {
  const onClick = () =>
    navigator.clipboard.writeText(el.closest("pre")?.textContent ?? "");
  el.addEventListener("click", onClick);
  onCleanup(() => el.removeEventListener("click", onClick));
}} />

// server
function CodeBlock(props) {
  return <pre>
    <button ref={props.copyBtn} aria-label="Copy">⧉</button>
    <code>{highlighted}</code>
  </pre>;
}
```

This **replaces `$ref` strings and `frame.refs` as author surface**
(the 2026-08-16 addressing decision is superseded; the index
machinery survives internally, below). Coordination moved from a
stringly name resolved through a frame handle into the props
contract: the component's signature *declares* the handle, TypeScript
checks both ends, and there is no handle to acquire — the
`ServerComponent<P>` generic widens from "every prop is a `Slot`" to
"every prop is a `Slot` or a behavior function." Under the hood
nothing is new: the server recognizes a cross-border function in ref
position and emits a marker attribute (`_hk` family) whose value
indexes the occurrence's existing binding table — occurrence-scoped
by construction, so two instances of one component never bleed, and
an element carrying several bindings packs one attribute. Lifecycle
is the claim engine's, which is exactly the contract behavior wants:
fires per element (several elements may take the same prop), on
adoption and on morph re-materialization (new element identity → the
old per-element scope disposes, the callback re-runs, listeners
re-attach), NOT re-fired when an attribute patch lands on a
surviving element. The owner is the client component that passed the
prop, so `onCleanup` works and context resolves.

Two contract lines that fall out (2026-08-18). *Function form only*:
client Solid's assignment refs (`ref={myEl}`, `ref={els[i]}`)
compile to assignments and cannot cross the border — the
`ServerComponent` type says `(el: T) => void`, not `Ref<T>`. And
*no array refs*: the array idiom exists client-side because refs
fire once with no departure hook, but an ordered array is precisely
what morphs make a lie (after a reorder, insertion order no longer
matches document order — the misattribution `_key` just fixed,
reborn in userland). The claim lifecycle is richer — per-element
fire with cleanup — so N-element uses are per-element bodies, and a
genuine collection is a Set maintained by the same pattern
(`add` in the callback, `delete` in `onCleanup`). Nothing special
ships; the pattern is documentation, a helper only if it earns
itself later.

What refs buy beyond Stage 7's anchors — with event wiring now the
delegation tier's job, refs keep the element-in-hand-at-
materialization set: third-party mounts (chart/editor/map
libraries that want a DOM node, which server markup could never host
before); observers and measurement (`IntersectionObserver`,
`ResizeObserver`, focus management, scroll anchoring); persistent
client islands — client content living inside server markup mounts
through a real mount site fed by the ref prop (a `Portal` whose
`mount` is a ref-delivered signal, re-targeting when the claim
re-fires), NOT by hand-rolling `insert` inside the callback: a claim
callback is behavior attachment, not a mount, and it re-fires
(corrected 2026-08-18 — transaction-scoped optimistic content has
its own, lighter path: §9.2's content keys). At the limit a
client component is **pure behavior**: no markup of its own, a bag
of functions handed to a server component — the server owns
structure, the client owns interaction. That is the resolved form of
the Datastar comparison: they attach behavior through attributes
interpreted by a global runtime; we attach it through typed props
that resolve to real closures with owner, context, and cleanup.

**Event props — the same marker, delegated (mechanics revised
2026-08-18, superseding the same-day per-element-attach lean).**
`<button onClick={props.onCopy}>` on a server intrinsic emits the
same marker as a ref — but resolution is dispatch-time, not
lifecycle-time. The tell was the list case: one `onToggle` prop
serves N rows with identity read off the element (`data-id`, the
`_key` already there) — one handler, many elements,
identity-at-the-element *is* delegation, so the implementation
should literally delegate. No `addEventListener` per element:
the existing delegated-event up-walk (the same seam client Solid's
`delegateEvents` uses, which the router already sequences itself
after) additionally checks the marker attribute and resolves the
occurrence's binding table at dispatch. What falls out:

- *Zero per-element machinery.* Nothing attaches, so morphs have
  nothing to re-attach — the marker rides the markup through every
  re-materialization for free, and the claim sweep never touches
  event bindings.
- *Hole content gains event handlers.* The owner-creation latch
  means live markup holes cannot mint per-element claim scopes —
  but delegation needs none: a marker-bearing element arriving
  through a hole re-emission is live the instant it hits the DOM.
  Event props work in exactly the territory previously written off
  to attribute claims.
- *Solid semantics, not a third dialect.* Riding the client
  delegation seam inherits retargeted `currentTarget`,
  `preventDefault`/`stopPropagation` behavior, and ordering against
  the router's document-level handlers — a server-element handler
  behaves identically to a client-element handler, which largely
  dissolves the boundary-invisibility caveat this paragraph used to
  carry (the dead window before a frame's binding table arrives is
  what remains, and it is hydration's dead window, same answer).
- *Non-bubbling events keep the old plan.* `focus`/`blur`/media
  events can't delegate (same constraint as client Solid): those few
  fall back to per-element attachment through the claim path, or the
  bubbling variants (`focusin`/`focusout`).

Decided 2026-08-18: supported — a server component accepting `onX`
props reads exactly like normal Solid. The earlier "events are sugar
over the ref marker" framing inverted: events are the *cheaper*
tier, and by usage weight the bigger one (Datastar's catalog audit:
`data-on` is their interaction workhorse and maps entirely here;
their materialization tier — intersect/resize/scroll-into-view/init
— is the small set that genuinely needs refs; half their attributes
are the client-reactive-state layer Solid natively is, or `predict`'s
transaction-scoped slice of it). Refs remain the powerful tier for
element-in-hand at materialization: mounts, observers, measurement.

**The SSR cost story (settled 2026-08-18; opt-in amendment
2026-08-19): minimally detrimental by construction, and zero unless
asked for.** Handler expressions in SSR output are today dropped at
compile time, *unevaluated*. Behind a compiler option (the server
components flag — apps not enabling server components never get the
transform, and their SSR output compiles byte-for-byte as today),
the compiler round (Babel + Rust, the `$key` shape) emits a guarded
expression instead:

```js
sharedConfig.context.frame ? _$claim(props.onCopy) : ""
```

This is a compile-time capability flag with exact precedent in
`hydratable`, carrying the same known trade-off: modules precompiled
without the option can't offer ref/event positions inside an SC app,
just as non-hydratable precompiled code can't hydrate — acceptable
and established, since the plugin sets it app-wide and libraries
shipping source (the ecosystem norm) inherit the app's setting. With
the option on, the frame flag on the shared render context — the
established channel for ambient render mode (the async property,
hydration ids) — gates *evaluation*, not just output: normal SSR in
an SC-enabled app pays one property read per handler position and
the expression never runs (no new work, no new side effects,
byte-identical markup). Carrying the sink
reference on the context rather than a boolean makes the flag test
and the binding-table handle the same read. Inside a frame render
the brand test sorts values: cross-border function → marker into the
occurrence's binding table; anything else → empty string plus a
dev-mode warning naming the two exits ("this handler can never
run — pass it from the client's props, or bind a mutation to
`action=`"). The warning is runtime-only by necessity,
not laziness (2026-08-18): SSR compilation is context-blind — the
same compiled module serves hydratable SSR, where a local handler is
legitimate (the client compilation of the same source owns it), and
frame renders, where it's the mistake — so a static warning would
false-positive on every ordinary hydratable component. Only the
frame flag knows which face a render is on; the warning lives at the
same layer as the gate. The teachable line, with its one carve-out:
**requests may be server-authored (`action`/`formaction` serialize
to URLs and the router upgrades them through delegation);
interaction must be client-authored.** Zero client bytes for non-frames apps (the claim engine is
frames-bundle-only); markup weight only on elements that actually
claim. Pre-adoption clicks share hydration's dead window; if it ever
matters, root-level delegation for marker-bearing elements is the
known answer — deferred. In hydratable SSR the gate is closed by
scope (no frame context), so client-compiled hydration keeps sole
ownership of handlers — no double attachment.

**Claims stay internal (2026-08-18, second pass — the folded
attribute tier is cut).** The morning pass folded the 08-13
generalized-claims sketch in here as a "class direction" for content
not authored with props in scope; the evening pass killed it. The
attraction of this stage is that there is exactly ONE grammar — a
prop, used in a JSX position — and every rescue attempt for the
attribute tier reintroduced a second one (a `registerClaim` registry
with its own vocabulary; then a `claimAttr` string helper minting
markers in post-processing output, briefly). The load-bearing case
dissolved instead: **interactive elements are JSX — the pipeline
produces content, not affordances.** The chat copy button doesn't
need injecting into the markdown HTML string; the hole thunk
interleaves — prose ships as `innerHTML`, code blocks are real JSX
(`<pre><button onClick={props.onCopy}>⧉</button><code
innerHTML={highlighted}/></pre>`) — and this works inside a
streaming hole with nothing new: the thunk evaluates server-side,
the event marker is an attribute in the emitted HTML, delegation
resolves it at dispatch, and the owner-creation latch is irrelevant
because no per-element scope is needed. Ref props stay out of hole
interiors (they need the lifecycle the latch forbids); interaction
there is event-shaped anyway. The pure rule: **behavior means JSX
with a client prop. Content you won't parse into JSX gets no
behavior** — the escape is parsing it, not a registry.

What this kills as author surface, permanently: the `registerClaim`
public opening, the `data-*` affordance vocabulary and its tier
policy, the forward-polyfill program, the capability/context claim
form. The 08-13/14 sketches survive in git history (and remain the
reference if a future wave reopens the seam — nothing below
forecloses that; it is simply no longer plan of record). What does
NOT die: the element-claim seam itself (`registerElementClaim`,
`claimElement`, `claimElementTree`, `CLAIM_SEAM`) — it stays exactly
what it is today, frozen engine machinery with the router's link
layer as its one public consumer, gaining Stage 6's ref-marker
resolution as a second, *internal* consumer. Unnameable
post-processed content that needs *materialization-time* behavior
(an observer on every element of an injected string) is accepted as
unsupported.

**RC-freeze compatibility (2026-08-13, still binding).** The claim
trio is frozen public API — `@solidjs/web`'s client entry wholesale
re-exports the runtime client, so `registerElementClaim`/
`claimElement`/`claimElementTree` and their semantics (handlers
observe the navigation-relevant set: `a[href]`, `form[action]`) are
in the RC contract, with the router's `setupLinkClaims` as a live
consumer. Stage 6's internal ref-marker claim must route through its
own channel — the frozen `registerElementClaim` broadcast must NOT
widen to observe marker-claimed elements, or every frozen-API
consumer starts receiving element kinds the contract never promised.
Likewise the `CLAIM_SEAM` registered symbol (a flat handler array
shared across separately bundled — potentially differently
versioned — runtime copies) keeps its shape; the marker claim hangs
off its own registered symbol.

**Decide before stable (2026-08-13; the seam is movable during RC,
frozen after).** Two decisions harden at stable regardless of the
attribute tier's death, because the trio is frozen API either way:

1. *The navigation element set.* `a[href], form[action]` is baked
   into the frozen channel's semantics — consumer filters are
   written against it — and it is currently incomplete as a
   navigation contract: `area[href]` navigates, `button[formaction]`
   re-targets a form. Widening after stable changes what every
   registered handler receives. Settle the set during RC, or
   document it as closed and final.
2. *The seam global's shape.* `CLAIM_SEAM` holds a bare array shared
   across separately bundled — potentially differently versioned —
   runtime copies, so stable's shape is the wire format forever.
   Either reshape to an extensible object now, or commit to internal
   marker claims living on a second registered symbol (zero RC
   churn — the recorded lean).

**What died here (2026-08-18):** `$ref` and `frame.refs` as author
surface (the marker/index machinery survives as the internal claim
that resolves ref-prop coordinates); ref-only `Frame` acquisition
for behavior purposes; `$seam` was already dead; and — the evening
pass — the attribute-claim tier as author surface (`registerClaim`,
the affordance vocabulary; see the internal-claims section above).
`Portal` did NOT die — what died is its *addressing* (names through
a frame index): persistent islands still mount through it, fed by a
ref-prop signal, because a mount needs an owner, lifecycle, and
reactive re-targeting that a fire-again claim callback cannot
supply. `$key` is untouched — morph-only identity, no client-facing
role.

**The three load-bearing bolts (flagged spec-before-build in the
2026-08-18 audit; all three settled 2026-08-19 — Stage 6 is
build-ready):**

1. *Marker wire format — settled 2026-08-19: fully-qualified, one
   attribute.* Elements with cross-border behavior positions carry
   one marker attribute (`_bnd`, the `_hk` family) with grammar
   `_bnd="<occ>:<pos>=<row>[,<pos>=<row>]*"` — occurrence id, then
   position (lowercased event name, or `ref`) mapped to a row in
   that occurrence's binding table. Fully-qualified rather than
   ancestry-resolved, deliberately: encoding the occurrence id kills
   the nearest-occurrence-root walk (and its nested-region
   ambiguity) and stays correct for hole-emitted content wherever
   the DOM puts it. All positions on one element share one
   occurrence by construction — minted at one compile position
   during one occurrence render — so the id is paid once per
   element. Dispatch parses on first hit and caches keyed by the
   attribute's string value; morph rewrites invalidate by changing
   the string.
2. *Binding-table supersession — settled 2026-08-19: the risk
   dissolves into an invariant.* Rows are mint-order ordinals
   within one occurrence render (loops mint N rows, one per
   iteration — no compile-time-stable-index scheme survives loops,
   so none is attempted). The invariant: **markers in applied DOM
   always pair with the binding table of the same commit** —
   guaranteed by construction because the morph applier swaps the
   occurrence's table and patches the markup (including `_bnd`
   values on `_key`-preserved rows) in one synchronous step, and
   single-threaded JS means no dispatch interleaves. No versioning
   protocol needed. What remains is dispatch on nodes the morph
   dropped or detached mid-flight: row lookup misses, policy is
   drop + dev-warn (hydration's dead-window answer). Ref claims
   fire only from the post-apply sweep, so refs never see the
   window at all.
3. *Brand and composition rules — settled 2026-08-19: the stub is
   the brand.* A function-valued slot arg arrives server-side as a
   branded frame-function stub carrying its client coordinate —
   that is already what makes render props callable — so the
   evaluation test is stub-or-not, no new detection system. Branded
   → mint a row storing the coordinate (the same stub in multiple
   positions mints multiple rows to one coordinate, matching
   latest-props semantics). Unbranded function under the frame flag
   → empty string + the two-exit dev warning:
   `onClick={debounce(props.onCopy)}` on the server is a
   server-local closure and correctly fails — composition belongs
   on the client, before passing. Spreads: v1 recognizes named
   `ref`/`on*` JSX positions only; the SSR spread helper, under the
   frame flag in dev, warns on handler-bearing keys (static
   warnings are impossible — compilation is context-blind, as
   recorded above).

**Open questions (prototype-decidable).** The ref callback's cleanup
contract (returned cleanup vs ambient `onCleanup` — lean: both,
matching client refs); whether event sugar ships in the same
compiler round or the next; dead-window policy stated as drop
(hydration's answer) with root-replay as the known upgrade; the
per-node attribute check's cost on the shared delegation walk; the
re-fire dedupe contract for the internal marker claim (element-keyed
WeakSet is the obvious shape).

**As built (2026-08-20).** The implementation landed on both repos'
`ref-props` branches; where it diverged from the leans above, it
diverged simpler, and this paragraph is the record.

- *Bolt 1 dissolved into names.* The marker is
  `_bnd="pos=prop[,pos=prop]*"` — event type or `ref` mapped to the
  **client prop's name** (percent-encoded), not a binding-table
  index. Occurrence resolution is not a walk: the sweep that runs at
  every materialization/adoption/morph site stamps each marked
  element with its owning frame (`_$bndFrame` expando), so dispatch
  is expando → frame → `props[name]`, and hole-emitted content
  resolves identically to root content.
- *Bolt 2 evaporated.* With names addressing the frame's LIVE props
  there is no table to supersede — a dispatch after a props change
  reads the new function with no re-render, no version window, no
  misdispatch. The e2e pins this: flipping a signal the prop derives
  from swaps what the same DOM node's click resolves, morphlessly.
- *Bolt 3 shipped as specced.* The frame-function stub is the brand
  (`CLAIM_PROP`, carrying the original prop name for the marker);
  server-local functions in claim positions warn and drop; spreads
  carrying branded stubs warn at the spread site.
- *The compiler gate.* Babel + Rust emit, under `serverComponents`
  (set by the vite plugin's `serverFunctions.components`), a guarded
  hole: `sharedConfig.context.claims ? _$ssrClaim(map) : ""`. The
  gate value is an enum the SC entry points set — stream face
  unconditionally, document face scoped to SC renders — so hydratable
  document SSR outside server components stays byte-identical.
- *Arming is an option, not a global.* The size guard caught the
  first draft publishing `delegate` from the core client entry's
  module scope: that retained the whole event system in every
  tree-shaken subset (the router eager slice tripled). As landed,
  client.js contributes zero top-level bytes — the dispatch hook
  reads the registered-symbol seam from inside the delegation walk —
  and document-listener arming flows as `createFrameHost`'s
  `delegate` option, wired by platform glue to `delegateEvents`.
- *Refs fire owner-scoped, once per (element, prop).* v1 does not
  mint a per-element claim scope, but the sweep runs under the frame
  creator's ownerScope: effects, context, and `onCleanup` work inside
  the callback, with cleanups bound to the FRAME's owner — they run at
  disposal, not at element replacement (amended 2026-08-20; the first
  cut fired bare). Dedupe rides an element expando (a morph that
  replaces the element re-fires on the fresh node; in-place patches
  don't). Refs DO work inside hole interiors — the owner is the
  creator's, minted before the latch, so nothing trips it. Per-element
  scopes (cleanup at replacement) remain the known additive upgrade.
- *Proving case.* The chat demo's streamed markdown renders code
  blocks as JSX with `<button onClick={props.copy}>` — a client
  clipboard handler crossing into server markup that arrives through
  live-hole re-emissions, working mid-stream via the delegation
  path. §9.1 is implemented; what remains for the stage is release
  packaging (compiler binary sync, plugin release with the flag).

### 9.2 Stage 7 design — predictions: one declarative verb (settled 2026-08-18; supersedes the imperative-draft revival, overlays + entries, and the transactional draft)

*Superseded 2026-09-27 by §9.2.2: `predict` was retired before it
was built; Stage 7 is attribute slots. The text below stands as the
search record — the fifth shape died on the same kind of named cost
as the first four (the engine it needed), and §9.2.2 is the
survivor.*

Fourth and, by its structure, final form of this design. The
supersession chain compressed into one night's search once the
machinery was priced honestly, and the search record is the most
valuable thing on this page — four shapes were tried, and each wrong
one died on a *named cost*, which is how we know the survivor is a
minimum and not a mood:

```text
shape                            died on
─────                            ───────
imperative draft (mutate + add)  snapshot/restore/replay machinery —
  (08-14 seed; revived 08-18)    arbitrary mutation of server-owned
                                 nodes needs prior state; property
                                 writes are invisible to observation;
                                 restore must be a morph with property
                                 overrides. Died twice.
declarative patch + Portal       ceremony — mount site + optimistic
  entries (08-16)                store + row authored away from the
                                 action it predicts for.
patch + imperative additive      the split — two grammars for one
  body (08-18, hours)            concept; and a body exists only to
                                 place nodes, which is four words of
                                 vocabulary, not a function's worth.
patch + JSX-valued position      position-as-third-argument grows an
  argument (08-18, minutes)      hx-swap enum outside the patch.
```

The resolution: **placement is only four words, so it fits in the
patch.** One verb, one declarative shape:

```tsx
predict(el,   { checked: true });                              // mutation
predict(list, { append: <li class="pending">{title}</li> });   // creation
predict(row,  { class: "saving", after: <Spinner /> });        // both, one claim
```

The patch vocabulary is the element's JSX attribute surface, applied
by the same code path client JSX uses (`spread`/`assign` semantics):
`class`/`classList`, `style` strings and objects, plain attributes
including `data-*`/`aria-*`, the property-vs-attribute heuristics
(`checked`/`value`/`open` as properties), and the namespaced forms
(`attr:`/`prop:`/`bool:`) for free — **plus four relational content
keys**: `before`, `prepend`, `append`, `after` (the platform blessed
exactly this set: they are `insertAdjacentHTML`'s positions). An
author who can write a Solid attribute expression can write a
prediction; nothing outside that vocabulary exists to learn. Two
carve-outs, both dev-warned: behavior-shaped keys (`ref`, `on*`) are
excluded — behavior is Stage 6's job with its own element-scoped
lifecycle, and a prediction is a statement about state — and
content-destroying keys (`children`, `innerHTML`) are excluded by
the no-snapshot rule. `textContent` stays in with a stated edge: its
baseline is a string, a faithful undo only on text leaves —
predicting it on an element with element children is the `innerHTML`
violation in quieter clothes (dev mode checks `childElementCount`).

**Two rollback regimes inside one shape — why this is convergence,
not compromise.** Every claim a client can make about server markup
is one of two kinds, and they have different capture problems:

- *Mutation* ("this element will look different"). Rollback needs
  the prior state, and the only cheap, sound way to get it is for
  the author to declare which keys they touch — then baselines are
  bounded and captured per-key at apply time (`el.checked` read
  before written). This is precisely the data no other mechanism can
  reach: property writes fire no mutation records, and the morph
  deliberately preserves `checked`/`value`/`open` on matched nodes,
  so an undeclared property prediction would survive its own
  rollback. Declaration IS the rollback data — which is why mutation
  must be declarative, not why it's prettier.
- *Creation* ("new content will exist"). Rollback needs no memory at
  all — removal is the undo — and the engine built the nodes, so
  tracking is free without observing anything. Content-key JSX
  renders under a **transaction-scoped owner** into a
  marker-delimited range at the named position; the morph flows
  around it as foreign (the same skip slot fills use); settlement
  disposes the owner and removes the range.

The design invariant that falls out, worth guarding in review: **no
snapshots anywhere.** Which is also why the vocabulary has a
deliberate hole — there is no `children` key. Wholesale replacement
is mutation-shaped (it destroys server-owned content, so its undo
needs a snapshot). The line, stated for authors: *predictions
decorate and add; they never remove or rewrite what the server
rendered.* If a real case ever demands replacement, it is a
separately priced escalation tier, not a fifth content key.

**Anchors are elements in hand.** No names, no frame handle, no
index: the element arrives through Stage 6 — an event prop's
`currentTarget`, a ref prop's delivery — and entity identity travels
on the element (`data-id`, or the `_key` already present for the
morph). Per-entity ref naming schemes (`$ref={`check:${id}`}`)
dissolve entirely; the only ref props left are containers and
singletons, which retires the old "ref-name volume at HN scale"
wobble. The `_key` substrate is what makes an element pointer a
stable anchor: keyed matching preserves the node across reordering
morphs, so the common case never re-targets. Wholesale replacement
of an anchor is the uncommon case, and the claim engine's re-fire on
the replacement element is the re-target hook — attribute keys
re-baseline and re-apply; content ranges re-mount at their named
position.

**Same transaction wave (unchanged).** A prediction registers in the
current batch like an optimistic store write — visible immediately,
adopted into the action transition when that batch becomes one,
evaporating at settlement. Frames stay the third optimistic
participant beside signals and stores. Success and failure are one
code path: on success the settling morph's records already contain
the predicted state (attribute baselines are written back into
markup that now agrees; the authoritative row stands where the
pending range vanished); on failure the records did not advance and
the same restore/removal exposes them unchanged. Concurrent
transactions clear independently — A settling restores A's baselines
and removes A's ranges; B's predictions stand. Per-lane intent, no
inverse DOM patches.

**Re-assertion rides the claim sweep.** After every authoritative
apply that touches a predicted element — morph, hole update,
attribute record — attribute-key predictions re-capture baselines
from the fresh authoritative state and re-apply, so server updates
land *under* still-active predictions instead of erasing them.
Content ranges don't re-assert at all in the common case: they are
persistent foreign ranges the apply pipeline flows around. Which
repeals the old display-only caveat for them — the nodes are never
recreated, they have a real owner, so content inside a prediction
may be genuinely interactive (pending styling with live bindings, a
retry button that works).

**The settle race, answered by single-flight.** Does the "Sending…"
row coexist with the confirmed row? Under single-flight, no: the
confirming morph and the transaction settling are the same event, so
the range is removed in the tick its prediction comes true. The race
exists only when an out-of-band refresh lands mid-transaction with
the row already committed — a transient duplicate until settlement.
Entity-keyed settlement (matching a prediction to the authoritative
row that fulfills it) is deliberately NOT mechanism — it was the
overlay model's answer, and it required naming schemes this design
just deleted. Accepted, because it is stated. Stage 8's separate
connection needs the causal watermark (§9.3) before the single-flight
guarantee transfers. *(Amended 2026-09-22, §9.2.1: the watermark is
retired; off-response confirmation is convergence, which reopens the
entity-keyed ruling narrowly — see there.)*

**In-flight streaming (unchanged rule).** Authoritative updates do
not wait for optimism: every incoming chunk first advances the
authoritative records, the morph applies them (flowing around
prediction ranges), attribute-key predictions re-assert on the
result. `latest records + still-active predictions = visible DOM`.
One honest note on geometry: a prediction range parked *between*
authoritative siblings floats — it keeps its approximate position
(before its next surviving authoritative sibling) as the morph
inserts and reorders around it, not a guaranteed slot. Position-by-
DOM instead of position-by-model; for pending-row UX, the right
trade.

**Address-scoped (unchanged decision).** A prediction belongs to the
content address of its anchor, captured at write time — the DR-1
answer. Rebinding a mount to a new address never carries the old
call's predictions; rebinding back while the transaction is active
restores them; two mounts of one address show the same prediction.
The tier's honest boundary line stands: **predictions do not span
addresses.** An optimistic toggle against `getTodos("all")` does not
appear in `getTodos("active")`, though the server would reflect it
in both — the frame layer holds markup, not data. When optimism must
span multiple server renders or outlive a transaction, it is
data-shaped and belongs in a client store/projection (rendered, if
it must live inside server markup, through a ref-fed `Portal` — the
persistent-island path in §9.1, which remains available and simply
stops being the blessed path for transaction-scoped optimism).
Site-local state — focus, selection, an open menu — was never
prediction state; it stays with components and Stage 6 behavior.

**The worked case — TodoMVC add + toggle:**

```tsx
// ── server ("use server" component) ──────────────────────────
function Todos(props) {
  const todos = getTodos();
  return (
    <ul class="todo-list" ref={props.list}>
      <For each={todos}>{t => (
        <li $key={t.id} class={t.completed ? "completed" : ""}>
          <input type="checkbox" checked={t.completed}
                 data-id={t.id} onChange={props.onToggle} />
          <label>{t.title}</label>
        </li>
      )}</For>
    </ul>
  );
}

// ── client ───────────────────────────────────────────────────
const add = action(async (title: string) => {
  predict(list(), { append: <li class="pending">{title} <small>Sending…</small></li> });
  await createTodo(title);
});

const toggle = action(async (el: HTMLInputElement, completed: boolean) => {
  predict(el, { checked: completed });
  await toggleTodo(el.getAttribute("data-id"), completed);
});

<Todos list={setList}
       onToggle={e => toggle(e.currentTarget, e.currentTarget.checked)} />;
```

The optimistic row is one line inside the action it predicts for —
the colocation the imperative draft was chasing — and it makes no
attempt to mirror the server row (deliberately pending-styled), so
the "client fork that rots" failure mode has nothing to bite.

**Shipped substrate (2026-08-15, `keyed-morph`) — unchanged.** Keyed
element matching in the morph: `compatible()` requires equal `_key`,
so live element state — typed `value`, `checked`, `open`, focus —
follows the *entity* across reordering morphs. Shipped independently
(it corrected a live defect); here it is what makes element-in-hand
anchors stable and what keeps a prediction on the node it was made
about.

**Machinery ledger (the argument that settled the shape).** Net-new
engine code, all in known territory: the patch applier is the JSX
binding logic `spread`/`assign` already contain, wrapped with
per-key baseline capture; content keys are the fill machinery
(marker ranges, foreign skip — shipped) plus a transaction-scoped
`createRoot`; re-assertion and re-targeting are consumers of the
Stage 6 claim sweep; settlement hooks into the transaction machinery
solid already runs. Nothing from the imperative draft's expensive
tier — snapshots, restore-morph with property overrides, replay-wave
scheduling, per-run disposable roots, mutation capture — survives as
a requirement. dom-expressions owns the applier, ranges, and sweep
consumers; solid-web binds registration to Solid's transactions.

**Open questions.**

- Pre-materialization predictions: `predict` against an anchor whose
  frame hasn't adopted yet (queue until the claim delivers the
  element, or no-op with a dev warning). Lean: queue — actions can
  legitimately race adoption at t=0.
- Content-key naming: `before`/`prepend`/`append`/`after` vs the
  platform's `beforebegin`/`afterbegin`/`beforeend`/`afterend`.
  Lean: ours read better and map 1:1; document the mapping.
- The floating-range geometry above: whether "before next surviving
  authoritative sibling" is stated contract or implementation
  detail.
- Whether repeated `predict` calls on one anchor in one transaction
  merge (last-write-wins per key) or stack. Lean: merge per key —
  matches how authors think about "the predicted state."
- Dev-mode enforcement surface for the discipline line (warn on
  imperative writes to server-owned attributes from claim/action
  scopes).

**Acceptance gate — Server Component TodoMVC (restated).** Port the
existing `examples/todos` beside itself, preserving its delays, ~33%
write failure, per-item retry, bulk actions, filters, and
overlapping transitions. The existing app is the derived
`createOptimisticStore` reference implementation; the port replaces
its authoritative data/render with server-component markup plus
predictions. Pass condition: **every optimistic behavior lands in
`predict` patches (attribute or content keys) or in data-shaped
client state — zero imperative DOM writes, zero selector coupling,
zero vocabulary beyond JSX attributes and four position words.**
Toggle/pending/disabled/error markup are attribute keys; add is a
content key; counters and filter state are data-shaped (slot args /
client signals). Do not publish the API until add/remove/toggle
success and failure, checkbox correction, concurrent and bulk
mutations, retry/error markup, state retention across reordering
morphs (the `_key` substrate: focus, typed values), and clean
hydration all work. The decision criterion beyond correctness is
simplicity parity: if the port relocates the current store's
simplicity into prediction bookkeeping, the abstraction fails.

**Non-negotiable invariant (unchanged):** the frame itself remains
derived. Predictions may temporarily perturb its rendered
projection, but only an authoritative frame record can make that
output durable.

#### 9.2.1 Amendment — settlement is convergence (2026-09-22)

Found while designing Stage 8 (§9.5). The 08-18 text above settles a
prediction "at settlement" and the ordering note made settlement on a
persistent connection Stage 8's problem: "a mutation's transaction
remains open until the separate connection has applied its
authoritative frame version" — a WATERMARK the mutation ack would
name and the address's version would pass. Designing that watermark
opened a question with no good answer — who mints the version — and
the answer turned out to be that nobody needs to.

**The question, and why it has no owner.** On single-flight,
settlement is free: the mutation response carries the regions, and
delivery order is causality. On a persistent connection the mutation
is a separate POST and the live stream is an independent render
reacting to a feed — the client cannot tell WHICH emission reflects
its write, and versions are client-stamped stream ordinals (`bump`),
so a server ack cannot name one. This is "read your writes across a
subscription", and every sync system has answered it:

```text
system              mechanism                                        version minted by      one pipe?
──────              ─────────                                        ─────────────────      ─────────
Meteor DDP          method `updated` sent after its writes reach     connection order       yes
                    the client's subscriptions; latency comp holds
                    until then
Convex              mutation commits at log ts T; the socket           global log position    yes
                    delivers query results ≥ T before the mutation
                    promise resolves
Phoenix LiveView    server-held state; reconnect = remount            connection order       yes
Firestore           `hasPendingWrites` on snapshots until acked        connection order       yes
Linear sync         `lastSyncId`, a global sequence from Postgres;     database               no
                    clients hold and rebase against it
Electric SQL        shape offset = Postgres LSN; a write API returns   database (txid)        no
                    the txid; client waits until the shape stream
                    has delivered that txid
PowerSync           write acked with a checkpoint;                     database               no
                    `waitForCheckpoint` before dropping local state
CouchDB _changes    `since=<update_seq>`                               database               no
Replicache          per-client `lastMutationID`; pull returns the      client counter +       no
                    highest processed per client + an opaque cookie    server ack
Turbo 8 refresh     `X-Turbo-Request-Id` on the write; the refresh     request-id echo        no (causal)
                    broadcast echoes it; client skips its own
SSE                 `Last-Event-ID` resume cursor                      producer               n/a
HLC / Lamport       compare timestamps                                 clocks                 no
```

Five shapes: same-pipe ordering (unavailable — mutations are
separate POSTs; single-flight is the degenerate case), database
sequence (the only one that survives replication lag; costs an API —
the app must surface the sequence), client mutation counters (the
render must know which mutations it reflects — a database sequence in
other clothes), request-id echo (only for renders CAUSED by the
write), and clocks (true on one node, false under replication lag).
The finding: **no system mints a version for data it does not own.**
A candidate that kept versions client-stamped — "causal resume": after
the ack, force a superseding render of each invalidated address and
take ITS ordinal as the watermark — was sound on one primary and
wrong under a lagging replica (the transaction settles against a
render that does not contain the write; the predicted row vanishes
and the real one appears a beat later), and needed an opaque
source-token seam on the ack to be honest. Rejected.

**The resolution: apply `until()`'s principle to markup.** First,
what does NOT change: the 08-18 default stands. A prediction settles
with its transaction, and under single-flight the confirming morph
and the settling are the same event — no condition to express, no
version to compare. What the watermark was FOR is the other case:
confirmation arriving off-response (a mutation whose invalidation
did not cover the address; a fire-and-forget write whose truth comes
back on the live stream). For that case, `until` already states the
principle on the data face: "when does the world confirm this
condition", read from the authoritative view with the caller's own
optimism carved out — your own tentative write can never satisfy
your own ack. The same holds for a prediction: it is confirmed when
the AUTHORITATIVE MARKUP CONVERGES ON IT, and any arrival path
confirms — a single-flight region, the live stream's own emission, a
resume snapshot, another tab's mutation. Stage 7's vocabulary makes
every outcome prediction such a condition:

- A **content prediction with a `$key`** (`append: <li
  $key={clientId}>…</li>`) is confirmed when an authoritative morph
  brings an element with that key. The keyed-morph substrate (`$key`
  → `_key`, shipped 08-15) ADOPTS the predicted node, so there is no
  duplicate window — the same "correlate by key" guidance RFC 06
  gives for optimistic store rows.
- An **attribute prediction** (`checked: true`) is confirmed when an
  authoritative apply asserts the same value. Whether that render
  "reflects the write" stops mattering: the world agrees, and
  dropping the overlay changes nothing. A stale apply that disagrees
  is already handled — the claim sweep re-asserts the overlay over
  it (the 08-18 text).

Why this is strictly better than a watermark, not merely simpler:
under replication lag a stale render cannot confirm anything (no key
match, no matching value), so the prediction HOLDS until a render
that actually contains the write — truth, not time. Nothing rides
the ack. No version has an owner. It composes with `until()` in the
same action: `yield until(...)` over data and predictions held by
convergence share one transaction, one hold, one failure story
(reject → revert). And it matches §9.4's principle — relatedness is
declared, never inferred by infrastructure from co-occurrence;
settlement inferred from render-start time was the same category of
mistake.

**What convergence surfaces that the watermark hid: outcomes vs
indicators.** Not every patch predicts an outcome. `after: <Spinner
/>` and `class: "saving"` are PENDING INDICATORS — the server will
never render them, so they cannot converge; they live for the
transaction's lifetime and drop at its settlement. Stage 7 needs the
distinction: keyed content and attribute values the server is
expected to render settle by convergence; unkeyed content and
indicator attributes settle with the transaction. The 08-18 design's
"baseline-restored at settlement" is the indicator half; the outcome
half is new. Both need a failure floor: `until` has `timeout`, and a
convergence prediction whose truth never arrives should fail the
same way (thrown back at the yield; optimistic state reverts).

**What this reopens, narrowly.** The 08-18 text ruled "entity-keyed
settlement (matching a prediction to the authoritative row that
fulfills it) is deliberately NOT mechanism — it required naming
schemes this design just deleted." Convergence IS entity-keyed
confirmation, so the ruling is reopened — but only for the
off-response case the ruling accepted as "a transient duplicate
until settlement", and without the cost that killed it: the key is
the `$key` the author already writes on predicted content for keyed
morph retention, not a new naming scheme. Two things are NOT decided
here and belong to Stage 7's build: how an action holds for an
off-response confirmation (a yieldable from `predict`, or `until()`
over a prediction's confirmed state — the former is new surface, the
latter needs the prediction to be reactive), and whether convergence
also settles under single-flight (it would be a no-op there — the
same event — so the answer is probably "one rule", but it is not
load-bearing).

**Consequences for the roadmap.** Stage 7 no longer depends on Stage
8 in either direction — it needs nothing from the transport and can
be proved against single-flight, a live stream, or both. Stage 8's
watermark work item is deleted (§9.5). The only version that
survives is the client-stamped ordinal, as stale-guard and resume
cursor.

#### 9.2.2 Amendment — `predict` retired; optimism is attribute slots (2026-09-27)

Recorded from the design conversation the night Stage 8 Part B
shipped. Stage 7 was left for last because it was the stage the
maintainer was least happy with: every other stage of this design
was reached with zero new API (`dynamic` + server functions +
slots + props in JSX positions), and Stage 7 alone invented a verb.
Re-deriving it from the same axioms with Stage 6 and Stage 8 built
found a shape that needs no verb. **`predict(anchor, patch)` is
retired before it was built.** The 08-18 text above and the 09-22
amendment stay as the record of how the shape was found; nothing
in them ships.

**The candidates, and why two lost.**

1. *`predict` (the 08-18 design).* Client borrows server-owned
   attributes for a transaction. Buys retroactivity — optimism
   against any element in hand, no template change — and pays with
   an engine: per-key baseline capture, transaction-scoped range
   owners, re-assertion riding the claim sweep, re-targeting,
   settlement hooks, and every open question listed above. The
   engine lives in the frames client, eager for every server-
   component page whether or not it predicts. Its lineage is
   LiveView's `JS` commands (`JS.add_class |> JS.push`): declarative
   client-side mutations of server markup preserved across server
   patches, minus the transaction that would make rollback
   automatic.
2. *Slot fills owning the row.* Each mutable row becomes a render-
   prop fill (`<props.row $key id completed>{label}</props.row>`)
   rendering its own `<li>` over `createOptimistic*` state. No new
   surface at all, but it is the RSC pole: the client owns the
   rendering of data the server already rendered, and as the
   mutable fraction of a row grows the row degenerates to a client
   component fed the full record — two renderers for one row. Under
   live server components this compounds (the server re-renders
   rows the client also re-renders, every tick). Rejected on the
   single-copy axiom; it is the "client fork that rots."
3. *Attribute slots.* Adopted. Below.

**The shape.** A server component spreads a *called* slot onto one
of its own elements. The client fill receives the occurrence's args
as reactive props and returns attributes; the engine `spread`s them
onto the element. The server owns every node; the client owns
exactly the attribute *values* it declared.

```tsx
// ── server ("use server" component) ──────────────────────────
async function getTodos(filter: Filter) {
  "use server";
  const todos = await db.todos.list(filter);
  const remaining = todos.filter(t => !t.completed).length;
  return props => (
    <section class="main">
      <ul class="todo-list">
        <For each={todos}>{t => (
          <li $key={t.id} {...props.row({ id: t.id, completed: t.completed })}>
            <input class="toggle" type="checkbox"
                   {...props.check({ id: t.id, completed: t.completed })} />
            <label>{t.title}</label>             {/* server content, never data */}
            <button class="destroy" {...props.destroy({ id: t.id })} />
          </li>
        )}</For>
        <props.pending />                        {/* content slot: optimistic adds */}
      </ul>
      <footer><props.count remaining={remaining} /></footer>
    </section>
  );
}

// ── client ───────────────────────────────────────────────────
const [pending, setPending] = createOptimisticStore<{
  byId: Record<string, { completed?: boolean; removed?: boolean }>;
  adds: { tmp: string; title: string }[];
}>({ byId: {}, adds: [] });

const done = (p: { id: string; completed: boolean }) =>
  pending.byId[p.id]?.completed ?? p.completed;

// `yield` is the transaction-safe suspension point (a bare `await` leaves
// the transaction — core/action.ts). The authoritative apply lands inside
// this transaction: single-flight, the response's regions apply before
// the yielded call resolves; multi-flight, `yield refresh(todos)` (or the
// router's revalidation) holds it until the refetched frame has applied.
const toggle = action(function* (id: string, completed: boolean) {
  setPending(s => { s.byId[id] = { completed }; });
  yield toggleTodo(id, completed);
});
const remove = action(function* (id: string) {
  setPending(s => { s.byId[id] = { removed: true }; });
  yield deleteTodo(id);
});
const add = action(function* (title: string) {
  setPending(s => { s.adds.push({ tmp: crypto.randomUUID(), title }); });
  yield createTodo(title);
});
const toggleAll = action(function* (ids: string[], completed: boolean) {
  setPending(s => { for (const id of ids) s.byId[id] = { completed }; });
  yield toggleAllTodos(ids, completed);
});

// `dynamicComponent` is imported from `solid-js`.
const Todos = dynamicComponent(() => getTodos(filter()));

<Todos
  row={p => ({ class: { completed: done(p) }, hidden: !!pending.byId[p.id]?.removed })}
  check={p => ({ checked: done(p), onChange: e => toggle(p.id, e.currentTarget.checked) })}
  destroy={p => ({ onClick: () => remove(p.id) })}
  pending={() => (
    <For each={pending.adds}>{a => <li class="pending">{a.title} <small>Sending…</small></li>}</For>
  )}
  count={p => <strong>{p.remaining - Object.values(pending.byId).filter(x => x.completed).length}</strong>}
/>
```

The three TodoMVC behaviors:

- *Toggle.* `setPending` flips `done(p)`; `<li class>` and `<input
  checked>` update through ordinary bindings on server nodes.
  Success: the authoritative apply morphs the row inside the
  action's transaction, `p.completed` becomes the new value, the
  optimistic entry settles to the same thing. Failure: the entry
  reverts, `done(p)` falls back to `p.completed`, the checkbox
  corrects itself. No baseline is captured because the client never
  borrowed the value — it owns it.

**Both mutation shapes are required (clarified 2026-09-27).** The
fill is identical under router single-flight and under typical
multi-flight; only the *hold* differs, and the hold is the
transaction's existing job. The requirement, stated once for three
arrival paths: *the authoritative apply lands inside the action's
transaction, however it arrives.*

- *Single-flight (router).* The mutation response carries the
  invalidated regions; `applyFrameResponse` morphs before the call
  resolves. Apply and settlement are one event.
- *Multi-flight (typical).* The mutation POST returns; the refetch
  of `getTodos(filter)` is a separate request. It must be an async
  source the SAME transaction tracks — `refresh(Todos)` or the
  router's revalidation inside the action — so the transaction stays
  open until the new binding is delivered and applied. This is
  exactly how `examples/todos` holds today (`yield api.toggleTodo`,
  then `refresh(todos)`). Without the hold, `done(p)` flashes back
  to the old `p.completed` between the POST resolving and the
  refetch landing — which is what the transport did until
  2026-09-27: a refetch resolved at the response header. It now
  settles when the response has applied for a call a boundary is
  showing (see the flicker check below).
- *Live (off-response).* Nothing to hold on; the transaction settles
  when the mutation returns and truth arrives on the stream. `until()`
  on the data face is the author's hold if wanted; otherwise it is
  §9.2.1's convergence case with a possible stale interval under
  replication lag, as for any optimistic store.
- *Remove.* `hidden` on the server-owned `<li>`. Success: the morph
  drops the `$key` occurrence and the fill's scope disposes.
  Failure: `hidden` reverts and the row is back untouched. (Same as
  under `predict`, which forbade removal and used `hidden` too.)
- *Add.* The pending row is client JSX in a pre-placed content
  slot — as it was under `predict`'s `append:` key and as it must
  be: the server has not rendered the row, so nothing exists to
  decorate. The real row arrives from the server; the pending one
  evaporates with the transaction (§9.2.1's `$key` adoption covers
  the off-response case). What is lost versus `predict` is position
  freedom: the slot is where the author put it, not an arbitrary
  anchor at call time.

**Why this is the pole, not a compromise.**

- *Ownership is structural.* An attribute has one owner. The server
  writes it (static, in the template) or the client does (through a
  fill), never both. `predict` needed a dev-mode discipline warning
  for exactly this; here the conflict is detectable at SSR time when
  the fill's output meets the element's static attributes.
- *Transaction-based, with no new machinery.* `createOptimistic*`
  lifetimes do settlement and revert. The whole "machinery ledger"
  of the 08-18 text — baseline capture, transaction-scoped range
  owners, sweep consumers, settlement hooks — goes to zero because
  the client owns the value instead of borrowing it. Overlapping
  actions hold separate lanes as everywhere else in Solid.
- *Live-safe by construction.* A server patch delivers new args; the
  derivation reruns with intent still on top. This is the case
  `predict` had to engineer (re-assertion riding the claim sweep)
  and the delicate part of that design. Here there is nothing to
  hook.
- *Spans addresses.* Intent is client state, so switching
  `getTodos("all")` → `getTodos("active")` mid-flight shows the same
  optimism in the new frame. `predict` was address-scoped by design
  ("predictions do not span addresses").
- *Pay-for-use.* Pages without optimism carry nothing. Row-local
  optimism (a vote button) is `createOptimistic` inside the fill:
  `core/optimistic` + lanes, no store engine. TodoMVC pays for
  `createOptimisticStore` because it has a counter and bulk actions
  — intent shared across fills and written many-at-once wants
  per-key subscriptions. That is the app's cost, not the platform's.
- *Server-rendered at t = 0.* Document SSR runs the fill inline like
  any client component (the hydration-once rule), so `checked` is
  in the HTML before JS with the optimistic store at base state.
  After t = 0 the server never renders fills (post-load responses
  carry content and args only); the client dresses the element in
  the same apply pass, before paint, and the morph diffs around
  client-owned keys so applied attributes survive patches.
- *It returns §5.7 to its literal text.* "Optimistic state lives in
  client slots (which can overlay, badge, strike-through, or hide
  server content)." Attribute slots are that sentence, made
  precise: the slot is an attribute.

**Prior art, for the record.** Datastar is the same ownership pole
reached from the hypermedia side: `data-class:completed="$_pending[id]?.completed ?? true"`
on server nodes over global client signals, re-evaluated across
morphs. Three differences, each of which is the thing we add: the
binding is an expression string in the server template rather than
a function beside the action that writes to it; there is no
transaction — the signal stays set until the server explicitly
patches it to `null` on success AND failure, overlapping requests
clear each other early, and a dead request leaks intent (which is
why their docs steer authors away from optimism entirely); and the
bindings are not server-rendered (they apply after the runtime
walks the DOM — the docs prescribe `style="display:none"` to hide
the flash), so correct pre-JS HTML needs the two-owner situation
this design forbids. LiveView's `JS` commands are `predict`'s
lineage (client ops on server nodes, preserved across patches, no
transaction). Blazor Interactive Server has no client intent at
all — every event round-trips the circuit; its answer to latency is
the persistent connection, not optimism. Theirs are optimistic
*bindings*; ours are optimistic *transactions* expressed through
bindings.

**Against `predict`, dimension by dimension.**

- *Declared* at the call site against any element (retroactive) vs
  in the server template ahead of time. Retroactivity is the single
  thing `predict` has over slots, and it is what forces its engine.
- *Owner of the attribute:* server (client borrows; baseline
  captured, kept per transaction, restored) vs client (server passes
  the value as an arg; no baseline exists).
- *Rollback:* restore baselines vs `createOptimistic` revert.
- *Server patch mid-flight:* re-assert after every apply vs args
  update and the binding reruns.
- *Two elements, one intent:* `el.closest("li")` vs each element
  named in the template (args passed twice — the wrinkle, below).
- *Wire:* `$key` + `data-id` (baseline read from the DOM) vs `$key`
  + `{ id, completed }` — one boolean more per row. The title
  crosses only if it is editable, which needs it on the client
  anyway (the edit input's value); `predict` would have read it
  back out of the label.
- *Engine:* net-new in the frames client vs a marker, SSR spread of
  fill output, claim-time `spread`, morph skipping client-owned
  keys — all existing code paths.
- *Failure modes:* undeclared property writes surviving rollback;
  anchor replaced mid-transaction; anchor not yet materialized;
  repeated predicts needing a merge rule — vs forgot to slot →
  restructure; two owners → hard error. Both slot failures are
  static.
- *Open questions:* every item in the 08-18 list (queue-or-warn
  pre-materialization, position naming, floating geometry,
  merge-or-stack, dev enforcement) is a consequence of borrowing.
  None exists under slots.

Net: `predict` buys retroactivity and one fewer boolean per row and
pays with the entire engine and every open question. Slots buy the
engine back and pay with a template declaration.

**Fit with Stage 6 — the missing row.** §9.1's taxonomy is "one
grammar: a prop, used in a JSX position." Attribute slots are the
row it lacked:

```text
use site         server emits                     client resolves via
────────         ────────────                     ───────────────────
called           slot record (id + args)          a range it renders into
ref position     claim marker on the element      claim engine (per-element scope)
event position   claim marker on the element      delegation (dispatch-time lookup)
called, spread   slot record + marker on element  claim engine (per-element scope) → spread
```

Mechanically it is a ref prop with args and a return value: the
ref's per-element scope and lifecycle (fire on adoption, re-fire on
morph re-materialization, dispose on removal) plus the content
fill's arg reactivity (a patch on a surviving element delivers new
args into the same instance — exactly the behavior refs are
specified NOT to have, and content fills already do). The marker is
the same `_bnd="<occ>:<pos>=<row>"` attribute with one more position
kind beside `ref` and the event names. Nothing about the existing
tiers moves:

- *Event props* stay the cheap tier, unchanged. `onChange={props.onToggle}`
  is the degenerate attribute slot — constant handler, no args, no
  reactivity — which is why it needs no per-element scope and rides
  delegation. A row with only event props pays nothing; a row whose
  attributes must react pays a scope. The events/refs tiering line
  §9.1 drew now has attribute slots on the ref side.
- *Ref props* keep element-in-hand at materialization for what is
  not an attribute: observers, measurement, third-party mounts, the
  ref-fed `Portal` for persistent islands.
- *Content slots* unchanged; adds go through them.

The rules that keep them apart, all static:

- **One owner per attribute key.** Static attribute or event prop on
  the element AND the same key in a fill's output is a conflict —
  a hard error at SSR time, not a warning.
- **`class` and `style` merge in object form.** The server keeps
  `class="toggle"`; the fill returns `class: { completed: done(p) }`;
  `spread`'s classList semantics own only the named classes, so
  ownership is per class name. A fill returning `class` as a string
  clobbers the server's — the same footgun client `spread` has.
- **No attribute slots inside hole interiors.** Refs are excluded
  there (the owner-creation latch forbids per-element scopes in
  live holes); attribute slots need the scope and inherit the
  exclusion. Event props keep working in holes. Optimism inside a
  hole means restructuring it into JSX — already the "behavior means
  JSX with a client prop" rule.

**What survives from the earlier text.** The `$key` substrate
(keyed morph, 08-15) — it is what keeps a fill's scope on the entity
across reordering morphs. §9.2.1's convergence ruling survives for
the one place it still applies: keyed pending content in a content
slot, confirmed off-response by an authoritative morph bringing the
same `$key` (the narrow entity-keyed reopening stands). Attribute
values no longer "settle by convergence" — they are derivations;
the optimistic entry settles with its transaction, and if the server
has not yet converged the binding shows `p.completed` as any
optimistic store does under replication lag, with `until()` on the
data face as the hold. The outcomes-vs-indicators distinction
dissolves: an indicator (`class: "saving"`) is just an attribute
derived from `isPending`, and it drops when the transaction does.
The non-negotiable invariant is unchanged and now trivially true:
the frame is derived; only an authoritative record makes output
durable, because the client never writes server-owned output.

**Costs, accepted.** Pre-declaration in the server template
(attribute and content) — the rule everything else already follows;
retroactive optimism on an unslotted element is "restructure the
server component." The three-layer composition `examples/todos`
gets from one `createOptimisticStore(async () => …)` is written by
hand in the fill (`intent ?? p.value`) because the persistent layer
is the frame's args, not client data; the error side-channel becomes
a second keyed record the fills read. Args passed twice when two
fills on one row need the same value (`row` and `check` above).
N per-element scopes for N optimistic rows — fine at TodoMVC scale,
to be measured at HN-comment scale, and paid only by rows that need
reactivity.

**Spread only, and no compiler change — settled 2026-09-27.** The
spelling is the spread of a called slot, `{...props.check(args)}`,
and it is the ONLY attribute position on offer, for a reason that
is the constraint itself: SSR shares the compiler, and a gated
transform is the one thing this design must not need. Spread is the
one attribute position the SSR compiler defers wholesale to the
runtime. `<input class="toggle" {...props.check(a)} />` compiles
today, unchanged, to

```js
_$ssrElement("input", [{ class: "toggle", type: "checkbox" }, props.check(a)], …)
```

— the spread expression passed through verbatim as a runtime
source, and `ssrElement` already brand-checks its sources (`$PROXY
in s` for stores and views). A slot proxy's call result is one more
branded source: the runtime emits the marker (`_slot`, per the build
record below) and slot record and, at t = 0, runs the fill and
serializes its output as attributes. A single attribute position (`checked={props.checked(a)}`)
would NOT work this way: attribute values compile into template
text through per-kind helpers (`ssrAttribute`, boolean handling,
`ssrClassList`, `ssrStyle`, static folding), many emission sites,
some compile-time — a brand there is a compiler change. Stage 6
needed its compiler round for the opposite reason: handler and ref
expressions are DROPPED at SSR compile time, so the compiler had to
emit the guarded `_$claim`. Spreads are never dropped. The client
face is runtime too — no client compilation of a server component
exists; the claim engine reads the marker and calls client `spread`
in a per-element scope. Both faces runtime-only; both compilers
untouched; parity is free.

**Open, for the build.**

- *Args duplication.* Whether an occurrence can scope args for
  several fills on one element tree, or whether two calls is simply
  the honest cost.
- *Fill-returned handlers.* Apply through client `spread` (Solid's
  own delegated handlers) or route into the `_bnd` binding table so
  server elements keep one event mechanism. Both ride the same
  up-walk; the one-owner rule already prevents double-fire.
- *The flicker check, on both mutation shapes — RUN 2026-09-27
  (`packages/web/test/frames-optimistic-hold.spec.tsx`).* The
  authoritative apply must land inside the action's transaction, so
  `p.completed` flips before the optimistic entry releases; otherwise
  every success flashes back for a frame. **Single-flight holds**:
  `applyFlightResponse` awaits the whole body before the mutation
  resolves, and the fill's trace reads `false/false → false/true →
  true/true → true/true` (server/derived) — the args land under the
  live intent, then the intent releases over agreeing truth.
  **Multi-flight does NOT hold**: the refetch's `handle()` returns
  the binding at response-HEADER time and applies the body detached,
  so `yield refresh(todos)` resolves before any content arrives, the
  transaction commits, the intent releases, and the trace reads
  `false/false → false/true → false/false` — the flash, with the new
  args still in flight. Root cause is the same one #2977 named for
  address switches ("the binding resolves at header time, but the
  header is not an answer"), for the same address: a refetch of a
  call a boundary is SHOWING has no answer until the new content
  applies. **Fixed the same night** in the transport's plain path
  (`frame-transport.ts`, `handle()`): when `host.get(address)` has a
  bound frame, the call resolves when `applyFrameResponse` completes
  rather than at headers — parity with single-flight, which already
  awaits the body. Cold mounts and switches to unbound addresses
  keep header-time resolution (the mount needs the binding to place
  the boundary; the shell gate is their hold). With it the
  multi-flight trace matches single-flight's exactly, and a
  revalidation-shaped refetch (an upstream write re-asking the same
  call) reads `isPending(source)` true until the new content has
  applied — the same tearing #2977 closed for switches, closed for
  the same address. (`refresh()` itself stays verdict-quiet by
  design; its promise is what now settles on apply.) Both mutation
  shapes hold.
- *Off-response adds under live* remain §9.2.1's convergence case.

**Public surface (flagged).** No export is removed — `predict` never
shipped. Added: a fourth use site for server-component props
(attribute fill: a called slot in spread position; `ServerComponent<P>`
widens accordingly) and one marker attribute on server elements
(`_slot`, the `_hk` family — the build record below says why it is
not a `_bnd` position kind), plus two dev diagnostic codes
(`ATTRIBUTE_SLOT_FILL`, `ATTRIBUTE_SLOT_CONFLICT`). No compiler
option, no transform. Everything the client writes is
`createOptimistic*`, already public.

**Acceptance gate — Server Component TodoMVC (restated for the third
time; the gate itself does not move).** Port `examples/todos` beside
itself, preserving its delays, ~33% write failure, per-item retry,
bulk actions, filters, and overlapping transitions. Pass condition:
**every optimistic behavior is a derivation over slot args and
`createOptimistic*` state inside an attribute fill, or client JSX in
a pre-placed content slot — zero imperative DOM writes, zero
selector coupling, zero new client vocabulary.** Toggle, remove,
pending/disabled/error markup are attribute fills; add is a content
slot; counters and filter state are data-shaped. Do not call the
shape settled until add/remove/toggle success and failure, checkbox
correction, concurrent and bulk mutations, retry/error markup,
state retention across reordering morphs (focus, typed values), and
clean hydration are all shown in the port, under both mutation
shapes. The simplicity-parity
criterion stands, and is now pointed at the one place it can fail:
if the hand-written layering in the fills is heavier than the
store's projection in the SPA, that is the finding.

**Machinery ledger.** No net-new engine, no compiler change.
Touched, all existing and all runtime: `ssrElement` (recognize the
branded source among a spread's sources; emit the marker + slot
record; at t = 0 run the fill and serialize its output), the claim
engine (a scope per marked element receiving reactive args), client
`spread` (unchanged), the morph (skip client-owned keys on matched
elements — the same class of exception as foreign ranges). The optimistic engine is
`@solidjs/signals`' existing `createOptimistic`/`createOptimisticStore`,
imported by the app that uses them.

**Consequences for the roadmap.** Stage 7 is "attribute slots," not
"predictions." It is shallower than Stage 6 was — runtime only, no
compiler round, the claim engine plus `ssrElement`; no transaction
machinery, no solid-core changes — and independent of Stage 8 in
both directions.
The size-harness "hydrating + stores" row stops being Stage 7's
floor: a frames page carries the optimistic engine only if the app
imports it.

**Build record (2026-09-27, same night; runtime as shipped).** The
shape above is in `packages/web` behind three test files
(`test/server/frame-binding-slots.spec.tsx`,
`test/frames-binding-slots.spec.tsx`,
`test/hydration/binding-slot-adoption.spec.tsx`). Where the build
departed from the text above, the build is right and the text is
amended here:

- *The marker is `_slot`, not a `_bnd` position kind.*
  `_slot="<occurrence>[ <occurrence>]*"` — the `_hk` family, one
  attribute per element, space-separated when several fills spread
  onto one element. `_bnd` is parsed per DISPATCH (its grammar is
  `pos=prop`, resolved by prop name against live props with no
  record); an attribute slot is an OCCURRENCE — it has an args record,
  identity across responses, and the slot sync's mount/update/unmount
  lifecycle — so it rides the slot system's discovery, not the claim
  system's. Folding it into `_bnd` would have taxed every event
  dispatch on a marked element with a non-event kind to skip.
- *The branded source is the slot proxy's existing return, widened.*
  `slotRange()` (stream face) and the document face's `range()` carry
  `$occurrence`, and the document face's carries `$content` — the
  fill's t=0 return. `ssrElement` recognizes `$slot` among its
  sources in all three shapes the compilers produce: a plain object
  in the array (`[{ class }, result]`), the result of a THUNK in the
  mixed path (the native compiler wraps a spread CALL as
  `() => props.row(args)` — the shape every real call takes), and a
  lone spread (`ssrElement("b", props.x(), …)`, where the document
  face's value is the marker-pair ARRAY). The slot source is
  replaced, in place, by the fill's output (document face) or an
  empty source (stream face), so the walk's precedence rule is
  untouched: the fill's attributes land at the spread's position.
- *`class`/`style` merge is by trailer, not by source.* The fill's
  `class`/`style` are pulled out of its source, the walk skips those
  two keys, and one merged attribute is appended after the walk:
  the component's value (read as the walk would have — the last
  source carrying the key) then each fill's contribution in spread
  order. No double escaping, no parsing of style strings. A static
  `class`/`style` written AFTER the spread compiles to trailing
  markup the merge cannot reach → `ATTRIBUTE_SLOT_CONFLICT` (write
  static attributes before the spread).
- *One owner, enforced at t=0 only.* `ATTRIBUTE_SLOT_CONFLICT`
  (dev, throws) for a fill key any component source also sets, a
  class name both set, or two fills sharing a key;
  `ATTRIBUTE_SLOT_FILL` (dev, throws) for a fill that returns content
  in spread position. The stream face never runs fills, so a
  conflict on a call-driven mount is not seen by the server; the
  document render of the same component is where it surfaces.
- *The client mount is `spread(el, () => fill(args), true)` under a
  per-occurrence owner, always.* The fill runs inside the spread's
  compute — the whole derivation reruns when anything it read
  changes (args, an optimistic store), `assign` diffs per key. Args
  are the same `liveSlotProps` proxy content occurrences get, so a
  re-emitted record updates the instance in place. The
  per-occurrence owner is unconditional here (content fills scope
  only stream-mounted invocations — a live-render fill's ambient
  owner, the reconstructed boundary's content computation, already
  has the right lifetime; see `slotsFor`): an element occurrence
  places no nodes, and the spread's effect must die with the
  occurrence. Fill-returned handlers go through client `spread`'s
  own delegation (the "open" item above closes this way — the
  one-owner rule keeps `_bnd` and a fill off the same position).
- *The morph's exception is ownership, reported by the fill.* The
  fill's output keys are reported each run through `ctx.own` (a
  frame contract: attribute names as the DOM spells them,
  `class:<name>` / `style:<property>` in object form, `class` /
  `style` whole for strings) onto the element (`_$slotOwned`,
  occurrence → names). `morphAttributes` neither removes nor sets an
  owned attribute; for `class`/`style` with owned NAMES it applies
  the server's value and re-imposes the owned names' live state on
  top (a class the fill toggled on stays on through a server class
  change; an owned style property survives the attribute rewrite).
  A replaced element is a consumer change (the fill rebinds on the
  fresh node, see §9.2.3); an unmounted occurrence
  releases its ownership so the element is wholly the server's from
  the next morph on.
- *No regions in attribute slots.* An element occurrence has no
  interior: region discovery and range replacement skip it; a
  server-JSX arg to an attribute fill has nowhere to render and is
  not supported.

Confirmed empirically: a t=0 document adopts the fill onto the
server-rendered element with no re-render (the hydrate spec); the
first client-state change writes through; a keyed morph keeps the
element and every owned value across a server class change and an
args re-emission; a dropped row disposes its fills; both event
delivery and `checked`/`hidden` property-reflected attributes behave.
The test harness surfaced one thing worth knowing: the frames client
binds through the packaged `@solidjs/web` instance (`spread`,
`insert`, `delegateEvents`), so a jsdom spec that renders through
`../src` has two delegation registries and fill-returned handlers
never fire — render through the packaged entry (the spec does). Not
a product issue; one instance in an app.

Still open from the list above: args duplication across several
fills on one element tree (two calls is the current honest cost);
off-response adds under live.

**Acceptance gate, first run (2026-09-28; `examples/todos-server`).**
The SPA's TodoMVC ported as one server component with eleven slots
— nine attribute (`main`, `toggleAll`, `row`, `check`, `retry`,
`destroy`, `footer`, `filterLink`, `clearCompleted`) and two content
(`pending` for adds, `count`) — over the SPA's own API (400 ms,
~33% failure) behind the server boundary, multi-flight shape
(`yield refresh(todos)` after each call). Exercised in a browser
against the dev server, document SSR and hydration included:

- Toggle: optimistic `completed pending` and the count move in the
  same frame; the settle changes only `class` on the SAME `<li>` (a
  mutation observer saw three class writes and nothing else — no
  morph churn, no flash). Failure reverts `checked` and the count,
  leaves `errored` + a titled retry; retry shows
  `errored completed pending` and clears on success.
- Add: client row in the `pending` slot → server row with `_key`
  (the count already adjusted); a failed add stays as an `errored`
  client row and retries from there.
- Remove: `hidden` + `pending` optimistically; the morph drops the
  row when the refetch lands. A failed bulk clear fans out to
  per-row `errored` with `Retry removeTodo`.
- Toggle-all / clear-completed over server-passed id lists; filters
  via the hash as pure client state (`hidden` composed with intent);
  a full reload under `#/active` hydrates clean and applies the
  filter after settle.
- Overlapping toggles (250 ms apart) settled together at the later
  refetch — both optimistic, both correct, but the first's settlement
  was held by the second: the two actions' writes to one
  `createOptimisticStore` share a transition. Core semantics, same
  as the SPA would show; noted, not a slots matter.

Two runtime bugs fell out, both fixed on the branch:
`@solidjs/compiler`'s spread path passed `$key` through unrenamed
(server markup carried a literal `$key`, so keyed morphs lost row
identity; the template path and Babel were right), and `dynamic`'s
kept-resolution delivery — a signal write — ran inside its own
compute when the source is a memo that already settled the call
(this shape, and every hydrated document's first refetch), tripping
the dev owned-scope guard into the error boundary; the address
signal is `ownedWrite` now. Neither was visible from the specs
because they never ran the exact shape end-to-end.

The port is the multi-flight shape only. That is a statement about
the example, not the mechanism: the fills never see which transport
delivered the refetch (the hold is the transaction's, and the
`frames-optimistic-hold` spec pins the single-flight hold with a
content fill), and the single-flight wiring is the router's
(`createFlightDataCollector`, its action runner — the notes
example), not something this stage supplies.

Two typing gaps the port surfaced, both public-surface decisions
taken the same day: `$key` was not declared on intrinsic elements
(the compilers accepted it) — it is now, in `CustomAttributes`; and
`Slot<P>` returns `Element`, which TypeScript will not spread — the
attribute-object return type this called for is superseded by the
next amendment, which is also where the gate's *finding* is
recorded: the fill table came out heavier than the SPA's store
projection, which is the one failure the simplicity-parity
criterion was pointed at.

#### 9.2.3 Amendment — attribute slots, second form: one per data context, bound per position (2026-09-28)

Recorded from the design conversation the morning after the
acceptance gate ran. The gate passed its behaviors and failed its
criterion: `examples/todos-server` needed eleven slot props and a
ten-entry fill table on the client for a row the SPA writes once.
Asking why led to the row's real question — *wrap it in a client
component, or attribute-slot it?* — and both answers worked, which
meant the design had left the choice to taste. Re-deriving from the
question instead of the mechanism found one answer, and a shape in
which the attribute-slot *spread* of 9.2.2 is a special case done
wrong. **The 09-27 spread shape — one slot per element, its return
spread onto that element, the client deciding what it owns — is
retired.** The idea it carried is not: the client still contributes
*attribute values* to server markup, and that is what this form is
named for. The 09-27 text and its build record stay as the record
of how the shape was found; nothing in them ships. Where this
amendment and 9.2.2 disagree, this amendment is right.

**The reframe: a slot is a client render, and it renders one of two
things.** A markup slot's client function returns JSX; the server
places it as a region, and the client owns those nodes. An
*attribute* slot's client function returns a plain object; the
server *consumes* it — binds its properties into named positions
of the server's own template, one call serving every element of
one data context — and the client owns exactly those values. What
the object holds is anything that is not markup: an attribute
value, a class name's condition, a style property, a handler, a
ref — every derived thing a client would compute for an element
the server rendered. (The build called this form "data slots" for
a day, after what the fill returns; it was renamed the same day
because the name misled — the values are attributes of server
elements, the object is only how they travel.) The client renders
JSON, the server renders markup. Both run at t = 0 on the document
face (the server invokes the client function and serializes what
came back into place), both are live afterward through the same
occurrence machinery, and both obey one ownership rule: whoever
produced the output owns it — the markup owner owns the nodes, the
attribute owner owns the properties the template read.

That reframe carries the placement principle §9.2 should have led
with, because it is what the gate was missing:

> **An element lives where the data that creates it lives.** An
> element that exists because of server data is server markup;
> client behavior or client-driven values on it are an attribute slot —
> you never wrap a server-rendered thing to add behavior, you bind.
> An element that exists because of client state alone (an
> optimistic add, a modal, a drag ghost, an editor open over a
> field the server rendered as text) is a client component in a
> markup slot. The boundary moves with the data's ownership, not
> with where the author wanted to write code.

Under it the TodoMVC row is not a choice: the row exists because
the server has a todo, so it is server markup with an attribute slot; the
pending row exists because the client has an intent the server has
not seen, so it is a client component; when the server confirms it,
it *becomes* server markup, and `$key` reconciles the transition.
Every case that was a judgment call resolves the same way — a
`selected` class on a server nav link binds; a search input in
server markup binds; a live-typing filter the client owns entirely
is a client component; a server table's client-side sort indicators
bind.

**The shape.** One attribute slot per *data context* — one call, one
client scope, consumed by any element in the template:

```tsx
// ── todo-row.tsx — no directive, no side ────────────────────
export interface RowBehavior {
  rowClass: Record<string, boolean>;
  removed: boolean;
  done: boolean;
  onToggle: (e: Event) => void;
  onRemove: () => void;
  onRetry: () => void;
  error?: string;
}
export function TodoRow(props: { title: string; row: RowBehavior }) {
  return (
    <li class={props.row.rowClass} hidden={props.row.removed}>
      <div class="view">
        <input class="toggle" type="checkbox" checked={props.row.done} onInput={props.row.onToggle} />
        <label>{props.title}</label>
        <button class="retry" title={props.row.error} onClick={props.row.onRetry} />
        <button class="destroy" onClick={props.row.onRemove} />
      </div>
    </li>
  );
}

// ── server component ────────────────────────────────────────
interface TodoListProps {
  row: AttributeSlot<{ id: string; completed: boolean }, RowBehavior>;
  pending: Slot;
}
export async function todoListView() {
  "use server";
  const todos = await db.list();
  return (props: TodoListProps) => (
    <ul class="todo-list">
      {todos.map(t => (
        <TodoRow title={t.title} row={props.row({ $key: t.id, id: t.id, completed: t.completed })} />
      ))}
      <props.pending />
    </ul>
  );
}

// ── client ──────────────────────────────────────────────────
const rowFor = (p: { id: string; completed: boolean }): RowBehavior => ({
  rowClass: { todo: true, completed: done(p), pending: !!intent.byId[p.id], errored: !!errors[p.id] },
  removed: removed(p.id),
  done: done(p),
  onToggle: e => toggleTodo(p.id, e.currentTarget.checked),
  onRemove: () => removeTodo(p.id, p.completed),
  onRetry: () => retryTodo(p.id),
  error: errors[p.id]?.message
});

<Todos
  row={rowFor}
  pending={() => <For each={intent.adds}>{a => <TodoRow title={a.title} row={rowFor(a)} />}</For>}
/>
```

`TodoRow` is one component, compiled twice like every isomorphic
Solid component always has been. The server passes it an attribute slot;
the client passes it the fill's result directly. It cannot tell the
difference and does not need to: on the server its attribute
positions bind branded stand-ins that serialize at t = 0 and go
live on the client; on the client they are ordinary bindings.
React needs three component categories (server, client, shared)
because its boundary is the component; here the boundary is data
ownership, so the component is neutral by construction and the
decision lives at the call site. Nor is there a "can only exist on
one side" rule for the shared file to obey: the only directive is
`"use server"`, and it marks a call boundary reachable from *both*
sides (the server calls the function, the client calls the stub),
so the import graph is symmetric. The way to break a shared
component is the ordinary isomorphic one — reading `document`
during render — which predates all of this.

**Rules of the shape.**

- *Keys are semantic, positions are structural.* The object's
  property names are the client's vocabulary (`done`, `onToggle`,
  `onRemove`); the template decides what each one *is* by where it
  binds it. Nothing in the object says attribute, handler, or ref
  — the position does. `ref={row.input}` makes `row.input` a ref,
  called with that element; the same property bound at two
  positions is two reads. Position kinds: an attribute (`hidden`,
  `checked`, `title`, `value`), a class name (`class={{ completed:
  row.done }}`), the whole `class`/`style`, a style property, an
  event (`onClick`, `onInput` — the position is the lowercased
  name, as the client runtime derives it), a ref. Text positions
  (`<strong>{row.count}</strong>`) are the obvious next kind and
  are deferred, not rejected (open, below). The vocabulary follows
  the one convention it already lives under: the object is a
  *props interface* (a shared component takes it as a prop), so
  handlers are `on` + intent (`onToggle`, `onCopy` — the position
  names the DOM event, the key names the meaning, as a component's
  `onSelect` does), values are nouns, a ref is `ref`. A convention
  for the reader, not a rule for the runtime: the prefix is never
  read, because the moment it were, the client would again be
  deciding what it owns.
- **A slot property is a JSX attribute value, whole, and nothing
  else.** `class={row.rowClass}`, `hidden={row.removed}`,
  `onInput={row.onToggle}` — never `` class={`todo ${row.done}`} ``,
  never `row.count > 3`, never `if (row.error)`, `row.error && …`
  or `<Show when={row.done}>`, never passed to a server helper.
  The reason is not style: *the server does not have the value.*
  On the stream face a property read is a stand-in with no value;
  on the document face it holds the t = 0 value and nothing later.
  Anything computed from it on the server is computed from nothing,
  and the client — which owns the value — cannot see or update a
  decision the server made. A decision that depends on a slot value
  belongs in the fill (return `rowClass`, not `done`, when the class
  is the decision) or, when it decides whether a node *exists*, in a
  markup slot (the placement principle). Every coercion the runtime
  can see — a template literal, `+`, a comparison, a text child — is
  a dev finding and renders **nothing on either face**, so the
  misuse shows on the first render, not the first refetch. Truthiness
  has no hook: a stand-in is an object and always truthy, so
  `row.error && <button>Retry</button>` puts a retry button on every
  row. That is the one case only the sentence above catches, and why
  it is the sentence to teach — to people and to agents.
- *Spreading an attribute slot's object is an error.* `{...row}` is the
  09-27 shape: the client decides what it owns and the template
  cannot show it. Name the positions. Dev throws (the finding is an
  `error`); a prod build renders the element with nothing from that
  source — the misuse is caught in development, never in production.
- *Reserved keys.* The call's return doubles as a placeable range so
  the same call serves both output types, and the range's own reads
  pass through the proxy: keys beginning with `$` or a digit (the
  walker's index reads), `length` and `slice` (the resolver's copy of
  a placed range), the node keys `t`/`h`/`p`, `then`
  (thenable probes), and the four `Object.prototype` names an engine
  coerces through (`constructor`, `toString`, `valueOf`, `toJSON`).
  Every other string key — `filter`, `map`, `at`, `sort`, `join`
  included — is a property read of the fill's output, on both faces
  (the set is explicit, not "whatever the range has": the document
  face's range is an array and the stream face's is not, and
  `key in range` had let `Array.prototype` answer on one face only).
  A fill output that uses a reserved key is a document-face dev
  finding (`reserved-key`).
- *A stand-in is not an argument.* `props.child({ parentId:
  parent.id })` passes another slot's value as data the server does
  not have — at the top or nested in plain objects and arrays
  (`{ nested: { x: row.done } }`, `[row.done]`; a `Map`, `Set` or
  class instance is the app's and is not walked); the arg carries
  `undefined` at that path on both faces (the record, and the
  document face's t = 0 fill, which must read what hydration will)
  and dev says so (`arg`, with the path — once per stand-in, at its
  first path). A cyclic arg crosses as a cycle. Pass the server's own
  value, or read it in the client fill from client state.
- *A handler position is `on<Event>`.* The marker carries the
  runtime's derivation (`onClick` → `click`), on a template element
  and a spread element alike: under `serverComponents` both compile
  their named `ref`/`on*` to one claim map (`{ click: expr, ref:
  [a, b] }` — duplicate refs merged, a handler tuple kept whole, a
  duplicate handler last-wins) that is read only inside a server
  component's render — the template element's as the guarded
  `ssrClaim` hole, the spread element's as a thunk `ssrElement`
  takes, keyed by the index of the source each attribute sits before
  (`<b {...a} onClick={go} {...b}>` → `{ 1: { click: go } }`) — so
  plain SSR never evaluates a handler expression. A spread's own
  handler keys bind through the same reading, and a handler position
  settles in *source order*, because the marker promises what the
  client binds and the client compiles the same element to
  `spread(el, [a, { onClick: go }, b])`: the last source that *has*
  the key wins (`collectProps` shadows an earlier source's key by
  presence; `merge()` looks a key up with `in`), a named attribute
  being a source at its position — so a key holding `undefined`
  owns the position too, and binds nothing (`<b {...rest}
  onClick={cond ? row.go : undefined}>` binds nothing when `cond` is
  false, on both sides). Refs merge whatever their order (the client
  fires every ref); a nullish ref contributes nothing. A server-local
  function at any of these is a finding (`server-local`) — where it
  is the one the client would bind. `prop:*` positions are not bindable (the server renders
  no properties): a stand-in there is a finding (`prop`) on the
  runtime spread path; the compiled form drops `prop:*` as SSR
  always has.
- *The occurrence is the call, not the element.* `$key` on the call
  is occurrence identity (client state follows the entity across
  responses); `$key` on the `<li>` is morph identity for the node.
  Two keys, two jobs. An occurrence lives while any consuming
  element does; its consumers may change per response (a row gains
  a bound button) without the fill re-running. **`$key` is
  optional.** A call is one occurrence however often the render
  evaluates it: the natural shape puts the call in a shared
  component's prop — `<TodoRow row={props.row({ id: t.id, … })} />`
  — and compiled props are getters, so every position the component
  binds re-evaluates the expression; the first call's proxy answers
  the rest and the record emits once (without this, one record per
  position — the double-data disease). A `$key`ed call repeats by
  name; an un-keyed call repeats by *structural args* once its face
  is known to be data (identical args are an identical fill output,
  so one occurrence for both sites changes nothing on screen) —
  never for a placed range, since two `<props.badge kind="new" />`
  are two ranges, and never for args identity cannot read by value
  (a function, a promise, an iterable). What `$key` adds is identity
  *across* responses: state inside the fill's scope follows the
  entity through reorders and arg changes; without it that state is
  positional per prop, which is right for a stateless fill and wrong
  for one holding an edit draft. Correctness never depends on
  `$key`; values re-deliver with every response either way.

**Granularity — the compiler's, and per position where the shared
component forces it.** A client element with
several dynamic attributes compiles to one effect per element that
reads every value, compares each against the last, and writes the
ones that changed. An attribute slot does the same per occurrence: the
fill runs under one computation, the runtime diffs the bound
positions against the last output, and writes the ones that moved
— `class` flipping to `completed` touches `class` and nothing else,
though `hidden` and `onClick` were recomputed. Plain values are
the floor; getters on the returned object are the idiom for a fill
a *shared component* also consumes on the client (build finding,
09-28). The runtime reads each bound value position inside its
tracking computation, so a getter tracks its own sources and the
object is built once — that is finer than the compiler's
per-element effect, but the reason is not granularity. It is the
client face of the same component: `<input onInput={props.row.onToggle} />`
compiles to one eager read of `props.row.onToggle` in the component
body — a handler position is bound once, not tracked — and `row` is
a prop getter. A fill that computes its values on construction
(`done: done(p.id, …)`) does that reactive read *there*, in the
untracked body, and the strict-read diagnostic names it: the row
would not update. Getters move every value read to the position
that binds it — a tracking scope for a value, event time for a
handler — and the construction reads nothing. So: plain values when
only the server template reads the output; getters when a client
`<TodoRow>` reads it too. Handlers are bound once at mount as a
dispatcher that reads the *current* output's handler, so identity
churn across runs re-attaches nothing. A ref is called once per
(element, property) at mount and excluded from the diff. A
live-delivered arg change re-runs the fill for that occurrence like
any other dependency.

**Wire.** Per occurrence: the args, once (the 09-27 duplication
across per-element fills is gone by construction). Per *consuming*
element: a marker per bound attribute, `_s:<attribute>="<occurrence>:<key>"`,
with class names / style properties appended (`_s:class="row#0001:done=completed"`),
events as `_s:on:click`, refs as `_s:ref` — the `_hk` family; the
occurrence alphabet excludes `:` and the key is percent-encoded onto
an alphabet that excludes it too, so the split is exact. Handler and
ref positions cost the name only. On the document face the values
are the attributes you would emit anyway (`class="todo completed"`,
`checked`): zero overhead over static markup. On the stream face
values are omitted — no fill ran, the client is about to write them
— so refetched markup is slightly smaller than static. The morph
needs no ownership table: an incoming element's own `_s:*`
attributes say which positions the client owns, so the morph skips
them (whole attributes) or re-imposes the owned names (class/style)
and everything else is the server's. The names are the only cost
per-position adds over per-element and the part that compresses
best — every row carries the identical pattern. Tighter encodings
(indices, out-of-band) are available and deliberately not taken:
readable on-element markers are worth more than bytes compression
already removes, and Qwik 2's move to a compact `qwik/vnode` blob is
also why nothing external can read its output.

**What folds in.** Stage 6's behavior claims (§9.1: `onClick={props.
onCopy}`, `ref={props.copyBtn}` — the `_bnd` marker, dispatch-time
resolution by prop name) are the attribute slot with one property and no
data context. They had looked thin for a reason: `ref` never found a
use case on its own, and handlers alone are unstable once you look at
what they attach to — a handler on a checkbox without ownership of
`checked` is the uncontrolled/controlled mismatch (the native flip,
then the refetch morphs `checked` back under a failed or in-flight
mutation), and the row that goes `pending` after its own button was
clicked forces "wrap the row" for the *feedback* of a binding you
were allowed to put on the button unwrapped. Handlers-only yields
"buttons don't need wrapping, checkboxes do." Either a server
element takes no client binding, or the binding carries values;
given handlers are in, values are in, and it is one mechanism. `ref`
returns not because it found a use case but because, under a
position-typed model, *excluding* it is the rule you would have to
teach. So: `_bnd` and `CLAIM_PROP` go; §9.1's three-row table
becomes two rows — *called, placed* (markup) and *called, read at a
position* (data) — and the notes example's search field becomes
`const search = props.search(); <input onInput={search.onInput}>`.
The per-element scope §9.1 reserved for refs is now the
per-occurrence scope every attribute slot has; a handler position is
a listener the client attaches on the consuming element itself —
one dispatcher per (element, event), stable across fill runs, that
reads the occurrence's current output at event time and fans out to
every key bound at that position — and the `_bnd` up-walk goes with
the prop-name lookup it served.

**The compiler round, and why the 09-27 settlement is superseded.**
09-27 chose spread as the only spelling because it is the one
attribute position the SSR compiler defers wholesale to the runtime,
and "no gated transform" was taken as the constraint. That
constraint produced the shape that failed the gate. Per-position
binding needs the compiler at exactly the two places where a value
lands *inside* template quotes: dynamic `class`/`style` compile to
`class="${ssrClassName(x)}"`, and a helper called inside the quotes
cannot emit the sibling marker attribute. So, gated on the
`serverComponents` option both compilers already carry for `_bnd`:
a dynamic `class`/`style` on an intrinsic element compiles to a
whole-attribute hole (`ssrElementAttribute("class", x)`, the helper
the spread path already uses for trailing attributes), and
`class`/`style` object literals are not folded inline there (the
fold would evaluate a stand-in's truthiness). Every other position
already routes through a self-contained helper — `ssrAttribute` for
attributes, the `ssrClaim` hole for events and refs, `ssrElement`'s
walk for spread elements — and those learn the brand at runtime. The
guard is the one `_bnd` introduced; the round is smaller than Stage
6's; plain SSR compiles exactly as before.

**Prior art.** Kent C. Dodds' prop getters (downshift's
`getItemProps({ item, index })`): called once per item, the result
spread across whichever elements make up the item. This is that
shape with the roles inverted across the wire and the spread made
explicit per position — which is what keeps it analyzable and gives
the server the narrow contract. Marko 6's split of one component into
server markup and the client's reactive residue is what the placement
principle produces without analysis: the server template is the
template, the client ships a function per data context that returns
values, and outside client-created entities no markup crosses. Qwik 2
kept handlers on the element (`q-e:click`) and moved structure
out-of-band; the same split, and where we would go if bytes ever
argued for it. React Server Components is the pole this refines: its
answer to a server row with client behavior is a client component
around it, which is where the row template goes, and its three
component categories are the cost of drawing the boundary at the
component.

**Public surface (flagged; nothing here has users yet).** Removed:
`AttributeSlot<P, A>` (09-27, never released), the `_slot` marker,
`ATTRIBUTE_SLOT_FILL`/`ATTRIBUTE_SLOT_CONFLICT`; Stage 6's `_bnd`
marker, `CLAIM_PROP`, `BEHAVIOR_CLAIM_DROPPED`, the frame `props`
option and host `delegate` plumbing that served `_bnd` resolution,
and the direct `onX={props.onX}` / `ref={props.x}` spelling on
server intrinsics (a function-valued prop read at a position is now
a dev error naming the attribute-slot spelling). Added: `AttributeSlot<P, J>`
(`@solidjs/web/frames`, both faces); the `_s:*` marker family; one
diagnostic code, `ATTRIBUTE_SLOT_POSITION` (dev: a server-local function
or a spread where a slot value belongs, a slot value stringified
outside a bindable position, a reserved key in a fill's output);
`$key` on intrinsic elements in the JSX typings. Compiler: no new
option; the `serverComponents` transform widens as above.

**Acceptance gate (restated; the gate does not move, the criterion
now has teeth).** `examples/todos-server` re-ported on this shape
with a shared `TodoRow`, ONE `row` attribute slot for the row's whole
behavior, and pending rows that are not inert — parity with the SPA
means an added todo is toggleable and deletable while pending, which
the client component does with the same `rowFor` the server rows
bind. Pass condition, in addition to 9.2.2's behaviors: the client
carries no markup except what the placement principle requires (the
pending row), the server template shows every position the client
owns, and the fills read as small components rather than a lookup
table — if `rowFor` is heavier than the SPA's `TodoItem`, that is
the finding.

**Open.**

- *Text positions.* `{row.remaining}` as a child is the natural
  fourth kind (TodoMVC's count is one); needs a marker pair in
  content, deferred to keep this round to attributes.
- *Client-created entities without client markup.* The pending row
  is a `<li>` with data holes; the only reason it is a client
  component is that the client must *produce* the node. The
  generalization is a server template stamped once per client item
  (`<props.pending>{p => <li class="pending">{p.title}</li>}</props.pending>`
  with the client returning data, not markup) — the model closing
  in both directions. A separate stage: list identity for client
  items, ordering against server items, supersession by a server
  row with the same key. §9.2.1's off-response adds live here.
- *Actions against pending ids.* A toggle on a pending row targets an
  id the server has not seen; the port sequences it behind the add's
  settlement (an example concern, surfaced by parity).

**Build record (2026-09-28, same day; runtime as built).** The shape
above is in `packages/web` behind three test files
(`test/server/frame-binding-slots.spec.tsx`, both faces;
`test/frames-binding-slots.spec.tsx`, the client binding;
`test/hydration/binding-slot-adoption.spec.tsx`, t = 0 adoption), the
compiler round behind one shared server-components fixture
(`attributeSlots`, Babel and native), and the 09-27 attribute-slot build
— never committed — is gone with its three specs, `_bnd`'s spec and
the `behaviorClaims` fixtures. Web suites 986 / 1262 / 257, Babel
268, native compiler fixtures green. Where the build departed from
the text above, the build is right and the text is amended here:

- *The stand-in is the slot proxy's property read.* One proxy over
  the call's range (both faces): a key the range has, a `$` key, or
  a node key passes through; any other string key answers with a
  `SLOT_VALUE`-branded `{ occurrence, key, value, face }`. On the
  document face the fill's return is classified once — `null`/
  `undefined` or a plain object is DATA (its properties are the
  t = 0 values); a string, an array, a function, or an SSR node is
  MARKUP, and a read off it is a dev finding at the position. The
  classification edge is the `t` key: an SSR node is `{ t }` plus
  `h`/`p` and nothing else, so an object carrying `t` *and* other
  keys is data that used a reserved name (`t` unreadable, the rest
  binds) and dev names it. Reserved, therefore, and checked on the
  document face: `$`-prefixed keys, `t`/`h`/`p`/`then`, and
  Object/Array prototype member names (`length`, `map` — the engine
  calls array methods on the document face's range through the
  proxy).
- *Every attribute helper learns the brand; the compilers touch two
  positions.* `ssrAttribute` (an attribute, a boolean), the
  class-name and style-property helpers, `ssrElementAttribute`
  (whole `class`/`style` — the hole the `serverComponents` round
  adds), `ssrClaim` (events, refs — the Stage 6 hole kept, its
  marker replaced), and `ssrElement`'s walk for runtime spreads all
  recognize a stand-in and emit the marker beside whatever the
  position would have written. A stand-in that reaches
  stringification — a template literal, a text child — is an
  `ATTRIBUTE_SLOT_POSITION` finding; so is spreading the slot's
  return itself, a server-local function at a claim position, or a
  markup-faced read. Findings dedupe per render on (occurrence,
  key, reason, position), because a component's prop getters
  re-evaluate positions and the same misuse would otherwise report
  once per read.
- *A misused stand-in renders nothing, on both faces.* As first
  built, the document face wrote the t = 0 value where a stand-in
  was stringified, placed as text or reached an inline `class`/
  `style`, and the stream face wrote nothing — so a misuse looked
  right on the first render and broke on the first refetch, the
  worst place to find it. Struck the same day: every such position
  renders nothing on either face, and the finding is the only
  signal. The stand-in also defines `Symbol.toPrimitive`, so a
  comparison, arithmetic or `==` (`number`/`default` hint) is its
  own reason, `coerced`, distinct from `stringified` (`string`
  hint): the message says the server has no value to decide with
  and the decision belongs in the fill. Truthiness has no hook — a
  stand-in is an object — which is why the rule above is stated as
  one sentence, and why `@solidjs/web` ships it as a skill
  (`skills/server-components/SKILL.md`, in the package's `files`)
  where an agent writing a server component will read it.
- *Marker grammar as built.* `_s:<attribute>="<occurrence>:<key>"`;
  a class name or style property appends `=<name>`; several names
  bound off one occurrence on one element join with `,`
  (`_s:class="row#1:done=completed,row#1:editing=editing"`); a whole
  `class`/`style` read carries no `=`. Events are `_s:on:<event>`
  with `onInput` lowercased to `input` (the client runtime's own
  derivation; the client attaches a listener under that name);
  refs `_s:ref`. Keys and
  names percent-encode onto `[A-Za-z0-9_.-]`, the occurrence
  alphabet, so `:`/`=`/`,` split exactly. A zero-arg call is the
  occurrence named by the prop alone (`codeBlock:onCopy`, no `#n`) —
  one data context per prop, the chat copy button's shape. The
  document face writes the value where the position would have put
  it and the marker after. A class-name or style-property position
  whose names all resolve empty writes no `class=""` — the marker
  alone says the client owns it; a *whole-value* `class`/`style`
  read writes what plain SSR writes for the value (`class=""` for
  an empty object), so the two faces of the same template agree.
- *Handler positions are one guarded hole per element, as Stage 6
  left them.* The compilers still collect `ref`/`on*` expressions
  into `ssrClaim({ click: expr, ref: expr })` behind
  `sharedConfig.context.claims`; what changed is inside the helper —
  a stand-in becomes an `_s:on:*`/`_s:ref` marker, a server-local
  function is `ATTRIBUTE_SLOT_POSITION`, and nothing writes `_bnd`. The
  arming enum (`CLAIMS_STREAM` / `CLAIMS_DOCUMENT`) is unchanged and
  still what keeps client fill content, which re-enters the zone
  owner, from marking or warning. On the document face the enum is
  armed on a render context *derived* from the page's (prototype
  inheritance, as a Loading boundary's buffered context) for the
  component's subtree alone: the page's own elements after the
  component keep the pre-slot walk, and a late hole minted inside
  re-emits under its mint-time context, still armed. On the client,
  the listeners an occurrence attaches are its own: its end (a later
  response drops it; a positional id now names another row) detaches
  them, so a kept un-keyed element carries one listener, not one per
  occurrence that ever bound it, and a dropped occurrence's handler
  never fires through its disposed fill.
- *The replay-window stamp (frames savings pass C6, option (a)).* On
  the document face an element with an `_s:on:*` position — only
  those; a ref-only or attribute-only consumer carries nothing — is
  written with a bare ` _hk` after its markers (4 bytes, no key). The
  binding runtime is a lazy tier, so the hydration bootstrap must
  queue the element's events until its handlers bind: it queues only
  under a not-yet-completed `_hk` element, and a server component's
  interior (NoHydration) has none of its own. Bare, the stamp is
  nothing's to gather or claim (prefix gathers match keyed values;
  the root's ambient sweep leaves frame interiors to their fills);
  the tier marks the element completed at the bind and drains the
  queue. The stream face writes no stamp — the bootstrap stopped
  capturing at `_$HY.done`, so a response's html has no window to
  keep open.
- *A repeated call is one occurrence per render, on both faces —
  keyed or not.* Found by the first todos port, which emitted eleven
  `sc:slot:…row#<id>` records per row (one per position read through
  `props.row`'s getter); first closed for `$key`ed calls only, with
  a rule that a getter-re-evaluated call must carry `$key`. That
  rule was then struck (same day, the AI-usability review: an
  unenforced rule whose failure is silent duplication is a trap, not
  a rule) and `$key` made optional, as the rules above now say. Both
  proxies keep two per-render maps: occurrence id → proxy for keyed
  calls, registered at the call; `prop + structural args` → proxy
  for un-keyed calls, registered when the face is known to be data —
  at the first property read on the stream face (`slotProxy`'s
  `onData`), at the fill's classification on the document face.
  Args with a getter, a function, a promise or an iterable are never
  compared. A placed range never registers: two identical positional
  markup calls stay two ranges (pinned). No wire change: ids stay
  `prop#<n>`.
- *A data occurrence's nodes are its consumers.* The client's slot
  discovery collects `_s:*` elements into per-occurrence consumer
  lists `[{ element, positions }]` alongside the range walk. The
  occurrence's "nodes" are those elements: a replaced consumer is a
  *consumer change*, and an occurrence no element reads is simply
  not found and unmounts at the sync's end. (No mount's output is
  ever checked for having left the tree — the morph recreates
  nothing, DR-5; "mounted" is the frame's set.) Consumer
  sets compare structurally per sync; a change without an args
  change rebinds in place through a per-occurrence rebinder (the
  fill's computation stays; new elements and positions take their
  current values), independent of the args path that follows.
  `#syncSlots` runs at the end of every flush and scoped to the
  materialized fragment at each segment reveal, so positions inside
  late-revealed content bind when they appear.
- *Binding: values in the compute phase, writes in the effect.* The
  client mount is `createMemo(() => fill(args))` under the
  occurrence's owner, and one render effect per occurrence whose
  compute reads the output's value positions per consuming element
  (attribute, class name, style property, whole class/style) into a
  props object and whose effect phase only `assign`s it against the
  element's previous props. Reading in the compute is what makes the
  getter idiom work — each getter's sources are tracked by the
  binding, not by the fill's memo. Handlers are stable dispatchers
  created once per (element, position) that read the *current*
  output's handler at event time; a ref fires once per (element,
  property). Built the other way first (reads in the effect phase):
  values did not update under getters, which is how the
  compute-phase rule and the Granularity amendment were found.
- *The morph's exception is read off the incoming element.* The
  morph parses the new element's `_s:*` attributes into owned
  positions and, for each attribute it would set or remove, either
  skips it (a whole attribute the client owns) or applies the
  server's value and re-imposes the owned names' live state (class
  names, style properties). No ownership table, no `ctx.own`
  contract: what 09-27 reported per run, the markup states.
- *`AttributeSlot<P, J>` is conditional on `P`.* `(props?: P & { $key?
  }) => J` when `{}` extends `P` — the zero-arg call type-checks —
  and required otherwise. Exported as `DataSlot` for a day; renamed
  with the diagnostic code (`DATA_SLOT_POSITION` →
  `ATTRIBUTE_SLOT_POSITION`) when the reframe above was, so that
  the type, the code, the specs and this section say one thing.
  The wire is untouched: `_s:*` markers, `SLOT_*` exports,
  `sc:slot:` record ids are as they were.
- *No compiler change to the DOM output.* `$key` on an intrinsic
  strips at a DOM compile (already so); the `serverComponents` SSR
  transform is the only codegen touched, and plain SSR output is
  byte-identical to before.

Confirmed empirically, `examples/todos-server` re-ported to the
shape and driven in a browser against the dev server, document SSR
and hydration included: one `TodoRow` on both sides; `row` (per
todo, keyed), `list` and `filters` (zero-arg) attribute slots; `pending`
and `count` markup (the count is the text position the open list
defers); one record per occurrence; hydrated `checked`/
`class`/`hidden` in the HTML before JavaScript and bound with no
re-render; toggle / retry / toggle-all / clear-completed / filters;
row nodes stable across settles; the count right through pending
adds and their toggles; zero console warnings in dev (the strict-read
diagnostic was the tell that found the compute-phase rule). The
notes example's search field (`_s:value`, `_s:on:input`,
`_s:on:submit`, `_s:class="search:active=spinner--active"`,
`_s:aria-busy`) and the chat example's `codeBlock` copy button
(`_s:on:click="codeBlock:onCopy"`, a zero-arg occurrence bound inside
streamed segment content) both moved off `_bnd` and work.

The gate's criterion, this time: `rowFor` is seven properties — four
getters and three closures — against the SPA's `TodoItem`, which
holds the same seven things and the markup; the client ships no row
markup except the pending row, which is `TodoRow` again. The
server template shows every position the client owns. Passed.

Findings from the port, none of them slot mechanics:

- *Pending rows that are not inert* need two things the SPA never
  did. `<For>` must be handed the store's own intent objects (stable
  identity; the default keyed mode) — a spread copy per array change
  remounted every pending row. And a toggle or remove on a pending
  id waits for the add's promise (`inflight` map) and then, if the
  add failed, edits the failed-add error record locally (the todo
  lives nowhere else); the count skips `intent.byId` entries for
  ids that are still extra rows and counts the extras themselves.
- *The shared component's `$key` is on the `<li>` inside `TodoRow`*
  (`<li $key={props.id}>`), not at the call site — the call carries
  its own `$key` for the occurrence. Two keys, two jobs, as written;
  the port shows where each one physically goes.
- *Chat's greeting at t = 0 replays only its first paragraph.* Not
  this work: reproduced on the branch's HEAD with the tree stashed.
  Recorded here so the next reader does not chase it into slots.
- *One flake, run to ground.* Two early browser runs of the chat
  example never invoked the `codeBlock` fill (no marker was bound);
  after a web rebuild and a cleared Vite dep cache, three
  consecutive runs bound it. The alternative that would have been a
  bug — a race between the segment reveal's scoped sync and the
  copy button's arrival — was tested rather than argued: jsdom
  specs for an occurrence whose only consumer arrives in a segment
  revealed after the record and the first flush, in a live hole's
  re-emission, and in a hole that re-emits before its segment
  reveals, all bind (`test/frames-binding-slots.spec.tsx`); and
  the server emits the marker on every sweep of a live hole with an
  unrelated document render interleaved
  (`test/server/frame-binding-slots.spec.tsx`). The runtime is
  clean in every ordering the model has; what the two runs saw was
  a Vite dep cache holding the prebundled client from the
  stash-and-rebuild experiment (`.vite` was cleared only on the
  final restart). Closed as an environment artifact — and it left
  a finding: the failure was *silent*. Every misuse in this model
  reports on the server; the one failure that reaches a user — a
  marked element whose positions never bind, so a button does
  nothing when clicked — reported nothing. The frame client now
  names it (`ATTRIBUTE_SLOT_POSITION`, reason `orphan`, once per
  occurrence per frame) at the point `#syncSlots` classifies the
  occurrence: no fill resolves for the prop (`why: "fill"`), or a
  *called* occurrence has no args record once records can no
  longer arrive (`why: "record"` — the producer emits the record
  ahead of the markup that reads it, so a missing one is the
  protocol out of step, never the fill; a bare occurrence has no
  record by design). Behavior is unchanged in both cases. Honest
  limit: the flake's own shape — a *stale client* — is the one
  skew no client check can see, because the stale client lacks
  the check; the finding covers the newer-client, dropped-record
  and id-mismatch shapes, and the missing-prop misconfiguration.

Still open from the list above, unchanged: text positions;
client-created entities without client markup; actions against
pending ids as a general concern (the port's sequencing is an
example's answer).

#### 9.2.4 Amendment — binding slots: the fill runs once (2026-09-29)

Design: `documentation/archive/plans/binding-slot-execution.md`. Two slot
kinds, named for what the server does with them: a **template
slot** (`Slot<Args>`) is placed and the client fills it with
markup; a **binding slot** (`BindingSlot<Args, Bindings>`, until
now `AttributeSlot`) is called, and the server binds the returned
object's properties at positions — attributes, class names, style
properties, handlers, refs — and never branches or computes on
them (a stand-in is always truthy). No alias for the old name.

**Why.** 9.2.3 ran the binding fill in `createMemo(() =>
fill(args))`: a top-level read in the body tracked, so an eager
fill re-ran on every change and disposed whatever its body had
created — a signal, a memo, an `onCleanup` — with it. The template
fill ran once, untracked, under its occurrence's owner. Same slot
border, two execution models; the binding fill that `hackernews`
wants (a signal in the body, getters over it, a handler) worked
only because its memo happened to track nothing.

**The model.**

- *One call, one scope.* The fill runs once per occurrence,
  `untrack(() => fill(args), label)`, under the occurrence's owner,
  with live args — as a template fill and a component body run.
  State created in the body lives as long as the occurrence. A
  top-level read is a one-time read, and dev names it
  (`STRICT_READ_UNTRACKED`, "the \`row\` binding-slot fill"); getters
  are the reactive form, as on a component's props object.
- *An object only.* Arrays, DOM nodes, functions and async values
  are the `fill-shape` finding at runtime (async values newly
  named) and a `SlotError<reason>` at the type level:
  `BindingSlot`'s return is `SlotOutput<J>`, which is `J` for a
  plain object without a `$`-prefixed key and a branded error
  otherwise, so the mistake fails both where the client passes its
  fill and where the server reads the slot.
- *One render effect per occurrence* for the value positions,
  unchanged: a getter's change re-reads the occurrence's positions
  and `assign` writes only the one that moved. Per element was
  considered and dropped — more effects to save getter re-reads.
- *Handlers and refs bind once, through `assign`.* Read once,
  untracked, when an element binds, and handed to
  `assign`/`assignProp` as client JSX hands them: delegated for the
  events it delegates (so a handler's `stopPropagation()` no longer
  stops a native ancestor listener, as in client JSX), tuples,
  `dispatchAsInteraction`. The frames-own listener and its
  dispatch-time read of the current output are gone. A handler
  position names one key (last wins, as the server already
  emits); several keys at one `ref` position still fan out through
  a stable dispatcher. Delegated slots are released only by the
  occurrence that set them, so an element moving between
  occurrences keeps the incoming handler.
- *A server-side handler tuple is a finding.* `claimEntries`
  flattened an array at every position, so
  `onKeyDown={[row.key, 1]}` dropped `1` silently and
  `[row.key, row.data]` emitted `data` as a second handler. Arrays
  now flatten at `ref` only (merged refs); at a handler position
  the array binds nothing and raises `BINDING_SLOT_POSITION`,
  reason `tuple` — the tuple belongs in the fill, which
  `assignProp` binds.
- *Template fills get the same label.* They run under
  `untrack(fn, "the \`comment\` template-slot fill")`. Found on the
  way: only a streamed invocation was untracked before (inside
  `runWithOwner(fillOwner, …)`); a live render — reveal-boundary
  content, a non-adopted mount — called the fill inside the
  ambient tracked computation. Both paths are untracked now.
- *Names.* The diagnostic code is `BINDING_SLOT_POSITION`
  (was `ATTRIBUTE_SLOT_POSITION`); the specs are
  `test/server/frame-binding-slots.spec.tsx`,
  `test/frames-binding-slots.spec.tsx` and
  `test/hydration/binding-slot-adoption.spec.tsx`. The wire is
  untouched.

This supersedes, in 9.2.3: the `createMemo` mount and the
dispatch-time handler read ("Binding: values in the compute
phase"), the per-(element, event) listener that fans out to every
key ("What folds in"), and "a live-delivered arg change re-runs
the fill" — an arg change now moves the getters that read it.
Deferred: a fill returning an accessor (one effect over a whole
object); it is an error today, so adding it later is not breaking.

**Findings.**

- *One example fill was eager.* `todos-server`'s `filters` built
  `{ all: props.filter === "all", … }` in the body and relied on the
  memo re-running; under run-once it would have frozen at the
  first filter. It is getters now, like its siblings `rowFor` and
  `listFor`. The design's pre-check had cleared the examples; it
  missed this one.
- *A spurious dev warning is gone.* The ref dispatcher read the
  memo's output inside `assign`'s effect callback, which raised
  `STRICT_READ_UNTRACKED` ("an effect callback") for any fill with
  a ref; refs are read once, untracked, at bind now.

#### 9.2.5 Amendment — binding slots: text positions (2026-09-29)

Design: `documentation/archive/plans/text-positions.md`. A binding-slot
value placed as a child — `<strong>{list.remaining}</strong> items
left` — is a position, like an attribute: the server writes the
t = 0 value on the document face and nothing on the stream face,
and the client owns the text from there.

**The model.**

- *A marker pair around the value.*
  `<!--_s:t=<occurrence>:<key>-->` + text + `<!--/_s:t-->`. One
  marker cannot work on either face: on the stream face the value is
  empty, so there is no text node to find; on the document face it
  merges with static text beside it (`3 items left`). The end marker
  bounds the range on both. The entry is `slotEntry`'s encoding, and
  occurrence ids are already encoded for comment contexts, so the
  entry cannot close the comment. A child among siblings sits inside
  the compiler's own `<!--$-->…<!--/-->` insert range, as any dynamic
  child does.
- *Primitives only, as a client insert renders them.* A string or
  number renders (escaped on the server, `node.data` on the client);
  `null`, `undefined` and booleans render empty. Anything else — an
  object, an array, a node, a function — is the client's
  `text-shape` finding and clears: markup belongs in a template
  slot. A read off a fill that returned markup keeps the `markup`
  finding and emits an empty pair.
- *Both server walkers emit it.* `resolveSSRNode` (live holes,
  element children) and `tryResolveString` (a `ssr()` hole's sync
  path — `renderToString`, a component's `children`). The compiled
  template is unchanged.
- *Discovery rides the slot walk.* `collectSlots` already visits
  every child of server-owned markup; a start marker registers
  `{ pos: "text", key, start }` on its parent element's consumer
  entry for the occurrence — the entry its attribute markers
  opened, if any, so an element is one consumer however its
  positions are spelled. Two entries for one element would each
  treat the other's handler as released. `consumersEqual` compares
  `start`: a pair the morph re-creates is a consumer change.
- *The occurrence's one effect writes it.* Text values are read in
  the compute phase beside the other value positions and written
  into the range's one text node, created between the markers when
  absent. A primitive-only write is attribute-shaped, so it needs
  no effect of its own.
- *The morph keeps a pair it meets again.* An incoming start marker
  meeting an old one with the same data skips both ranges, keeping
  the old interior — the text analogue of the same-slot-range
  skip. Anything else reconciles as ordinary nodes; the consumer
  change that follows rebinds the owner. No relocation index: the
  interior is one text node the owner rewrites on rebind. A pair
  the server stops emitting is the server's again and gets no final
  write, as a released attribute.

**The raw-text rule.** A binding value is never the content of a
raw-text element — `<textarea>`, `<title>`, `<style>`, `<script>`
— where a comment is literal text and the markers would land in the
content. `<textarea>` binds `value=`; a style binds a style
property. Stated, not checked: the resolver does not know the
parent, and a compiler check would add a code path to every SSR
output (the SSR compile is one compile; `serverComponents` is a
setting on it) for a misuse only server components can make. In
`<textarea>` and `<title>` a violation shows on first render; in
`<style>` and `<script>` it can fail silently.

This supersedes, in 9.2.3: text positions "deferred, not rejected"
("Rules of the shape"), "a text child" among the coercions that
render nothing, and the open item; in its build record, "placed as
text" among the misuses. The `text` finding reason is retired. The
rule's sentence widens with it: **a slot property is a JSX
attribute value or a text child, whole, and nothing else.**

#### 9.2.6 Amendment — binding slots removed (2026-10-16)

Binding slots (§9.2.2–§9.2.5) are removed. What went: `BindingSlot`
and its `SlotOutput`/`SlotError` types, the `_s:*` position markers
and the `<!--_s:t=…-->` text pairs, the server stand-ins
(`slotValue`, `SLOT_VALUE`), the compiled `ssrClaim` hole and the
claims arming behind it, what the `serverComponents` compiler option
compiled (Babel and native still accept the option, and ignore it),
the lazy bind tier (`@solidjs/web/frames/bind`) and its `"bind"` tier
announcement, and the `BINDING_SLOT_POSITION` diagnostic. A slot is
one thing again: a client component the client places at a position
in the server's markup (`<props.x />`), with its `slot:<id>:start/end`
range, its args record and its keyed `$key` repeat collapse
unchanged.

Client behavior on server markup is a client component in a slot: a
form `action` for a mutation, a fill that owns the control, or — for
many identical controls inside a live hole, where a slot per control
would latch the hole — one slot occurrence that delegates from the
document (`examples/chat`'s Copy button). The cost is the one binding
slots paid for: a click on server markup before that occurrence
mounts does nothing, where the bind tier replayed it. §9.2.2–§9.2.5
stand above as the record of what was built and why; where they and
this amendment disagree, this amendment wins.

### 9.3 Stage 8 seed — connection-shaped transport (2026-08-17)

Recorded from the design conversation; nothing here is built (the
design that grew from this seed is §9.5, 2026-09-22). The
stage shrank three times during the pass, each time by discovering
the capability already existed — what remains is a continuation story
and a contract with failure, not a transport feature.

**Scope split (decided the same night).** Server-component liveness
(this section) is distinct from the data-API question: what a
top-level async iterator returned from a plain `"use server"` call
means as a Solid data primitive (consumption semantics, SSR, sharing,
reconnection). The data layer is prioritized FIRST and investigated
separately; the frames value tier should ride whatever it decides.
This seed covers the frame/markup face only.

**No new APIs — a connection is a response that doesn't end.**
`"use server"` is untouched on both sides. The component not
terminating is the entire liveness declaration, and it is observed,
not configured: the stream face already waits on reactivity, because
every live server source is await-shaped — a projection over a feed
sits on a pending `next()` between events, a generator holds an
outstanding yield, the retry loop holds an unsettled promise. There
is no "subscribed but nothing pending" state (raw post-flush writes
are already forbidden), so "waits on pending" and "waits on
reactivity" are the same wait, and a component over an infinite feed
would hold its response and keep emitting today. Stage 8 is the
warranty on that accident, plus the pieces below.

Configuration therefore lives at the edges, where config already
lives: the server entry owns the operational envelope (carrier
framing, hold caps, idle timeouts — per-route), the client host owns
reconnect policy (backoff, a knob beside retention). Because
reconnection is re-invocation, every cap is a QoS dial, not a
correctness switch: a 30-second platform limit produces a 30-second
resume cycle — chattier, still correct — degrading in the
pathological limit to long-polling, emergent and never implemented.

**Carrier is content negotiation.** *(Superseded 2026-09-22, §9.5
Wire and RFC 10 "`live(fn)`", Framing: every live response is framed as
server-sent events — no per-entry choice, no configuration, nothing
negotiated by the client.)* The invocation is a
POST whose response body is the record stream; "use SSE" is a response
*framing*, not a channel. The entry opts in (`carrier: "sse"`),
Content-Type carries the decision, the client picks its decoder off
the header. SSE framing, NOT the EventSource API (which cannot POST,
and whose auto-reconnect we do not want — the host owns resume): what
SSE buys is the middleboxes — proxies and platform load balancers
that buffer opaque chunked responses pass `text/event-stream`
unbuffered — plus comment-line heartbeats against idle timeouts, and
an `id:` field that is a natural home for the watermark. Live
responses ship `Cache-Control: no-store` (a cached clone of an
unbounded stream outlives its page). WebSocket stays deferred until
proven necessary — upgrade handshake, bidirectional, the client must
know a URL: the one carrier that would cost API.

**Taxonomy: promises for eventual, iterators for persistent.** Every
persistent thing the system already built is iterator-shaped —
container traces (snapshot + patch iterable), generator components,
live-hole re-emissions, the record stream itself. The only
promise-factory is the retry loop, correctly, because it names an
EVENTUAL value. Persistence and eventuality are the two async kinds;
promise factories masquerading as persistence should not exist.

**Resume is supersession, not continuation.** Iterators are not
seekable; re-invocation replays from the start. So a resume is a
SUPERSEDING RENDER of the address, never a continuation of the old
iterator: fresh snapshot from durable state, morph converges,
identical regions no-op, retained element state follows `_key`.
Value-tier iterables get fresh-instance supersession — the resumed
render's args replace the old ones, a client `For` re-renders from
the new iterable, nothing appends twice. Cursors (true positional
resume for sources with real sequence numbers) are an opt-in
optimization, never the baseline, because the baseline must hold for
sources that have none. The re-derivability line, sharpened: **if
losing the transport loses the value, the value belonged in durable
state, not in the iterator.** An in-flight LLM generation is eventual
wearing iterator clothes — its durable form (the message row) is what
a resume renders; the lost tail is app semantics, not framework
failure. Dev-mode chaos reconnect is the enforcement.

**Settled emission — progressiveness is consumer-relative.** The
client's async-holds-latest rule, applied at the emitter: do not
stream the settling journey to a consumer already holding content.
The progression — fallbacks, partial reveals, loading states — is UX
for an empty screen, not data; a resuming consumer has no empty
screen. Same render, two emission policies, selected by the request
itself (a resume request carries "I hold version N"; that bit IS the
selector): fresh consumer → progressive, today's streaming; resuming
consumer → render quietly to the existing settlement latch, emit one
converged snapshot, keep the sink open. Regression never hits the
wire — which retired the client-side version-floor guard an earlier
draft of this seed needed.

**Quiet resume contract.** A resume is lifecycle-silent: the host
resume loop runs OUTSIDE transitions (no `isPending` pulses on a
platform's 30-second cycle), retained content keeps boundaries
revealed (first-content gating and async-holds-latest already
guarantee no fallback flash), and a resume's own settlement settles
nothing transaction-shaped — predictions hold to their watermark,
never to the resume.

**Watermark = cursor.** A mutation ack carries "reflected as of
version N"; the transaction and its overlays hold until the
address's version passes N — whether that version arrives on the
original response, a live stream, or a resume snapshot. The same
"I hold version N" is the resume request's emission-policy selector.
Requires per-address versions monotonic across responses; the
address-resident store is the authority.

**Document face: bounded by a window, not by detection.** Persistence
cannot be detected — a feed's pending `next()` is byte-identical to a
finite generator's, and "will this settle?" is the halting problem —
so it is DEMONSTRATED instead: the document window (an entry-level
knob) closes the document response, and whatever outlives it is
persistent by demonstration. Eventual = settles within the window;
persistent = outlives it — an operational taxonomy, the same rule as
any transport cap. **Default = no window = today's
wait-for-full-settlement**: bounded generators stream their whole
progression into the document (full content, SEO) exactly as now;
nothing breaks. Setting the window is the opt-in to live-at-t=0, and
is REQUIRED there — an unbounded source with no window holds the
document open forever (tab spinner, `load` never fires, buffering
proxies, unflushed serializer state). At the window: clean close at a
record boundary, final sweep, a live-marker bit on frames whose
bindings remained open; adoption sees the bit and starts the resume
loop. The document is just the transport that ends first and most
predictably; the gap between close and resume is covered by the
settled snapshot (self-healing — no missed-event protocol). Honest
cost: one extra server render per live frame per page load — the
seam where per-address fan-out slots in later if it ever matters.

**Work items (the whole stage, current best understanding):**

1. Emission-policy selector on the frame render (progressive vs
   settled), driven by the request's "I hold version N".
2. Host resume loop: re-invoke on response death, backoff, outside
   transitions.
3. Fresh-iterable supersession proven on the resume path (existing
   rule; needs the test).
4. Watermark on mutation acks + monotonic per-address versions.
5. Server teardown on client disconnect: response abort cancels the
   generator and disposes the render — without this, every abandoned
   tab leaks a server loop.
6. Document window + live-marker bit + adoption-triggered resume.
7. Open surface question: expose connection state on the frame handle
   (a `connected` signal for "reconnecting…" UI) — small, additive,
   undecided.

Deliberately absent: any client authoring API, any server authoring
API, any subscription registry, any cursor protocol, WebSocket.

### 9.4 Batching seeds — relatedness decides atomicity (2026-08-22)

Recorded from the design conversation around router PR 554
(`batchedQuery`); nothing here is built. Three related findings, one
principle.

**The principle: atomicity follows relatedness, and relatedness is
something only the author can declare.** An author-declared batch
("these calls resolve together from one source" — one `WHERE id IN`,
one render pass) may settle atomically; that IS its semantics, and
there is no "slowest member" because there is one shared latency.
Infrastructure-observed co-occurrence (calls that merely happen in
the same tick) may share a CONNECTION but never a COMPLETION — atomic
settlement there couples unrelated latencies nobody consented to. A
mechanism that is declared by infrastructure but settles atomically
is claiming a relation nobody asserted; reject it on sight.

**Data batching (router-side, for the record).** The Svelte-style
server-resolver shape (`query.batch`: fn returns a lookup closure the
framework applies per-arg) is UNAVAILABLE here: a server function's
top-level function return already means "server component" — the
strictest protocol position we have — and no out-of-band flag should
overload it. The viable shape is the original PR's: the batch fn is a
plain server function (array in, ONE serializable value out, ships
once), and the per-caller lookup is a client-side pure derivation.
That makes batching pure caller-side promise coalescing — no wire
fact, nothing for this repo to declare — so it lives in the router
beside `query`, with two fixes owed: the collection queue must be
request-scoped on the server face (module scope = cross-request
bleed), and per-arg calls should key into the query cache
individually. Emergent win: a revalidation sweep's refetches
auto-coalesce.

**Server-component request grouping (transport seed, hold until
proven).** N same-tick SC invocations COULD ride one request: the
response side already multiplexes (records carry the producing
frame's id — regions, single-flight bodies, and the document face all
prove one-stream-many-components), so only the request-side
invocation shape is missing. Each batched entry keeps its own
`frameAddress(id, args)` — transport aggregation, identity untouched.
Per the principle, the batch shares the pipe, never the completion:
each component's shell flushes when IT renders (shell-gating
discipline already guarantees sync shells), and the one
implementation trap is buffering the batch response, which would
silently convert shared-connection semantics into atomic-completion
semantics. Held because the heavy cases are already covered (t=0 by
the document, mutations by single-flight). _Corrected 2026-09-23:_
this seed once also said Stage 8's persistent connection would
dissolve the question; Stage 8 settled as one event-stream response
per live source with nothing shared between them (§9.5), so there is
no pipe for grouping to ride and Stage 8 addresses none of this.
Coincident bounded reads after load remain uncovered. Discussion
#3603 (opt-in batching for server functions) proposes the request
side; the bar stated there is that per-URL `GET` reads and
many-per-request batching are two read models and core has picked
the first, so grouping has to justify itself as a second one, and
a serverless invocation count is a platform cost model — the same
argument declined for `hold`.

**Multi-component returns — object-first (designed, unbuilt).** A
server function returning `{ header: SC, feed: SC }` is
author-declared relatedness for components: one call settles
atomically (its semantics), each value is its own independently
addressed boundary. Mechanics discovered during the pass: the
serializer is ALREADY depth-agnostic (`ServerComponentPlugin` tests
the brand, not the position) — the top-level restriction lives
entirely in the two branding transforms (`frameTransformResult`,
`frameTransformDirectResult`), so the wire face is nearly free. What
it actually costs is identity: DR-1's "one call, one address" becomes
"one call, one address SPACE" — elements sub-addressed
`(fn, args, key)` — and the mount-identity half (per-function
placeholder memoization, the equals-gated dynamic, adoption) must
become per `(function, key)`. Objects first because property names
are stable sub-keys for free; ARRAYS are deferred until element
keying is author-declarable, because index-keyed identity
misattributes content stores on reorder — the keyed-morph lesson
repeating at the boundary level. What it buys is a real capability,
not sugar: client-side compositional control over server-rendered
units (hold the references, lay them out, filter/reorder/paginate
locally) while each unit stays server-owned, addressable,
refetchable, morphable — the thing "one component rendering a list
internally" structurally cannot do.

**Amendment (same night): the shared-query pattern eats most of the
motivation.** "Isolated components sharing one query" does NOT need
multi-returns: siblings take plain args and each AWAITS the same
declared query inside — request-scoped dedupe already collapses N
awaits into one fetch on the document face, and the request-grouping
seed above extends that to client-driven mounts (one request → one
request scope → one query). Addresses stay plain-data-keyed, each
unit independently refetchable, shell-gating owns each settle. (The
promise-as-argument variant of "fetch outside, await inside" is an
ANTI-PATTERN at the call border: promises are not address material —
every refetch mints a new identity and churns the content store.)
What object returns still uniquely own after this: the mixed
`{ data, card }` shape (machine data + its rendered presentation as
one atomically related value — the map/canvas/editor case), and
single-shot relatedness that cannot be re-derived through a query.
The identity work should wait for THOSE to bite, not for layout
cases the shared-query pattern serves.

**Don't await in the server function body — closure capture is the
preload (the actual insight of the conversation; the readings below
it were derived en route and stand on their own).** The idiom every
simple example teaches —
`const data = await db.query(id); return props => <div>…` — holds
the ENTIRE component hostage: the function hasn't resolved, so the
frame element, the shell, the stream's first byte all wait on the
query. The body can initiate WITHOUT awaiting and return
immediately; the pending promise rides in the CLOSURE (which never
crosses a serialization border — the address-material objection does
not apply), and the component consumes it through machinery it
already has: value tier, holes, `Loading` boundaries, shell gating.
Body = initiation scope, component = consumption scope. Authoring
rule for docs and snippets when that workstream opens: **await for
decisions (auth, redirect, branch), initiate-and-capture for
presentation** — the awaited form should be the exception that
signals "nothing below is valid without this."

This also RESTORES the strongest motivation for object returns,
which the shared-query amendment above had argued down: one body,
one un-awaited initiation, N returned components sharing the
closure — `const stats = db.bigQuery(range); return { kpis: () =>
<Kpis data={stats}/>, alerts: () => <Alerts data={stats}/> }` — one
db call, independently addressed boundaries, independent reveals.
Closure-shared state is single-shot relatedness that children
CANNOT re-derive through a deduped query; it is exactly the
carve-out where the per-key identity work earns its cost.

**The call as preload (derived en route, still true).** Intrinsic
addressing makes a call an idempotent NAME, so "invoke early, render
later" extends across the border: a route preload invokes the SC
function at hover/intent, and the mount, deriving the same
`frameAddress(fn, args)`, should ADOPT the in-flight call's
address-keyed store rather than reissue — the SC analog of
liveQuery's preload warming, with the key supplied by DR-1. Work
item before blessing: probe whether a mount adopts a concurrently
in-flight call at the same address; host retention proves the
re-mount case, the race case is likely "second call reissues"
today — wasteful, not wrong.

### 9.5 Stage 8 design — connection-shaped transport (drafted 2026-09-22; revised 2026-09-23: liveness is `live`, framing is server-sent events)

Builds on the §9.3 seed. This record is what the seed became once
audited against the tree as it is today and then argued through from
the data tier up: several of its claims are now verified mechanism
rather than expectation, one thesis line is revised, the one
dependency it carried on Stage 7 (the watermark) is retired (see
"Settlement is not this stage's concern" and §9.2.1), and its carrier
question is answered as today's per-source stream framed as
server-sent events, with no declaration and no configuration.
Names remain provisional. The implementation plan — phases, slices,
the example that vets each slice — is
`documentation/archive/plans/stage8-connection-transport.md`; the data-tier
contract this design consumes is RFC 10 (`live(fn)`, including its
Framing bullet).

**What changed since the seed.** The scope split held: the data-API
question was built first as `live()` (`packages/web/server-functions/
src/client.ts`), a declaration wrapping a server function whose
answer is a value-shaped async iterable, owning the wire lifecycle —
each iteration its own connection, post-connect deaths re-invoked
with backoff, `onstatus` for wire state. `live()` is a CLIENT
decorator; a server component never sees it (it is already on the
server; it reads its sources raw). The design pass found the
asymmetry the ordering note names runs one level deeper than
"frames lack a reconnect loop": `live` itself stops at the
top-level iterable. An answer with NESTED streams — an object whose
properties are generators, or a component whose render streams over
the connection — is a one-value stream to it: nested deaths are
invisible, nested SSR handoff never happens. Server components are
not a special case needing their own loop; they are the nested-async
case, and the fix is to extend `live` to the response's lifetime
(RFC 10, "`live(fn)`"). Frames then CONSUME `live` rather than
mirror it — one declaration, one loop, one status surface across
both tiers — and everything frames add is about making the resume
quiet, not about liveness.

**Audit — the mechanism this design rests on:**

```text
fact                                                    where
────                                                    ─────
frame render over any async iterable pumps and holds   server/signals.ts (ctx.commit pump; ctx.hold)
  in server-component scope with ctx.commit armed —
  INCLUDING the document face
first-value lock on serialized memos; the frame pump    server/signals.ts (~1613: "later yields are the
  is the stated exception ("no hydration claim")          CLIENT's to apply")
SSR hybrid (first value, close) selected per OBJECT     server/signals.ts LIVE_SOURCE brand
  by the live brand — except a frame render's pump,
  where a branded source stays connected; projections
  follow the same rule as memos (Stage 8 B5: the frame
  pump drives their trace; live scope takes first value)
shell blockers: deferStream reads gate the first flush  web/src/server.ts serialize() / blockingPromises
response end gated on `!registry.size && !holds`        web/src/server.ts flushEnd
`complete` chunk emitted only when the render settles   frames/src/frame-sink.ts frameStream end()
client disconnect only sets `closed`; render continues  frames/src/frame-sink.ts serverComponentResponse cancel()
client applies chunks to body end, resolves either way  frames/src/frame-transport.ts applyFrames
versions client-stamped per address (`bump`)            frames/src/frame-transport.ts createServerComponentHandler
stale-guard per address on the client host              DR-5 / policy A
live() lifetime = top-level iterable; nested invisible  server-functions/src/client.ts live() pull()
reconnect loop with backoff, online wake, 4xx policy    server-functions/src/client.ts live()
Serialized/Json/Void negotiated per response            server-functions/src/server.ts encodeResult
SERVER_WRITE is a once-per-category WARNING             server/signals.ts (~788)
```

Two of those rows are the stage's first work: the `cancel()` row is a
live leak TODAY for any server component reading an unbounded source
(the abandoned tab's render pumps forever), and the `applyFrames` row
is the client not yet distinguishing a death from a completion.

**Thesis (revised).** The seed said: no new authoring API on either
side; the component not terminating IS the liveness declaration,
observed rather than configured. Half survives. There is still no
new API — but liveness is DECLARED, not observed, by `live`, the
data tier's existing declaration, at the export. The alternative
makes an undeclared stream's death mean two things — an error on
data, a silent re-invoke on frames — and needs a timeout (the
window) standing in for the declaration on the document face. The
rest of the thesis is unchanged: a connection is a response that
doesn't end; resume is re-invocation — a superseding render of the
address, never a continuation of the old iterator; progressiveness
is consumer-relative; if losing the transport loses the value, the
value belonged in durable state.

#### Wire

- **Same chunk protocol.** The one semantic shift: `complete` is the
  BOUNDED signal. A body that ends without it is a **death** — the
  resume trigger — never a completion. Bounded renders are untouched.
  This is the frames instance of the codec's own rule (RFC 10,
  Lifetime): completion is a record the producer writes, and a body
  that ends without it fails what it left open.
- **One SSE response per source (RFC 10, `live(fn)` → Framing).** `live`
  is for backends that hold connections — the feature's
  precondition, as it is for LiveView, Datastar, and SvelteKit's
  `query.live` — and there is nothing to configure. A live frame is
  its own request, as today, addressed to the live address
  (`<endpoint>/live/<id>`, the sibling of `/data/<id>`: a third
  caller kind receiving a third answer shape gets its own path, the
  #3094 rule), with the response framed as server-sent events
  (codec payloads as `data:` events, heartbeats, `no-store`,
  `X-Accel-Buffering: no`) so buffering middleboxes pass it
  through. Subscribing is a request;
  unsubscribing closes it, which is how teardown (below) is
  signalled; a frame under a streamed boundary connects when that
  boundary hydrates and a frame mounting after navigation connects
  when it mounts — nothing coordinates with anything else. HTTP/2
  is part of the precondition (six connections per origin under
  HTTP/1.1; the dev server speaks HTTP/2 with `server.https`; dev
  warns past five live connections otherwise). Frames own no
  transport vocabulary: `serverComponentResponse` writes through
  the   shared event-stream writer when the call arrived at the live
  address, `applyFrames` reads through the shared reader off the
  content type, `isFrameStreamResponse` stays `X-Frame-Stream`-based. On a backend that kills a response at a
  ceiling the stream dies there and `live` does what it does on any
  death — backoff, reconnect with its position, `onstatus` showing
  it — which is `query.live`'s behavior on the same platform and
  the honest one. `GET(fn)` remains the idiom for server components
  for its own reasons — a render is a read by construction, and GET
  buys URL identity and dedupe by address — and is orthogonal to
  framing. Considered and set aside the same night, recorded in RFC
  10: one shared channel per page (an SSE response is a fixed set at
  request time; adding to it needs a mailbox on the holding
  instance and fights a fine-grained client — a socket is the
  carrier where add is native, and remains the future if the
  connection count ever matters), a `transport: "polling" | "sse"`
  enum, and a `hold` that cycles live responses under a platform
  ceiling (future, one optional number, if asked for) — all in RFC
  10's Alternatives considered. There is no transport decision left;
  what remains is a framing note. Withdrawn unbuilt: `SSE(fn)`,
  `enableEventStream()`, framing-follows-method.
- **Resume request.** A reconnect (a `live` re-invocation after a
  death or a supersession, or the post-hydration takeover) carries
  `Last-Event-ID: <N>`, N the client's version ordinal for the
  address, and a bounded **have-list**: the opaque per-hole hashes
  the client holds for that frame (header, name provisional; when
  the list would exceed a budget the client omits it and accepts a
  full snapshot). Never as arguments — a position is not address
  material (an arg would mint a new `frameAddress` per resume and
  churn the content store; §9.4's promise-as-argument anti-pattern).
  The server reads the header's PRESENCE as "this is a resume" and
  the have-list as the conditional baseline; the ordinal stays
  opaque to it.
- **Hole hashes.** Every hole/fragment emission on every face —
  frame stream and document alike — carries an opaque digest of its
  content, minted by the server. The client stores digests per hole
  and never derives them from the DOM (browser serialization differs
  from the server's string). The document face seeding the ledger is
  what makes the first reconnect after hydration conditional.

#### Server face

1. **Teardown on disconnect (first slice; a bug fix today).**
   `serverComponentResponse`'s `cancel()` sets `closed` and drops
   writes; the render keeps producing. Fix: cancellation (and the
   request's `signal`) disposes the render root. The pump already
   handles disposal — `comp.disposed` closes the iterator and
   releases the hold — so this is wiring the Response lifecycle to
   the owner, not new machinery. `frameFlightResponse` gets the same
   wiring. Without this, every persistent render is a server loop
   with the client's lifetime and no one else's.
2. **Reconnect is a conditional render (replaces the seed's
   "settled emission policy").** With a resume header present the
   render emits a hole only when it has SETTLED and its digest
   differs from the have-list; a hole still pending is not emitted
   (the client already shows either its content or its fallback,
   and either may stand); reveals the client lacks stream as they
   settle. Three consequences, one rule: a no-op reconnect transfers
   nothing; a fallback is never emitted over content; the first
   connection after a document render (holes the document left as
   fallbacks) streams exactly the reveals that are missing. There is
   no progressive/settled MODE and no latch split in `flushEnd`;
   without a resume header the render is today's progressive stream.
   The compute cost is the whole component re-running per reconnect
   — LiveView's dead-then-connected cost, accepted. A stateful
   attach (the render root kept alive past the response for a grace
   window, the reconnect attaching by token) is the opt-in above
   this baseline for deployments that can route stickily; nothing
   here precludes it and nothing here depends on it.
3. **Document face — first value by scope.** A live-declared
   component reaches the document render with the brand on its
   component function (the in-process `live` wrapper puts it there);
   the frame render turns it into a scope flag, and every async
   source read in that scope takes the existing hybrid path: first
   value into markup, iterator closed, no pump, no `ctx.hold`. The
   shell waits for sources outside `Loading` boundaries exactly as
   today; sources under boundaries reveal in later flushes as today;
   the document completes when nothing is pending, as today. One
   value per source crosses the document — the data tier's
   first-value lock, applied where the "no hydration claim" exception
   no longer holds (the client's frame store opens at v0 = the
   document's markup). The frame's shell carries the live bit;
   adoption reads it and hands the binding to `live`. No "settled
   once" event, no window in the path.
4. **The window becomes a safety cap.** An UNDECLARED unbounded
   source in server-component scope at t=0 is an authoring error —
   today it holds the document open forever. The cap ends that
   render's participation at N ms with a dev diagnostic naming the
   source, and the client sees a bounded frame that completed
   early. Whether the cap is a knob (`renderToStream(code, {
   documentWindow })`) or a fixed dev-only warning is open decision
   (c); with the live handoff it no longer has a role for declared
   sources, which is what makes the question small. _Decided
   2026-09-25 (B3): fixed dev-only warning, `SSR_UNDECLARED_LIVE_SOURCE`
   after 5s of a document render still pumping; it names the owner and
   ends nothing — Stage 4's document live holes keep working._

#### Client face

1. **Death vs completion.** `applyFrameResponse` resolves either way
   today. The host learns the difference from the `:complete`
   record: a stream that ended without it, on a frame the server
   never declared complete, is dead. A stream-level `:error` from a
   definite rejection is a completion of the failing kind (no retry;
   `live`'s 4xx rule).
2. **`live` is the loop.** The frames `responseHandler` exposes the
   response's lifetime — the binding now, the stream's end and how
   it ended later — and `live`'s loop does what it does on data:
   death → backoff → re-invoke through the same reference, outside
   any transition (no `isPending` pulses on a platform that cycles
   connections). `dynamic` consumes an iterable of bindings. Because the
   binding is stable per address, the re-yield is the SAME binding
   and `dynamic`'s equals-gate holds: no remount, no fallback,
   retained element state follows `_key`, client slots keep their
   state. Quiet by construction, where on data a reconnect is a
   fresh object. No shared helper, no mirrored policy: there is one
   loop and frames call it.
3. **Hydration handoff.** For a live frame in the document, adoption
   yields the adopted binding into `live`'s iterable synchronously
   (there is no serialized value to hydrate — the markup is the
   value), then the loop reconnects with `Last-Event-ID: 0` and the
   have-list the document seeded. WHEN it reconnects is the frame's
   own hydration scope releasing — the root pass's release for a
   frame in the shell, the boundary's own `releaseSnapshotScope`
   for a frame under a streamed `Loading` — never page-wide
   hydration end. The shipped `armLiveTakeover` gate waits for
   `onHydrationEnd` (all boundaries), which holds every live node
   on the page for the slowest boundary and contradicts the
   per-boundary snapshot design; it is re-keyed per scope owner as
   part of this stage (behavior change to shipped `live`, flagged).
   The reconnect is conditional, so with nothing changed nothing
   crosses; what did change since the document rendered arrives as
   one morph. Honest cost: one server render per live frame per
   page load, the same price a live data source pays. _Built
   2026-09-25 (B3): the synchronous yield is the frames intercept's
   answer riding on the iterable (`LIVE_LOCAL`), adopted by the
   hydrating node as its value and re-yielded by the takeover run;
   a boundary still streaming answers with a promise that lands at
   its reveal, so the connect follows the fragment. No live bit in
   the shell record — the client derives the address from its own
   call. `Last-Event-ID` / have-list land with B4._ _Built
   2026-09-25 (B4), frame face: every content chunk carries a
   server-minted digest (root = skeleton digest + a `holes` map;
   fragment/hole/attr their own); the mount keeps a ledger of what
   it has APPLIED (a fragment counts at its reveal); the loop asks
   the frames handler per connect and sends the version ordinal as
   `Last-Event-ID` and the ledger as `X-Frame-Have` (`key=digest`
   pairs, omitted over 4096 bytes → full snapshot); the sink skips
   the root on a skeleton match and emits only the settled,
   differing holes — never a fragment or a fallback reveal over
   content the list names. NOT yet built: seeding the ledger from
   the document face. The document's hole engine numbers `lh:N`
   across the whole page and `pl-N` keys are document-global, while
   a frame render numbers both from zero, so the adopted interior's
   names do not align with what the same call's frame render would
   emit; the connect after adoption is therefore a full snapshot (a
   morph over adopted content, still no fallback) and every later
   reconnect is conditional. Closing it needs per-scope ordinals on
   the document face, `fid`-routed `sc:live` ops, and an alias in
   the have-list entry (`key=digest@clientKey`)._
4. **Supersession from another response is a death.** A live
   address whose store receives a newer version from a DIFFERENT
   response — a single-flight region for a call the mutation
   invalidated, a preload, a getter refetch — has been superseded
   exactly as a death would supersede it: the host cancels the
   connection, `live` sees the death, reconnects (conditionally). One
   rule for both events, and a consistency rule, not a causality
   one: the region's bump makes the open stream's later chunks inert
   under the stale-guard, so without the reconnect a live address
   goes silently static the first time any mutation touches it.
   Known cost: one reconnect per invalidating mutation per live
   address, concurrent with the connection that would have carried
   the update anyway. The mitigation belongs with §9.2.1's
   convergence work (an open connection is the authority for its
   address, so a live query's invalidation need not bump it) and is
   not this stage's. Corollary (built 2026-09-25): one live
   connection per address. Two live readers of one call would each
   supersede the other's stream on arrival and ping-pong for as long
   as both are mounted, so a second live reader's body is ended and
   its loop joins the first connection's lifetime — one death, one
   reconnect, shared.
5. **Undeclared death is an error.** A bounded server component
   whose stream dies mid-render surfaces through `frame.error` /
   the enclosing `<Errored>`, exactly as an undeclared generator
   dying mid-stream does on data. Nothing resumes on its own.
6. **Connection state: `onstatus`, not a frame-handle surface.**
   The seed's `connected` signal dissolves into `live`'s existing
   `onstatus` on the reference's iterable — the same three states,
   the same hook, for data and frames. Open decision (b) closes with
   no new surface.
7. **Hidden pages hold their connections.** A live frame in a
   background tab keeps its connection and its server render, as
   an `EventSource` keeps its connection — the platform does not
   pause, and neither does `live`. The cost is one held render per
   frame on a backend whose precondition is that it holds
   connections. A pause (grace window, status held through it, a
   takeover that fires while hidden parked until visible, disposal
   during a pause cancelling the parked work) was designed and
   deferred unbuilt (2026-09-23): the most intricate state machine
   on the data tier, a behavior change to shipped `live`, buying
   server cost only. Additive if asked for; the digest-equal skip
   (and B4's hole digests) already make a return reconnect free on
   the wire. RFC 10's rule; frames inherit it through the loop.

#### Projections pump too — a symmetry the tree currently breaks

`server/signals.ts` (~2154): "Projections have no server-component
continuation pump: a standing live answer always hands off after V1,
including no-hydrate/frame consumers." So inside a frame render a
`createMemo` over an async iterable is live and a `createStore` over
the same iterable is not. That is not a design choice to make; it is
a symmetry to restore. A projection and a memo differ in GRANULARITY
— a patch stream against a whole-value stream — and in nothing else;
the consumer's shape must not decide whether the source stays
connected. The pump is the same `ctx.commit`/`ctx.hold` shape with
the patch stream as its yields; the room-feed "list of messages"
shape wants exactly this. Under the document face's scope flag, a
projection takes first value like a memo does. Work item, not open
question.

#### Router-facing seams

The router is a consumer that MAY apply `live` and `GET` on the
author's behalf; the core spelling (`live(GET(feed))` at the export)
is the documented one and the reliable site for the GET grant. What
frames owe any such layer:

- **Stable binding as the multicast value.** A live query holding
  one iteration open shares the binding; every reader of the query
  gets the same component, and reconnects re-yield it.
- **Revalidate = reconnect.** Revalidating a live query closes the
  iteration and opens a new one — a fresh connection by
  construction — rather than a second render beside the open one.
- **Preload of a live reference is the layer's choice**, not the
  browser's: a browser-level prefetch of a live GET url opens a
  standing stream that nothing reads. A layer may warm the address
  store with a one-shot render or hold an iteration open. Whether
  `serverFunctionUrl` should refuse a live reference (as it refuses
  a POST reference) is open decision (d). _Decided 2026-09-25 (B6):
  it returns the live address — the url the call requests, to fetch
  by hand, documented as not a preload target. The data address it
  used to return is one the live call never requests; the one-shot
  url is the inner `GET(fn)`'s._

#### Settlement is not this stage's concern

The seed's watermark — "a mutation ack carries 'reflected as of
version N'; the transaction holds until the address's version passes
N" — existed only so Stage 7's predictions could settle against a
persistent stream. Retired (2026-09-22, §9.2.1): predictions settle
by CONVERGENCE — the authoritative markup coming to agree with the
prediction, the `until()` principle applied to markup — which needs
no version anyone must own. What survives here is only what Stage 8
needs on its own: the client-stamped ordinal as stale-guard and
resume cursor, and the hole digests as the conditional baseline.
Nothing in this stage depends on Stage 7 and nothing in Stage 7
depends on this stage.

#### Dev enforcement

- **Chaos reconnect.** Dev-only knob: kill live responses every N
  seconds — data and frames alike, since there is one loop.
  Re-derivability becomes something the app proves every few seconds
  in development instead of a documented discipline.
- **Undeclared unbounded at t=0.** The safety cap's diagnostic names
  the source and the scope, and points at `live`.
- **Connection budget over HTTP/1.1.** Each live source holds a
  connection; a browser allows six per origin under HTTP/1.1. Dev
  warns when a page opens more than five live connections over
  HTTP/1.1, naming them, and points at `server.https` (the dev
  server then speaks HTTP/2).
- **`SERVER_WRITE` becomes an error inside persistent renders.** The
  RFC 11 note said the guard should land before any server scope can
  outlive a request, because that is when an in-place write stops
  being an impurity and becomes a cross-request race or a cross-user
  leak. Stage 8 is that moment. The staged plan (warn now, throw
  later) is unchanged for bounded renders; a frame render with open
  holds is where the throw lands first. Public behavior change —
  flagged. _Decided 2026-09-25: not built in Part B, and there is no
  scope to decide — the rule is blanket (RFC 11 §5: no server write
  is legitimate anywhere; all server input is derived). The throw
  follows the deprecation window, not the arrival of persistence._

#### Work slices

Data tier first, with no server components in sight, then frames —
each slice landing with the page of `examples/room` that proves it.
The full sequence, verification per slice, and the example mapping
live in `documentation/archive/plans/stage8-connection-transport.md`; in
summary:

- **Phase A (data):** A1 framing — the live address
  (`<endpoint>/live/<id>`) on both ends, event-stream writer/reader
  for what it answers, heartbeats, `Last-Event-ID` with value-digest
  positions and the digest-equal first-emission skip, HTTP/1.1 dev
  warning; A2 `live` = response lifetime —
  nested brand walk, death vs completion, whole-answer re-yield, SSR
  first value per source, per-scope takeover (the `armLiveTakeover`
  fix, keeping the per-pass re-arm for islands), `onstatus`
  unchanged (the hidden-page pause deferred unbuilt — item 7); A3
  chaos knob.
- **Phase B (frames):** B1 teardown on disconnect; B2 frames consume
  `live` — response lifetime through the handler, `dynamic` over
  bindings, hydration adoption into the loop, supersession as death,
  `onstatus`; B3 document face — brand → scope flag → first value,
  live bit, cap; B4 conditional reconnect — digests on every
  emission, have-list on resume, settled-and-different rule; B5
  projections pump in frame scope; B6 `GET` server components end to
  end, live frame streams event-stream framed.

**Deliberately absent** (as in the seed): any new client or server
authoring API, any subscription registry or connection-local
subscription state (a live call is a direct call; any instance
answers any reconnect and the server remembers nothing), any cursor
protocol, WebSocket, stateful attach. Cursors — positional resume for sources
with real sequence numbers — remain an opt-in optimization over the
re-derivation baseline, never the baseline, because the baseline
must hold for sources that have none.

**Public API this stage touches** (flagged, per the engineering
standard): `live`'s behavior changes three ways on a shipped export
— it claims nested-async answers, its post-hydration takeover fires
per scope instead of at page-wide hydration end, and a
digest-equal reconnect yields nothing (a dying body already
rejects what it left open — that is the decoder's end-of-body
sweep today, not a change); `onstatus` becomes reachable for
server-component references through the same iterable;
`SERVER_WRITE` becomes an error in persistent renders; a dev-only
chaos-reconnect knob and a dev-only HTTP/1.1 connection warning;
the document window — if kept as a knob — as `documentWindow` on
`renderToStream`. Nothing to configure on the server; no new
option. New wire, not API: the live address `<endpoint>/live/<id>`
(live calls move there from the data address; a client and server
versioned apart miss each other on live calls until both are
current), the event-stream framing of what it answers,
`Last-Event-ID` (value digest; ordinal for a frame), the have-list
header, hole digests. Withdrawn before
shipping: `SSE(fn)`, `enableEventStream()`, `Accept:
text/event-stream` as a client declaration, the
framing-follows-method rule, the per-page channel, the
`live: { transport, hold }` server configuration, `connected` on
the frame handle. Deferred unbuilt: the hidden-page pause.

**Open decisions:** (a) CLOSED — `SERVER_WRITE` is blanket (RFC 11
§5), no persistent-render scope, the throw rides the deprecation
window; (b) CLOSED —
connection state is `onstatus`; (c) safety cap: `documentWindow`
knob or fixed dev-only warning; (d) `serverFunctionUrl` on a live
reference — refuse, or answer and document the prefetch hazard;
(e) CLOSED — the address decides: the loop calls
`<endpoint>/live/<id>` and the server frames what it answers there
as an event stream (a header would put a third answer shape behind
a URL caches already hold for the second — #3094 — and reads carry
no transport header — #3406); a server-side `live` declaration may
cross-check in dev but cannot decide (topology); (f) is the plan's.

#### 9.5.1 Amendment — `broadcast`: one render per live address (2026-10-21)

`live()` renders once per connection. Measured on dbmon (400 rows,
10% changing, 5 ticks/s, same batch): ~4 ms of server CPU per viewer
per tick, one core saturated near 50 viewers. A profile at 25 viewers
puts ~95% of it in the render (`textDigest` 27%, keyed `sameItem`
21%, live-hole sweeps ~20%); brotli is under 1%. Replaying one
captured tick to N readers with no render costs ~0.55 ms per
viewer-tick, so the render, not the fan-out, is the cost to remove.

**Ruling: sharing is declared, not detected.** `broadcast(fn)` (RFC
10, "`broadcast(fn)`") is a live variant whose answer is the same for
every caller with the same arguments. It implies `live` and `GET`.
At the live address, callers with the same function id and
arguments share one render and each connection is a tap; the outer
body still runs per caller; the shared render runs under its own
request event; the render ends with its last tap.

Rejected, and why:

- **Implicit sharing, demoted on a request read.** Detection decides
  behavior from what the runtime happened to see; it misses reads it
  can't see (a library's own `AsyncLocalStorage`, a cookie read
  through another module, a cache keyed by user), and a miss leaks
  one viewer's data to the others instead of degrading.
- **Sharing by default, falling back to per-viewer.** The same
  detection problem, now in every app's every `live()`. Sharing also
  changes behavior when nothing reads the request: effects and
  cleanups run once per key, not per viewer (presence counts,
  per-connection logging, a `request.signal` listener). And an edit
  that adds a helper call would move a page between the two cost
  curves with nothing in the code saying so.
- **`shared(fn)`.** The name reads as if it applied off the live
  address (coalescing one-shot reads, which is a CDN's job).
  `broadcast` says what happens and only exists where it can.
- **`broadcastQuery`.** Not needed: a router's live query takes any
  live reference, and client-side dedupe is the query's own.

**Capture rule.** The returned component may read the function's
parameters, its own locals and module scope; the compiler's
directives pass rejects any outer-body local it, or a local function
it reaches, reads. It is strict: outer-body data derived only from
the arguments is rejected too, since `await load(id)` and
`await getUser()` look alike, and outer-body data would be frozen
at the first call in any case. Calls into imported code are out of
static reach; the render's own event (request fields absent, dev
warning, fresh router `query` cache) covers them at runtime.

**Parity with per-viewer live.** A late tap gets the latest record
per key with only the slot data those records reference, then the
shared batches. A reconnect's have-list is honored: a matching
skeleton gets only the holes and addressed attributes that moved.
Superseded slot-data versions are pruned from the shared table.

**Measured** (same batch, ms/s): 10 viewers 305-313 vs 77-81; 50
viewers 1119-1129 (saturated) vs 172-188; 100 viewers 279-292 with
`broadcast`. One viewer costs the same either way; client bytes are
unchanged.

**Open.** Sharing covers server-component answers only; a broadcast
value-shaped source is served per connection. Not built: dropping
queued batches for a slow tap, multiplexing several live keys over
one connection (each key is its own connection, which matters only
under HTTP/1.1), and an error for `prerendered` with `live`.

### 9.6 Stage 9 seed — mutations through a live connection (2026-09-28)

Recorded from the fit conversation (§10); nothing here is built.
The question that raised it: in the live quadrant, where does a
rejected mutation live? The seed answers it, and finds that the
answer is not the reason to build what the seed describes.

**The observation: per-connection server memory already exists.**
`examples/room`'s `presence` joins the room in the generator's
frame and leaves in its `finally` — an entry in the room's
module-level map that lives exactly as long as the connection,
owned by no request.
§9.5's "the server remembers nothing" is a rule about RECONNECT
(any instance answers any reconnect; the resumed render derives
everything from durable state); it says nothing against a
connection's own locals, which are the connection's for as long as
it lives. What does NOT exist is a way for the client to reach that
memory. Mutations are separate, stateless server functions; a live
loop learns of them only through shared state (`send` → `post` →
`notify` → `watchMessages` re-yields). That path carries FACTS
about the room. A rejection is a fact about a request, and the
room's feed has no place for it — which is why `room`'s composer
catches the rejected `send` into a client signal, and why the
transcript acknowledges the post through `until` on its own echo
instead of through the mutation's response.

**Three shapes, in order of how much they cost.**

- **(A) Feed echo — today.** The mutation writes shared state; every
  loop watching that state re-yields. Acknowledgement is the echo
  (`until` on the authoritative view, never on the tab's own
  optimistic row). Rejections are client state: one signal, cleared
  by the next attempt. No mechanism; adequate wherever a rejection
  is rare and its message is generic.
- **(B) Sibling response — the recommended shape for rejections,
  unverified.** The mutation is single-flight into a BOUNDED sibling
  address — the composer, the form, the row's own editor — not into
  the live one. Its response carries the rejection as server
  markup (the Q5 rule in §10.3: a rejection's home is the response
  that produced it), and the live transcript keeps streaming
  untouched. No new mechanism, but two things to verify: the flight
  collector must carry a non-redirect result alongside regions
  (`notes` exercises redirects only), and the target must never be
  the live address — §9.5 client-face item 4 makes a single-flight
  region for a live address a supersession, hence a death, hence a
  reconnect that would render the rejection away.
- **(C) Connection inbox — the LiveView shape.** The client sends an
  event UP the connection's identity (a `POST` to the live address
  carrying the connection id, or any mutation call carrying it in a
  header); in the live scope the component reads `inbox()`, an
  async iterable of what arrived, `for await`s it beside its
  sources, validates, updates its locals, and re-yields with the
  rejection — or the "3 people typing", or the per-viewer cursor —
  rendered into THIS connection's markup only. Combined with
  attribute slots on the latency-sensitive positions this is
  LiveView with two things LiveView lacks: client-owned
  interactivity that works before and without the connection, and
  optimistic feel that does not depend on the round trip.

**What (C) costs, honestly.**

1. *Routing.* The event must reach the instance holding the
   connection: sticky routing or a per-process bus; multi-instance
   needs a broker. §9.5 deliberately avoided connection registries
   and "any instance answers any reconnect" is what makes the live
   tier deployable on ordinary backends. (C) narrows that
   precondition the way "backends that hold connections" already
   narrows it — documented like the HTTP/2 one, not hidden.
2. *Loss on death.* Connection memory dies with the connection. By
   the re-derivability line (§9.3: if losing the transport loses
   the value, the value belonged in durable state) only things that
   are FINE to lose may live there — presence, typing, in-progress
   validation, the last rejection. A draft is not one of them.
   Chaos reconnect is the enforcement: it must make visible what
   state a death dropped.
3. *Latency.* Acknowledgement is a round trip through the stream —
   LiveView's known weakness. Attribute slots cover the optimistic
   positions, so the weakness is confined to server-owned state,
   which is the state that could not be optimistic anyway.
4. *Surface.* A server authoring primitive (`inbox()` or its
   equivalent), a client verb that names a connection, a
   server-minted connection id the client can present (the SSE
   `id:` field or a header on the first event is the natural home).
   Every one of these is public API — flagged.

**Position.** (A) is what ships. (B) is the answer to the question
that raised this seed, and it needs a verification pass, not a
design. (C) is a real design and should be gated on an example
that (A) + (B) cannot express — per-viewer validation as you type,
shared cursors, typing indicators — never on error handling. Errors
do not justify (C); if nothing else does either, (C) stays a seed.

**Deliberately absent:** WebSocket (still the carrier where an
upstream is native; still deferred until (C) is more than a seed),
any change to stateless reconnect, any cursor protocol.

---

## 10. Fit — where the design sits in the solution space (2026-09-28)

Recorded from the conversation after the Stage 7 gate (§9.2.3), with
Stages 1–8 built and PR #3704 the last heavy feature. Two questions
were asked before advising anyone: where do server components fit,
and which parts of what was built might be unnecessary. This section
answers the first and frames the second as candidates with the
evidence each needs. It sits above §9.2.3's placement principle —
that principle decides where one ELEMENT lives; this section decides
whether a COMPONENT should be a server component at all.
Slot names here predate the 2026-09-29 rename: a *markup slot* is
a **template slot** (`Slot`) and an *attribute slot* a **binding
slot** (`BindingSlot`, renamed in the code by §9.2.4).

### 10.1 Three axes, not one

"How interactive is it" is the axis everyone reaches for and it does
not sort the examples: a chat room and TodoMVC are both interactive
and land in opposite corners. Three axes do:

1. **Content weight** — how much markup per unit of state. A story
   list is heavy; a checkbox is a bit.
2. **Origin of change** — who changes the truth. Server-originated
   (other users, time, systems) or client-originated (this user).
   This axis decides *live*.
3. **Client-owned position density** — on one element, the ratio of
   positions the client owns (a class condition, a handler, a
   `checked`) to content the server owns. This axis decides
   *attribute slot vs client component*, and it is the one TodoMVC
   fails.

### 10.2 The five quadrants

Each: the shape, the examples that have it, the mechanism that
serves it, where a rejection lives, and a standing.

**Q1 — Reading surfaces.** Heavy content, server-originated change,
almost no client positions. Story lists, note lists, docs,
dashboards, reports. Served by the core (Stages 1–5): single-copy
HTML (A1), addresses (A3) and sites (A4), navigation as rebind,
refetch as morph, hover preload isolation as a non-event, `$key`
survival. The client ships no rendering code and no data layer for
this content. Rejections: none — the render's own failures reach
boundaries, `:error` records, and truncation (L1, §5.5). *Standing:
the unambiguous best case; every axiom earns its keep here.*
Examples: `hackernews`, `notes`' list.

**Q2 — Feeds.** Heavy content that keeps changing without this
user: transcripts, rooms, tickers, AI generation, presence. Served
by live holes (Stage 3), liveness at t = 0 (Stage 4), the `live`
transport (Stage 8): the document is v0, reconnect is conditional,
one connection per address. This is the only quadrant where server
memory legitimately exists — per connection, for the connection's
life (`presence`'s join/leave). Rejections: a mutation into a feed
is acknowledged by the feed's echo; the rejection itself has no
home in the feed — §9.6. *Standing: second-strongest, and the case
nothing else in the field serves without a client component per
widget.* Examples: `room`, `chat`.

**Q3 — Annotated server markup.** Heavy content with one or two
client-owned positions per element: a `selected` class on a nav
link, a copy button's handler, an expand toggle, `hidden` from a
client-side filter, a table's sort indicators. Served by attribute
slots (§9.2.3) with markup slots for the elements that exist only
because of client state. The ratio is one to ten. Rejections: none
(behavior only). *Standing: this is what attribute slots are for,
and the advice writes itself — bind the position, don't lift the
element.* Examples: `chat`'s `codeBlock`; `notes`' expand toggle,
the markup-slot half (the excerpt exists only while expanded, so it
ships once as a record, A1). `notes`' search field was an
attribute-slot example while its shell was a server component; with
the shell on the client there is no server markup around it to
annotate, and it is a client component, as in the React demo. The
position has to sit in server markup for the slot to be the answer.

**Q4 — Widgets.** Small data, this user's alone, changing faster
than a round trip, with dense interaction on every element:
TodoMVC, forms, editors, drag and drop, canvases. Served by a
client component — in a markup slot when the shell around it is
server markup — with the server component as shell and data
source. Attribute slots CAN carry it (`todos-server` proved it:
seven client-owned positions per row) and MUST NOT be the
recommendation. Rejections: client state, trivially. *Standing: not
a server-component case. The design's answer here predates Stage 7
and is unchanged by it.* Example: `todos` (the SPA control).

**Q5 — Collaborative lists.** Server truth that others see, mutated
by this user, with optimistic feedback expected: toggling, voting,
editing rows of a shared list. Both server- and client-originated
at once, which is what makes it the hard quadrant. Served by
single-flight mutations — the response carries the fresh regions
AND the rejection — with attribute slots on the optimistic
positions. Multi-flight (a write, then `refresh`) works and cannot
carry a rejection: a refetch is a pure function of durable state.
Rejections: in the mutation's response, server-rendered — a
rejection is per request, not entity state, and its home is the
response that produced it. Transport failures: client, one generic
state, never per-row bookkeeping. *Standing: carries the most
concepts of any quadrant.* `todos-server` is its worst case and not
representative: it is a Q4 app wearing Q5 clothes. Example: `notes`'
save/delete (single-flight by redirect); a proper Q5 example is a
follow-up.

The examples on the map:

```text
example          quadrant        role
───────          ────────        ────
hackernews       Q1              front door for the core
hackernews-spa   —               client control for hackernews
notes            Q1 + Q3 + Q5    list + expand slot + single-flight mutations
chat             Q2 + Q3         live generation + attribute slot
room             Q2              live transport end to end
todos            Q4              client control for todos-server
todos-server     Q5 (worst)      acceptance gate for §9.2.3; not advice
effect           —               data tier, no frames
```

### 10.3 Where a rejection lives — one rule per shape

- A render's own failure → the boundary (L1, §5.5).
- A single-flight rejection → the response, as markup (Q5).
- A multi-flight rejection → nowhere good; the refetch cannot carry
  it. This is what forced `errors` onto the client in
  `todos-server`. The shape stays supported and stops being taught
  for optimism.
- A transport failure → the client, one generic state.
- A rejection in the live quadrant → §9.6: today the client (A); the
  recommended home is a bounded sibling's single-flight response
  (B); server memory (C) is a design for other things.

### 10.4 The advice, as rules of thumb

1. **If the truth changes without this user, it is live.** Q2 —
   declare it, and let the document be v0.
2. **If the client owns more than a couple of positions on an
   element, or the element exists because of client state, it is a
   client component.** §9.2.3's placement principle decides this per
   element; the ratio decides it per component. A server component
   whose every element fails the ratio is a client component with a
   server shell.
3. **If this user changes the truth faster than a round trip, the
   optimistic state is client-owned** and the server component is
   the shell and the data source — Q4. When others must see the
   change, it is Q5: single-flight, response carries the verdict.

### 10.5 Candidates to evaluate against the map

Candidates, not verdicts. Each names what it serves, the evidence
today, its cost, a proposed disposition, and what would decide it.

- **Multi-flight as the taught optimistic shape.** Serves Q5 by
  composing plain server functions; required as plumbing. Evidence:
  `todos-server` is built on it and needed a client error store to
  compensate. Disposition: demote in the docs and examples, keep
  the mechanism. Decides: rewrite `todos-server` around single-flight
  with server-rendered rejections; if the row logic shrinks toward
  the SPA's, the demotion is right.
- **Attribute slots on dense elements.** Not a mechanism question.
  The §9.2.3 record reads as if per-position binding is the default
  for any server row; it should state the ratio and point Q4 at
  client components. Disposition: docs.
- **Container tier (Stage 5, projections across the border).**
  Serves Q2's value-shaped live state — `chat`'s `usage` store is
  exactly its case. Cost: ~7.1 KB brotli eager on every SC page
  (size audit F4; B.2 plans the lazy load behind the server-driven
  preload seam, §D). Disposition: pay-for-use, already planned. The
  fit question — does any quadrant need it by DEFAULT — answers no,
  which makes the packaging fix sufficient and deletion wrong.
- **Live attribute holes (`data-lha`, Stage 3).** Serves Q2 when an
  ATTRIBUTE, not content, changes server-side. Evidence: no example
  is known to depend on it (to verify). Cost: attribute-area capture
  and re-emission on both faces, plus the morph's handling.
  Disposition: evaluate; if no example needs it, a candidate for the
  live tier's pay-for-use split (size audit §E) or removal.
- **Conditional reconnect (B4 have-list).** Serves Q2 with large
  transcripts; paid only by `live`. Disposition: keep. The unbuilt
  document-face ledger seeding (§9.5 client-face item 3) is the part
  to question: it saves one morph per live frame per page load, and
  quiet resume already guarantees no fallback flash. Decides:
  measure the morph on `room` before building it.
- **Liveness at t = 0 (Stage 4 `sc:live`, §9.5 B3).** Serves Q2
  being HTML-first. Disposition: keep; re-read for simplification
  once §9.6 decides whether connection state is a thing the design
  acknowledges, since an inbox changes what "catch-up" means.
- **Two mutation shapes.** Collapse to one story per quadrant:
  single-flight for Q5, feed echo (or §9.6 B) for Q2, multi-flight as
  plumbing nobody is taught. Disposition: docs.
- **Behavior across the border (Stage 6 `_bnd`)** — retired by
  §9.2.3. **`predict` (Stage 7 first form)** — retired by §9.2.2.
  Nothing left to evaluate.

### 10.6 Follow-ups this section implies

- `server-components.md` gains a "when to reach for it" section
  derived from 10.2 and 10.4; `11-server-components.md` links it.
- §9.2.3 gains the ratio note.
- `todos-server` becomes one of: the Q4 shape (the row as a client
  component in a markup slot, honestly labelled as the shape for
  widgets) or a proper Q5 example (single-flight with
  server-rendered rejections). Its current shape should not be the
  example anyone learns from. *Decided 2026-09-29: Q5; the per-example
  plan is `documentation/archive/plans/examples-grid-plan.md`.*
- `hackernews`, then `notes` and `chat`, become the front door for
  binding slots (the plan's order).
- §9.6 (B) gets its verification pass on the flight collector.
