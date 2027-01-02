import {
  getOwner,
  NotReadyError,
  createLoadingBoundary as coreLoadingBoundary,
  createErrorBoundary as coreErrorBoundary,
  flush,
  runWithOwner,
  onCleanup,
  isDisposed,
  getNextChildId,
  peekNextChildId,
  createRevealOrder as coreRevealOrder,
  createMemo as coreMemo,
  createSignal as coreSignal,
  createOptimistic as coreOptimistic,
  createDeferred as coreDeferred,
  createProjection as coreProjection,
  createStore as coreStore,
  createOptimisticStore as coreOptimisticStore,
  createRenderEffect as coreRenderEffect,
  createEffect as coreEffect,
  setSnapshotCapture,
  clock,
  markSnapshotScope,
  releaseSnapshotScope,
  clearSnapshots,
  OBSERVE,
  type Accessor,
  type ComputeFunction,
  type MemoOptions,
  type NoFn,
  type NoInfer,
  type Owner,
  type ProjectionOptions,
  type Refreshable,
  type Signal,
  type SignalOptions,
  type SourceAccessor,
  type Store,
  type StoreOptions,
  type StoreSetter,
  type RevealOrder,
  createOwner,
  createRoot as coreRoot,
  getContext,
  setContext,
  forgetThrownRead,
  type Context
} from "@solidjs/signals";
import type { Element as SolidElement } from "../types.js";
import { IS_DEV, IS_OBSERVE } from "./core.js";
// The store-family adapter, its own module because the container-trace entry
// bundles a second copy of it (see store-hydration.ts). A cycle — it reads
// its helpers back from this module — that is inert: both sides are function
// declarations, and the only top-level reference is the slot install inside
// enableHydration().
import { hydrateStoreLike } from "./store-hydration.js";

type HydrationSsrFields = {
  /**
   * Defer the SSR stream flush until this primitive's first value is
   * resolved. Lets late-resolving sources hold the document open
   * rather than forcing the surrounding `<Loading>` boundary to render
   * its fallback into the HTML. Server-only; ignored on the client.
   */
  deferStream?: boolean;
  /**
   * Hydration policy. Decides what initial value the client uses and
   * whether the compute re-runs.
   *
   * - `"server"` *(default)*: client uses the serialized server value
   *   as initial state. Compute does **not** re-run for the initial
   *   value — the serialized result is authoritative. Choose this when
   *   the compute is deterministic from server-available inputs.
   * - `"hybrid"`: client uses the serialized server value first; then,
   *   for a compute that returns an **async iterable**, the client
   *   continues the stream from it (the server consumed exactly one
   *   yield; the client's first yield duplicates it and is discarded,
   *   later yields update the node). For a sync or promise-shaped
   *   compute, `"hybrid"` is identical to `"server"`: the serialized
   *   value is adopted and the compute does not re-run until a
   *   dependency changes or `refresh()`. Choose this for streaming
   *   sources the client should keep consuming after hydration.
   * - `"client"`: skip the server value entirely. Compute is deferred
   *   until hydration completes, then runs as if first-mounted.
   *   Choose this for client-only state where serialization is
   *   meaningless. Two forms decide what the pre-compute window
   *   renders: **bare** (structural) — the source suspends on the
   *   server as a final hole and the nearest `<Loading>` boundary
   *   renders its fallback, handing the position to the client; or a
   *   **declared commit #0** (value) — `loadingValue` on signal-family
   *   sources (`loadingValue: undefined` is a valid declaration),
   *   `seedLoadingValue: true` on store-family sources — which renders
   *   provisional data with no boundary involvement.
   */
  ssrSource?: "server" | "hybrid" | "client";
};
declare module "@solidjs/signals" {
  interface MemoOptions<T> extends HydrationSsrFields {}
  interface SignalOptions<T> extends HydrationSsrFields {}
  interface EffectOptions extends HydrationSsrFields {}
  interface ProjectionOptions extends HydrationSsrFields {}
}

/**
 * Options for `createProjection`, `createStore(fn, ...)`, and
 * `createOptimisticStore(fn, ...)`.
 *
 * `ssrSource` controls what initial value the client uses and whether
 * the projection's compute re-runs:
 *
 * - `"server"` *(default)*: client uses the serialized server value
 *   as initial state.
 * - `"hybrid"`: serialized value first; for an async-iterable derive
 *   the client then continues the stream from it. For a sync or
 *   promise-shaped derive, identical to `"server"`.
 * - `"client"`: skip serialization; compute runs only after hydration
 *   completes. Bare = suspends on the server (nearest `<Loading>`
 *   renders its fallback and hands the position to the client);
 *   `seedLoadingValue: true` = the seed is the declared commit #0 and
 *   renders instead.
 *
 * See {@link HydrationSsrFields} for the fuller explanation.
 */
type HydrationMemoOptions<T> = MemoOptions<T>;
type HydrationSignalOptions<T> = SignalOptions<T> & MemoOptions<T>;
type HydrationProjectionOptions = ProjectionOptions;

export type HydrationContext = {};

/**
 * Internal context flag set by `<NoHydration>` to disable hydration for its
 * subtree. Cross-package wiring; not part of the user-facing API.
 *
 * @internal
 */
export const NoHydrateContext: Context<boolean> = {
  id: Symbol("NoHydrateContext"),
  defaultValue: false
};

type SharedConfig = {
  hydrating: boolean;
  resources?: { [key: string]: any };
  load?: (id: string) => Promise<any> | any;
  has?: (id: string) => boolean;
  gather?: (key: string) => void;
  /**
   * Per-boundary capture of the root-scoped registry/gather pair, installed
   * by the DOM runtime's hydrate(). Boundary registration stores the current
   * pair keyed by the full boundary id; the resume path swaps it in for its
   * synchronous window so a late resume claims against the root it
   * registered under, not whichever root hydrated last (#2917). Entries are
   * removed when the boundary's pending count releases.
   */
  boundaryScopes?: Map<string, { registry?: Map<string, object>; gather?: (key: string) => void }>;
  captureBoundaryScope?: (id: string) => void;
  cleanupFragment?: (id: string) => void;
  loadModuleAssets?: (mapping: Record<string, string>) => Promise<void> | undefined;
  registry?: Map<string, object>;
  completed?: WeakSet<object> | null;
  events?: any[] | null;
  verifyHydration?: () => void;
  done: boolean;
  // Assigned by enableHydration(); callers only reach it behind a
  // `sharedConfig.hydrating` check, which can never be true before that.
  getNextContextId?: () => string;
  /**
   * Dev builds only (assigned by enableHydration() under the dev gate): the
   * id `getNextContextId()` would hand out next, read without consuming it
   * (`undefined` outside an id-carrying tree). The web runtime brackets an
   * unscoped hole's evaluation with it to detect one that took ids from the
   * enclosing counter (`UNSCOPED_HOLE_ALLOCATED_IDS`). Callers gate on
   * `_SOLID_DEV_`; prod and observe builds never carry it.
   *
   * @internal
   */
  devPeekNextContextId?: () => string | undefined;
  /**
   * Whether a hydration pass is still claiming server-rendered DOM — true
   * from hydrate()'s synchronous walk until every streamed boundary has
   * resumed or been cancelled. Consumed by dev tooling (the refresh runtime
   * defers hot swaps that would race the claim, #2919). Assigned by
   * enableHydration(); absent in CSR bundles and on the server sharedConfig —
   * treat absence as "not hydrating". Cross-package wiring; not part of the
   * user-facing API.
   *
   * @internal
   */
  isHydrationInProgress?: () => boolean;
  /**
   * Registers a callback to run once when all hydration completes (all
   * boundaries hydrated or cancelled). If hydration is already complete (or
   * not hydrating), fires via queueMicrotask. Assigned by enableHydration();
   * absent in CSR bundles and on the server sharedConfig — when absent,
   * hydration is definitionally complete, so fire the callback via
   * queueMicrotask yourself. Cross-package wiring; application code imports
   * `onHydrationEnd` from `solid-js` instead.
   *
   * @internal
   */
  onHydrationEnd?: (callback: () => void) => void;
  /**
   * Whether a render under the current owner is part of the claim in
   * progress. The root pass claims everything; a streamed boundary's resume
   * window claims only the subtree under that boundary. A write landing in
   * the window (the resumed content's `onSettled` reaching a signal above
   * the boundary, #3504) re-renders an already-hydrated region: that render
   * is a client render — fresh nodes, live inserts — not a claim against the
   * registry. Assigned by enableHydration(); absent means "claiming".
   *
   * @internal
   */
  isClaiming?: () => boolean;
  /**
   * Register a hold on hydration-done under the current owner — a pending
   * boundary in everything but a resume. Hydration-done follows non-SC
   * Solid 2 (frames-rulings 3.1): a client hold on adopted server markup
   * — an occurrence waiting for its args record, a `{$ref}` wait — counts
   * through the same registration a streamed `<Loading>` resume takes, so
   * `onHydrationEnd` and `isHydrationInProgress` mean the same thing with
   * or without server components. Call it under the holding owner (its
   * disposal releases), with an `id` no fragment uses, and only while
   * `isHydrationInProgress()` — a hold taken on a page that never hydrated,
   * or after it settled, is the holder's business, not the page's. Returns
   * the release (idempotent). Assigned by `enableServerComponentHydration()`
   * (the integration's install); absent in CSR bundles and on pages without
   * server components (nothing to hold). Cross-package wiring; not part of
   * the user-facing API.
   *
   * @internal
   */
  holdBoundary?: (id: string) => () => void;
  /**
   * Hold hydration open with no boundary or owner: one pending registration
   * until the returned release runs (call it once). `hydrate()` takes one while
   * a root waits on its module preload. Assigned by `enableHydration()`.
   *
   * @internal
   */
  holdHydration?: () => () => void;
  /**
   * Run `fn` as a CLAIM of server-rendered DOM under `id`'s keys — the
   * re-entry a streamed `<Loading>` resume takes, for an integration that
   * owns server markup wholesale (the frames client's adopted occurrences):
   * the keys under `id` gathered into the registry, hydrating on for the
   * synchronous window, the current owner the claim owner (a render the
   * window forces elsewhere is a client render — `isClaiming`), `scope`
   * the registry/gather pair the claimant adopted under when another
   * `hydrate()` root may have replaced the live one since (#2917). Call it
   * only once a root has gathered (`sharedConfig.registry` is set): there
   * is nothing to claim against before. Assigned by
   * `enableServerComponentHydration()` (the integration's install); absent
   * in CSR bundles and on pages without server components. Cross-package
   * wiring; not part of the user-facing API.
   *
   * @internal
   */
  hydrateWindow?: <T>(
    id: string,
    fn: () => T,
    scope?: { registry?: Map<string, object>; gather?: (key: string) => void }
  ) => T;
  /**
   * The roots of the claim in progress when its range may be detached (an
   * async slot fill renders before its boundary re-inserts it): the DOM
   * runtime's hydration guard reads connectivity to tell claimed server
   * nodes from fresh clones, and a node under one of these is as claimed as
   * a connected one. Set by the claimant around its `hydrateWindow` (the
   * frames client), read by the DOM runtime.
   *
   * @internal
   */
  claimRoots?: Node[];
};

/**
 * Shared hydration coordination object — populated by `enableHydration()` and
 * consumed by the hydration-aware primitive wrappers and SSR streaming
 * runtime. Cross-package wiring; not part of the user-facing API.
 *
 * @internal
 */
export const sharedConfig = {
  // On the prototype: V8 slows an object whose own data property turns into an accessor.
  __proto__: { done: false, hydrating: false }
} as unknown as SharedConfig;

// Installed on sharedConfig by enableHydration(): defining it in the object
// literal above retains getContext/NoHydrateContext/getNextChildId (and the
// signals context/error machinery behind them) in every CSR bundle that
// imports sharedConfig, i.e. all of them (#2883 phase 3).
function hydrationGetNextContextId(): string {
  const o = getOwner();
  if (!o) throw new Error(`getNextContextId cannot be used under non-hydrating context`);
  if (getContext(NoHydrateContext)) return undefined as unknown as string;
  return getNextChildId(o);
}

// Dev only — the peek twin of hydrationGetNextContextId (see the slot's doc).
// Referenced only under the dev gate in enableHydration(), so the prod and
// observe builds shake it.
function hydrationDevPeekNextContextId(): string | undefined {
  const o = getOwner();
  return o && o.id != null ? peekNextChildId(o) : undefined;
}

const noop = () => {};

// === Hydration phase API ===

let _hydrationEndCallbacks: (() => void)[] | null = null;
let _pendingBoundaries = 0;
let _hydrationDone = false;
let _snapshotRootOwner: Owner | null = null;
// The boundary owner whose resume window is open (null during a root pass,
// which claims everything). Reached as `sharedConfig.isClaiming`. Or no
// owner, so nothing claims: `~clock`, a window over the flush round it
// opened in, where a latched node re-serves its server answer
// (readSerializedOrCompute) — hydration's own pass over served answers: a
// hydrated `<Errored>`'s content run (hydratedCreateErrorBoundary) and the
// round a served answer lands in (`servedPass`). Never 0: `~` maps every
// round to a truthy number.
let _claimOwner: Owner | number | null = null;
// The flush round the last claim window opened in (`clock`).
let _claimRound: number | undefined;
// Under a hydrated `<Errored>` that shows the server's fallback the markup
// is the fallback's: nothing its content creates claims — in the content's
// own run (the `~clock` window) or later, wherever its children are created
// lazily (a context provider's, a function child's, a nested boundary's,
// Show/For's: in the boundary's flatten, after that window closed, #4348).
// The boundary's owner carries the mark (`_nc`), so the check walks the
// owner chain in the root pass too. `served` (readSerializedOrCompute, a
// rerun inside the claim re-serving its answer) asks about the window alone.
function isClaiming(served?: 1): boolean {
  // Runs per hydrated node: until a window has opened, no owner is marked and
  // the walk is skipped.
  for (
    let owner: Owner | null = _claimOwner || _claimRound! >= 0 ? getOwner() : null;
    owner;
    owner = owner._parent
  )
    if (owner === _claimOwner || ((owner as any)._nc && !served)) return owner === _claimOwner;
  return !_claimOwner;
}

/** @internal — shared with the store adapter module (store-hydration.ts). */
export function markTopLevelSnapshotScope() {
  if (_snapshotRootOwner) return;
  let owner: Owner | null = getOwner();
  if (!owner) return;
  while (owner._parent) owner = owner._parent;
  markSnapshotScope(owner);
  openLiveScope(owner);
  _snapshotRootOwner = owner;
}

// Whether a hydration pass is still claiming server-rendered DOM. Reached by
// the refresh runtime as `sharedConfig.isHydrationInProgress` (#2919) —
// deliberately NOT a named export so app code isn't invited to branch on
// hydration state.
function isHydrationInProgress(): boolean {
  return !_hydrationDone && (sharedConfig.hydrating || _pendingBoundaries > 0);
}

/**
 * Whether the code running now is claiming server-rendered DOM: the root
 * pass of `hydrate()`, or code under a streamed `<Loading>` boundary while
 * that boundary resumes. `false` on the server, in client-only renders,
 * after hydration, and in a render a resume window triggers outside the
 * resuming boundary (that render builds fresh DOM).
 *
 * Not reactive: read it where a component or primitive is created. While it
 * is `true`, render what the server rendered, and switch to the client-only
 * value from `onSettled`.
 *
 * @example
 * ```ts
 * const [width, setWidth] = createSignal(isHydrating() ? 0 : el.offsetWidth);
 * onSettled(() => setWidth(el.offsetWidth));
 * ```
 */
export function isHydrating(): boolean {
  return sharedConfig.hydrating && (!sharedConfig.isClaiming || sharedConfig.isClaiming());
}

/**
 * Whether the calling owner sits where hydration applies — not under
 * `<NoHydration>`, or back under a nested `<Hydration>` — so a value keyed
 * to this position reaches a hydrating client. On the server it also
 * requires the owner to belong to a render in progress. `false` with no
 * owner (a promise continuation, an IO callback): read it where the owner
 * is known. On the client, `<Hydration>` is a passthrough, so inside a
 * `<NoHydration>` zone (which renders only outside hydration) this stays
 * `false` even under a nested `<Hydration>`.
 *
 * Solid decides this itself for its own values. A library writing keyed
 * values with `getHydrationWriter()` reads it to make the same decision.
 */
export function isHydratable(): boolean {
  return !!getOwner() && !getContext(NoHydrateContext);
}

// Also reached as `sharedConfig.onHydrationEnd` (the runtimes in this repo)
// and by the store adapter module (store-hydration.ts).
/**
 * Runs `callback` once, when the hydration phase ends: the root pass of
 * `hydrate()` is over and every streamed `<Loading>` boundary (and every
 * hold an integration registers, such as server-component content waiting
 * for its data) has resumed or been cancelled. When no hydration is in
 * progress — before `hydrate()` starts, after the phase has ended, in a
 * client-only render, on the server — it runs in the next microtask.
 *
 * Intended for test tooling and markers, such as an attribute an end-to-end
 * test waits for. Do not branch what the app renders on it: read
 * `isHydrating()` where a value must match the server, and switch to the
 * client-only value from `onSettled`.
 *
 * - **Register it after calling `hydrate()`.** Registered before hydration
 *   starts, the callback runs in the next microtask and does not wait for
 *   hydration work started afterward. The same holds when `hydrate()` parks
 *   because the entry ran while the parser was still inside the server
 *   shell (an `async` entry script): hydration starts at the shell-end
 *   marker, after `hydrate()` has returned.
 * - **It does not say hydration succeeded.** When a document root's module
 *   preload fails, hydration is abandoned with the server markup left in
 *   place and not interactive, and the callback still runs. A non-document
 *   root whose preload fails runs it before falling back to a client render.
 * - **It waits for every hydration root started so far.** A root whose
 *   render waits on its module preload holds the phase open until it has
 *   rendered, or until its preload fails.
 *
 * @example
 * ```ts
 * hydrate(() => <App />, document);
 * onHydrationEnd(() => {
 *   document.documentElement.dataset.hydrated = "";
 * });
 * ```
 * @experimental
 */
export function onHydrationEnd(callback: () => void): void {
  if (_hydrationDone || (!sharedConfig.hydrating && _pendingBoundaries === 0)) {
    queueMicrotask(callback);
    return;
  }
  if (!_hydrationEndCallbacks) _hydrationEndCallbacks = [];
  _hydrationEndCallbacks.push(callback);
}

function drainHydrationCallbacks() {
  if (_hydrationDone) return;
  _hydrationDone = true;
  _doneValue = true;
  clearSnapshots();
  setSnapshotCapture(false);
  flush();
  const cbs = _hydrationEndCallbacks;
  _hydrationEndCallbacks = null;
  if (cbs) for (const cb of cbs) cb();
  setTimeout(() => {
    // A root that started since (in this tick, or from a callback above)
    // reopened the phase; its own end cleans up (preload-hold.spec.tsx).
    if (!_hydrationDone) return;
    if (IS_DEV && sharedConfig.verifyHydration) sharedConfig.verifyHydration();
    if ((globalThis as any)._$HY) (globalThis as any)._$HY.done = true;
    sharedConfig.registry?.clear();
  });
}

function checkHydrationComplete() {
  // Not while a root's synchronous pass is running: a disposal-time release
  // (#2917) may hit zero while another root is still claiming DOM.
  if (!_hydratingValue && _pendingBoundaries === 0) drainHydrationCallbacks();
}

// Backing values for property interceptors (installed by enableHydration)
let _hydratingValue = false;
let _doneValue = false;

// === Override slots for hydration-aware primitives (tree-shakeable) ===
// Only assigned inside enableHydration(). If enableHydration is never called
// (no hydrate() import), the hydrated* functions and their dependencies
// (MockPromise, subFetch) are eliminated by the bundler.

let _createMemo: Function | undefined;
let _createErrorBoundary: Function | undefined;
let _createEffect: Function | undefined;
let _createLoadingBoundary: Function | undefined;
// The store/optimistic families get GENERIC adapters instead of one slot per
// primitive: the adapter is parameterized by the core implementation, and
// each wrapper below passes its own (createStore hands in coreStore, etc.).
// This keeps the store engine (store/reconcile/projection/optimistic in
// @solidjs/signals, ~7 KB gz) out of enableHydration()'s reference graph —
// it is retained by the wrapper, i.e. only when the app imports the
// primitive. A hydrating app with no store usage shakes the whole engine; an
// app that uses stores gets exactly the same hydration behavior as before,
// because the adapter travels with enableHydration() and the engine with the
// import the app already has. There is no state where a hydrating store call
// can miss its adapter: `sharedConfig.hydrating` can only be true after
// enableHydration() installed these.
//
// The store adapter lives in store-hydration.ts, and the install below is
// its only reference from this module: a page whose root pass creates no
// derived store has no reader of the slot, the write is dead, and the
// adapter leaves the bundle with it. The one other consumer — the
// container-trace materializer in the frames traces tier — bundles its own
// copy of the adapter module rather than reading this slot, so that lazy
// chunk never pins the adapter into the entry (hydration-split-measured.md
// §3.1; the reason the slot is not read from any other dist entry).
let _hydrateSignalLike: ((coreFn: Function, fn: any, options?: any) => any) | undefined;
let _hydrateStoreLike:
  | ((coreFn: Function, fn: any, initialValue: any, options?: any) => any)
  | undefined;
// lazy()'s server-module lookup: only meaningful under hydration, so the
// implementation (and peekNextChildId/_$HY access behind it) installs here
// rather than shipping in CSR bundles that use lazy() (#2883 phase 3).
export let _lazyHydrationLookup:
  | (<T>(
      comp: (() => T | undefined) | undefined,
      moduleUrl?: string,
      exportName?: string
    ) => (() => T) | undefined)
  | undefined;

// --- Hydration helpers ---

// A `static {}` block marks the class as side-effectful, so bundlers retain
// it in EVERY client bundle even with zero references; the PURE-annotated
// factory shakes with its only consumer, subFetch (#2883 phase 3).
const MockPromise = /* @__PURE__ */ (() => {
  class MockPromise {
    catch() {
      return new MockPromise();
    }
    then() {
      return new MockPromise();
    }
    finally() {
      return new MockPromise();
    }
  }
  for (const k of ["all", "allSettled", "any", "race", "reject", "resolve", "try"] as const) {
    (MockPromise as any)[k] = () => new MockPromise();
  }
  (MockPromise as any).withResolvers = () => ({
    promise: new MockPromise(),
    resolve() {},
    reject() {}
  });
  return MockPromise;
})();

/**
 * @internal — subFetch's nesting depth. lazy()/lazyModule() read it so a
 * loader promise made during a trace (possibly from the MockPromise stub)
 * never becomes their cached module load (#4013).
 */
export let tracing = 0;

/** @internal — shared with the store adapter module (store-hydration.ts). */
export function subFetch<T>(fn: (prev?: T) => any, prev?: T) {
  const ogFetch = fetch;
  const ogPromise = Promise;
  tracing++;
  try {
    window.fetch = () => new MockPromise() as any;
    Promise = MockPromise as any;
    const result = fn(prev);
    // An async GENERATOR's body has not run yet — its reads before the
    // first suspension are part of the compute, so pull once under the
    // mocks to track them. A generator object is its own iterator; any other
    // async iterable (a live call's reconnecting iterable, a deserialized
    // stream's adapter read out of an adopted value) is data the compute
    // already constructed, and pulling it here would be a real consumption
    // under a fake Promise — an adapter minting its resolver through the
    // global at pull time is left with a dead entry in its queue.
    if (
      result &&
      typeof result.next === "function" &&
      typeof result[Symbol.asyncIterator] === "function"
    ) {
      const it = result[Symbol.asyncIterator]();
      if (it === result) it.next();
    }
    // The trace run's flight is never consumed (the serialized value is
    // authoritative) — an async fn returns a REAL promise (engine-internal,
    // the MockPromise swap can't intercept it), so a rejecting compute
    // (#2997: server-rejected async adopted on the client) must be observed
    // here or it surfaces as an unhandled rejection.
    if (result && typeof result.then === "function") result.then(undefined, noop);
    // D-42 (dev, CAUGHT_REACTIVE_READ): a flight-shaped trace result carries
    // a read's throw as its rejection (an async body's, a generator's first
    // pull) — the throw continuing, not a catch — and the discarded flight
    // never settles against the node, so the served answer the wrapper
    // returns instead must not be judged as the body's own.
    if (
      IS_DEV &&
      result &&
      (typeof result.then === "function" || typeof result[Symbol.asyncIterator] === "function")
    )
      forgetThrownRead();
    return result;
  } finally {
    window.fetch = ogFetch;
    Promise = ogPromise;
    tracing--;
  }
}

/** @internal — shared with the store adapter module (store-hydration.ts). */
export function syncThenable(value: any) {
  return {
    then(fn: any) {
      fn(value);
    }
  };
}

/**
 * A served pass: `write(x)` lands a served answer — the server's answer for a
 * node arriving (the async runtime writes it and flushes, synchronously),
 * or a boundary's fresh render (its trigger; `adopt`: the boundary's owner,
 * hydrating, so what it creates adopts its server answer by id, claiming
 * nothing) — and the flush round that carries it is
 * hydration's own pass over served answers (`_claimOwner`, that round). A
 * node that adopted its own server answer re-runs there because the
 * server's answer for something it reads arrived, not because a client
 * write diverged it, and re-serves that answer (readSerializedOrCompute).
 * No client write is swallowed: the ones already made flush first, outside
 * the pass, and one made during it (an effect's) runs in a later round of
 * the flush, where a node it reaches computes. Runs from a settled promise,
 * outside any claim window.
 */
const servedPass = (write: (x?: any) => void, adopt?: Owner | false) => (x?: any) => {
  flush();
  // Adopting, hydration is on but nothing claims: the render is a client
  // render, and opens no claim's scope (the `hydrating` setter, which would
  // release one, is bypassed here). The boundary's owner is the pass's
  // snapshot scope, released with it below: what the render adopts answers
  // the inputs the server rendered with, so a client write made before the
  // fragment arrived — none of its readers existed then — is served the
  // snapshot here, marks its readers stale, and replays at the release: they
  // compute against the client's value, as a claimed resume's do (D8,
  // #4588). Not a refetch: the input changed (#4273). A scope left open
  // would hold every write made in it — a client-only node's gate (a
  // <Portal>) never opening.
  _hydratingValue = _snapshotRootOwner = !!adopt as any;
  _claimOwner = ~clock;
  if (adopt) markSnapshotScope(adopt);
  // An uncaught error (no client boundary for a served error) leaves the
  // flush by throwing: the pass still ends, and hydration still completes
  // — a boundary's fresh render is its resume, done all the same. (Outside
  // a resume the check is a no-op: hydration is done, or boundaries are
  // pending.)
  try {
    write(x);
    flush();
  } finally {
    _claimOwner = _hydratingValue = _snapshotRootOwner = null as any;
    if (adopt) releaseSnapshotScope(adopt);
    checkHydrationComplete();
  }
};

/**
 * Unwrap a serialized hydration map entry. Only call when the map HAS an
 * entry for this id — presence is the caller's decision (`sharedConfig.has`),
 * because the serialized value itself may be null/undefined (#2914).
 *
 * Settled serialization refs are (promise) objects stamped with a numeric
 * status `s` (1 = fulfilled, 2 = rejected) and payload `v`. The payload is
 * read directly — `v ?? ref` would leak the ref object for nullish payloads.
 *
 * @internal — shared with the store adapter module (store-hydration.ts).
 */
export function readHydratedValue(initP: any, refresh: () => void, options?: any) {
  refresh();
  if (initP != null && typeof initP === "object") {
    // Commit #0 (loadingValue/seedLoadingValue): the server flushed markup
    // from the loading value, so the hydrating client must serve the same
    // value through the synchronous claim walk — a settled landing must NOT
    // unwrap synchronously here (structure computed from the real data would
    // claim against placeholder DOM). Hand the async runtime a clean thenable
    // (the settled refs are stamped `s`/`v`, which the core would also
    // fast-adopt): the landing applies on the microtask after the walk.
    if (!hasLoadingWindow(options)) {
      if (initP.s === 2) {
        // The stamp is the consumption: nothing ever `.then`s the serialized
        // promise itself, so observe its rejection here or the deserialized
        // record surfaces as an unhandled rejection (#2997).
        initP.then?.(undefined, noop);
        throw initP.v;
      }
      if (initP.s === 1)
        return isAsyncIterable(initP.v)
          ? { [Symbol.asyncIterator]: () => normalizeIterator(initP.v[Symbol.asyncIterator]()) }
          : initP.v;
    }
    // Still in flight (or a loading window's): the runtime lands it, in a
    // served pass for the node it lands.
    if (typeof initP.then === "function")
      return { then: (a: any, b: any) => initP.then(servedPass(a), servedPass(b)) };
  }
  return initP;
}

/**
 * Nodes that have taken the serialized-adoption path once. Any LATER entry
 * means a dependency changed while the node was held on its server value —
 * the recompute itself is absorbed (the latch re-serves the serialized
 * value, as it must), and with the node then clean, nothing would ever
 * re-run it after hydration: the mid-stream change would be silently lost,
 * not deferred. Arming the takeover gate on that re-entry re-runs exactly
 * the diverged nodes against their live sources when hydration ends.
 * (Async settles commit through the adopted thenable without re-entering
 * the wrapper, so re-entry here is invalidation-driven — save one: a later
 * tracked read retries an errored async node (PJ-R35) with nothing changed.
 * A hydrated failure's content run re-serves that one, below.)
 */
const latchedOnce = new WeakSet<object>();

/** Shared “serialized init or run compute” path for memo/signal/optimistic/effect under hydration.
 * `value`: the node's readers read its value (memo/signal/optimistic), so its
 * server answer is its snapshot.
 *
 * @internal — shared with the store adapter module (store-hydration.ts). */
export function readSerializedOrCompute(
  compute: (prev: any) => any,
  prev: any,
  options?: any,
  value?: boolean
) {
  const o = getOwner()!;
  // A node armed for takeover computes once its gate is open — its own
  // section's hydration is over even if the page's is not (#D8: a live
  // node in the shell must not wait for a slow boundary). Checked before
  // the serialized short-circuit below, which would otherwise re-latch it.
  const gate = nodeGate.get(o);
  if (gate && (sharedConfig.done || gate())) return takeOver(o, gate, compute, prev);
  // A computation must adopt its serialized server value for the whole
  // hydration lifecycle (`!done`), not just inside a synchronous resume window.
  // A streamed section can recompute between chunks; running the client body
  // there would commit a fresh Promise and orphan the server-streamed fragment.
  // So short-circuit to the server value whenever one is still waiting; once
  // hydration is `done`, always compute.
  if (sharedConfig.done) return compute(prev);
  if (!sharedConfig.has!(o.id!)) {
    const result = compute(prev);
    // No serialized value, yet the compute answered a LIVE source that
    // carries the DOCUMENT's answer (LIVE_LOCAL): the node is an
    // unserialized reader of a live server component the page is showing
    // (a `dynamic()` factory hoisted to module scope has no id to hydrate
    // by; it consumes the source itself), and the call was answered locally by the
    // adopted markup (a frames intercept), not by a wire. That answer is
    // the value now — there is no serialized value to hydrate, the markup
    // is the value — and the node takes over at its scope's release
    // exactly as a serialized live node does: the takeover run re-invokes,
    // and the new iteration yields this value first, then connects (RFC 11
    // §9.5, Client face 3). The iterable itself is never started here.
    if (
      options?.ssrSource !== "hybrid" &&
      result != null &&
      typeof result === "object" &&
      result[LIVE_SOURCE] &&
      result[LIVE_LOCAL] !== undefined
    ) {
      armLiveTakeover(o);
      return result[LIVE_LOCAL];
    }
    return result;
  }
  // Divergence arming is a "server"/default-mode contract only: hybrid's
  // sync/promise flavor deliberately latches (re-running its compute at done
  // would clobber the adopted value — the refetch the hybrid wrappers' rule 6
  // rules out), and the hybrid wrappers re-enter this path for every later
  // run of such a node, not only on divergence.
  const initP = sharedConfig.load!(o.id!);
  if (latchedOnce.has(o)) {
    // A rerun outside the claim in progress by a node no pending boundary
    // holds: its section's hydration is over, so the rerun answers a client
    // write and computes, rather than re-adopting the server value until the
    // page's last boundary resumes. Never in hydration's own pass over
    // served answers (`_claimOwner` is `~clock`): a source's server answer
    // arriving, or a hydrated failure's content reading the node — a later
    // tracked read retries an errored async node (PJ-R35) with nothing
    // changed. No client write diverged it there: it re-serves its own
    // answer, an error included, and arms nothing — no ask, no loading flash
    // (#4287, #4306). A served pass covers the round its answer lands in
    // (`servedPass`): a later round of that flush is an effect's write
    // re-running the node, which computes. A served rejection re-serves in a
    // claim window's own round too (`_claimRound`): a reader the resume
    // creates there, on a later round than the one the rejection landed in,
    // retries it with nothing changed — an `isPending` of a memo over it,
    // outside the claim, re-asked it (#4375). A write an effect makes there
    // runs in a later round, which computes.
    if (
      options?.ssrSource !== "hybrid" &&
      _claimOwner !== ~clock &&
      !(initP?.s === 2 && _claimRound === clock)
    ) {
      let p: Owner | null = o;
      while (p && !(p as any)._hp) p = p._parent;
      if (!p && !(sharedConfig.hydrating && isClaiming(1))) return compute(prev);
      armLiveTakeover(o);
    }
  } else {
    latchedOnce.add(o);
    // A server answer still streaming is what a pending boundary reading the
    // node was rendered with: when it lands it is the node's snapshot, as a
    // settled one is from creation. A client write that takes the compute
    // over first (above) drops the landing, not the snapshot — the boundary
    // claims what its markup shows, then replays the client's value at its
    // release.
    if (value && initP?.then) initP.then((v: any) => markSnapshotScope(o, v), noop);
  }
  return readHydratedValue(
    initP,
    () => {
      const traced = subFetch(compute, prev);
      if (options?.ssrSource !== "hybrid" && traced != null && traced[LIVE_SOURCE])
        armLiveTakeover(o, !hasLoadingWindow(options) && initP?.then && !initP.s);
      return traced;
    },
    options
  );
}

/**
 * The takeover run: the real compute, against live sources. A live answer
 * is told the value the page was served with (`prev`, the adopted SSR
 * value) so its first connection can name it as the position it already
 * holds — a takeover that finds the same value on the server then costs
 * nothing on the wire (the transport's digest-equal skip). Stamped on the
 * takeover run only; the node's later recomputes are ordinary.
 */
function takeOver(o: Owner, gate: () => boolean, compute: (prev: any) => any, prev: any) {
  const result = compute(prev);
  if (gate !== TAKEN) {
    nodeGate.set(o, TAKEN);
    if (result != null && typeof result === "object" && result[LIVE_SOURCE])
      result[LIVE_RESUME_FROM] = prev;
  }
  return result;
}

/**
 * A thenable that never settles. The pre-hydration gate on an
 * `ssrSource: "client"` source returns this instead of prev: a sync return
 * would count as the node's first real answer — for a loading-window node it
 * would close the window, making the post-hydration compute pending-class
 * (isPending true) even though that compute IS the node's first question;
 * for a bare node it would commit `undefined` as an observed answer. A
 * never-landing flight keeps the node unasked through the gate — commit #0
 * (when declared) serves verdict-quiet, a bare node stays uninitialized —
 * until the real first flight lands, exactly like a fresh CSR mount. The
 * gate flip's recompute supersedes it (`_inFlight` is replaced; the
 * callbacks never fire), so sharing one frozen instance is safe.
 *
 * @internal — shared with the store adapter module (store-hydration.ts).
 */
export const UNASKED: PromiseLike<never> = { then() {} } as any;

/**
 * Live-source brand (registered symbol — set by the transport's `live()`
 * declaration; registered so separately bundled copies agree). See the
 * server counterpart in server/signals.ts: the server takes a live
 * source's first value and closes (auto-hybrid), so the client's adopted
 * value is only the t=0 face — the node must re-run its compute after
 * hydration to reconnect. The brand is detected in the trace run the
 * adoption path already performs (subFetch invokes the compute; a live
 * call constructs its iterable synchronously with no wire activity).
 */
const LIVE_SOURCE = Symbol.for("solid.LiveSource");

/**
 * Where a takeover resumes from (registered symbol; read by the transport's
 * `live()` iteration): the adopted SSR value, stamped on the live answer
 * the takeover run returns so its first connection names the position the
 * page already holds.
 */
const LIVE_RESUME_FROM = Symbol.for("solid.LiveResumeFrom");

/**
 * The document's answer for a live call (registered symbol; filed by the
 * transport's `live()` when an integration already shows the call at t=0 —
 * a frames boundary the page carries). A hydrating node without a
 * serialized value adopts it as its value and arms its takeover; see
 * readSerializedOrCompute.
 */
const LIVE_LOCAL = Symbol.for("solid.LiveLocal");

// Takeover gates, one per hydration scope: nodes that trace-detected a live
// compute (or diverged while latched) read their scope's gate (tracked);
// the scope's release flips it, recomputing exactly those nodes — whose
// compute wrapper then runs the real compute, reconnecting. The stale
// adopted value serves until the reconnect's first yield lands (pending
// recomputes serve prev), so takeover is seam-free.
//
// The scope is the nearest open snapshot scope above the node — the root
// pass, or the boundary whose resume window created it — so a live node in
// the shell takes over when the root pass ends, not when the last boundary
// lands, and a node under a boundary takes over when THAT boundary
// hydrates (D8). A node armed with no scope open (re-entered between
// streamed chunks) falls back to a gate hydration's end flips, and so does
// one whose serialized value is still in flight unless it serves a loading
// value (#3764: a boundary claims against that value). An entry is
// discarded on flip so a later hydration pass (islands) arms a fresh one;
// `nodeGate` outlives it so a taken-over node keeps computing.
const openScopes = new Set<Owner>();
const liveGates = new Map<Owner | null, [() => boolean, (v: boolean) => void]>();
const nodeGate = new WeakMap<Owner, () => boolean>();
const TAKEN = () => true;
function liveScopeOf(o: Owner): Owner | null {
  if (openScopes.size === 0) return null;
  let owner: Owner | null = o;
  while (owner) {
    if (openScopes.has(owner)) return owner;
    owner = owner._parent;
  }
  return null;
}
function armLiveTakeover(o: Owner, streaming?: boolean) {
  let gate = nodeGate.get(o);
  if (!gate) {
    // a still-streaming value is what some pending boundary will claim
    // against, wherever it sits: wait for hydration's end (#3764)
    const scope = streaming ? null : liveScopeOf(o);
    let entry = liveGates.get(scope);
    if (!entry) {
      // A boundary's cleanup can end hydration, and write this (dev: `ownedWrite`).
      entry = IS_DEV ? coreSignal(false, { ownedWrite: true }) : coreSignal(false);
      liveGates.set(scope, entry);
      if (scope === null)
        onHydrationEnd(() => {
          liveGates.delete(null);
          entry![1](true);
        });
    }
    gate = entry[0];
    nodeGate.set(o, gate);
  }
  gate();
}
function openLiveScope(scope: Owner) {
  openScopes.add(scope);
}
function releaseLiveScope(scope: Owner) {
  openScopes.delete(scope);
  const entry = liveGates.get(scope);
  if (!entry) return;
  liveGates.delete(scope);
  entry[1](true);
}

/** Options carry commit #0 — the loading window must hold through the claim walk.
 *
 * @internal — shared with the store adapter module (store-hydration.ts). */
export function hasLoadingWindow(options: any): boolean {
  return (
    options != null &&
    typeof options === "object" &&
    ("loadingValue" in options || options.seedLoadingValue === true)
  );
}

/**
 * Forward an iterator's `return()`: the source's own answer when it is a
 * promise, otherwise a synchronously-settling thenable of the done result
 * (the hydration resume path must not wait a microtask for it).
 *
 * @internal — shared with `solid-js/internal/container-trace`.
 */
export function forwardIteratorReturn(it: any, value?: any) {
  const returned = it.return?.(value);
  return returned && typeof returned.then === "function"
    ? returned
    : syncThenable(returned ?? { done: true, value });
}

function pullStep(it: any) {
  try {
    return it.next();
  } catch (e) {
    const rejected = Promise.reject(e);
    rejected.catch(noop);
    return rejected;
  }
}

function normalizeIterator(it: any, deferFirst?: boolean) {
  let first = true;
  let buffered: any = null;
  return {
    next() {
      if (first) {
        first = false;
        const r = it.next();
        if (r && typeof r.then === "function") return r;
        // Loading window (loadingValue): commit #0 must serve through the
        // synchronous claim walk. A fully-buffered replay (loaded mode)
        // delivers its first yield synchronously, which would close the
        // window mid-walk — the client would compute real-data structure
        // against placeholder markup. Defer it one microtask; the sync
        // delivery stays for windowless nodes, whose claim NEEDS the value.
        return deferFirst ? Promise.resolve(r) : syncThenable(r);
      }
      if (buffered) {
        const b = buffered;
        buffered = null;
        return b;
      }
      let latest = pullStep(it);
      if (latest && typeof latest.then === "function") return latest;
      let result = latest;
      while (!latest.done) {
        const peek = pullStep(it);
        if (peek && typeof peek.then === "function") {
          buffered = peek;
          break;
        }
        latest = peek;
        // Conflate the buffered backlog to its LATEST data yield — one visible
        // update, the same final state the store path's batched patch
        // application produces. The stream's done result must not clobber
        // that value (a completed-before-hydration stream buffers its done
        // result right behind the data): deliver the value from this pull and
        // hand the done result to the next one.
        if (!latest.done) result = latest;
        else if (result !== latest) buffered = Promise.resolve(latest);
      }
      return Promise.resolve(result);
    },
    return(value?: any) {
      buffered = null;
      return forwardIteratorReturn(it, value);
    }
  };
}

/**
 * Apply a projection's recorded patch batch — `[path, value]` writes,
 * `[path]` deletes, `[path, value, 1]` splice-inserts — to a draft. The
 * continuation protocol a server projection serializes as (hydration
 * resume below; a container trace at the slot border, consumed by
 * `solid-js/internal/container-trace`).
 *
 * @internal
 */
export function applyPatches(target: any, patches: any[]) {
  for (const patch of patches) {
    const path = patch[0];
    let current = target;
    for (let i = 0; i < path.length - 1; i++) current = current[path[i]];
    const key = path[path.length - 1];
    if (patch.length === 1) {
      Array.isArray(current) ? current.splice(key as number, 1) : delete current[key];
    } else if (patch.length === 3) {
      (current as any[]).splice(key as number, 0, patch[1]);
    } else {
      current[key] = patch[1];
    }
  }
}

/** @internal — shared with the store adapter module (store-hydration.ts). */
export function isAsyncIterable(v: any): boolean {
  return v != null && typeof v[Symbol.asyncIterator] === "function";
}

/**
 * Whether the current owner has no hydration id counter to consume — no
 * owner at all (`runWithOwner(null, …)`, a detached creation), or an owner
 * under an id-less tree (a detached `createRoot` without `id`). Positional
 * hydration peeks the next child id off the owner, which throws for both
 * (`childId`: `null._config`, "owner without an id"); and the server
 * serializes nothing for such a node (its `owner.id` guard), so there is
 * nothing to look up. Every facade takes the same non-hydrating path
 * `transparent` takes (#3609) — the predicate lazyHydrationLookup already
 * applied. Owned nodes under an id-carrying owner are unaffected.
 *
 * @internal — shared with the store adapter module (store-hydration.ts).
 */
export function noHydrationId(): boolean {
  const o = getOwner();
  return !o || o.id == null;
}

/**
 * The hybrid handoff run's client source, as the engine consumes it (#3498,
 * #3574). The run continues the adopted answer's stream (rule 5), so it must
 * not open a pending window: step 0 is the adopted answer itself,
 * landed synchronously (a sync first yield is a landed first answer to
 * `handleAsync`, and a stream is not pending between yields), and the
 * source's real first yield — the duplicate — is step 1, discarded as
 * before. Without the quiet step the store read pending from the handoff
 * until that yield, and any consumer created in between — a streamed
 * `<Loading>` resuming to claim its fragment — selected its fallback against
 * resolved server content (#3574).
 *
 * `quiet` is what steps 0 and 1 yield — the adopted answer in the node's own
 * terms. A store yields `undefined`: a bare `yield` commits the draft as-is,
 * and the duplicate's writes went to the shadow draft (`activate` switches
 * the proxy to the real draft once they have). A signal-shaped node
 * (hydrateSignalLike) yields the adopted value itself — its `prev` — so the
 * duplicate lands as an equal write, a no-op at the node.
 *
 * @internal — shared with the store adapter module (store-hydration.ts).
 */
export function wrapFirstYield(iterable: any, activate?: () => void, quiet?: any) {
  const srcIt = iterable[Symbol.asyncIterator]();
  let step = 0;
  return {
    [Symbol.asyncIterator]() {
      return {
        next() {
          if (step === 0) {
            step = 1;
            return syncThenable({ done: false, value: quiet });
          }
          const p = srcIt.next();
          if (step === 1) {
            step = 2;
            // The source's first yield, the duplicate.
            return p.then((r: any) => {
              activate?.();
              return r.done ? r : { done: false, value: quiet };
            });
          }
          return p;
        },
        return(value?: any) {
          return forwardIteratorReturn(srcIt, value);
        }
      };
    }
  };
}

/**
 * A hybrid node's still-pending server answer, adopted as a ONE-yield stream
 * (#3498; store and signal-shaped alike). The hybrid contract is that the
 * server consumes exactly one yield and the client continues the iteration —
 * this is that first yield, and the engine's pull for the next one is the
 * handoff.
 *
 * Why a stream and not the thenable itself: the handoff must run only once
 * the answer has actually LANDED in the node. This relies on the engine's
 * flight contract — latest-run-wins supersession (PJ-R26 in the signals
 * RULES-INDEX; flight-identity cancellation, #3122): `handleAsync` pulls a
 * stream's next step only from the previous step's commit (`asyncWrite`'s
 * continuation, `iterateOrRelease`), and it drops a landing whose flight is
 * no longer the node's `_inFlight` or whose node a newer write dirtied
 * (`asyncWrite`'s guards; a recompute nulls `_inFlight` and fires the flight
 * teardown first). So the second `next()` pull is the landed-and-committed
 * signal: `onLanded` fires exactly when the landing applied, and never for a
 * superseded flight — a dependency change that re-ran the store before the
 * landing (rule 4) leaves this stream orphaned and silent. A rejection is
 * the adopted answer (rule 3): the engine settles the error and pulls
 * nothing more, and `onRejected` only marks authority transferred so the
 * next non-handoff run (refresh(), a dependency change) runs the client
 * source. An orphaned stream's rejection reaches `onRejected` too, but the
 * engine drops the error (same guard) and the store is already live.
 *
 * @internal — shared with the store adapter module (store-hydration.ts).
 */
export function adoptedAnswerStream(thenable: any, onLanded: () => void, onRejected: () => void) {
  let pulled = false;
  return {
    [Symbol.asyncIterator]() {
      return {
        next() {
          if (pulled) {
            onLanded();
            return Promise.resolve({ done: true, value: undefined });
          }
          pulled = true;
          return {
            then(res: any, rej: any) {
              thenable.then(
                (v: any) => res({ done: false, value: v }),
                (e: any) => {
                  onRejected();
                  rej(e);
                }
              );
            }
          };
        }
      };
    }
  };
}

function hydrateSignalFromAsyncIterable(coreFn: Function, compute: any, options: any): any {
  const parent = getOwner()!;
  const expectedId = peekNextChildId(parent);
  if (!sharedConfig.has!(expectedId)) return null;
  const loaded = sharedConfig.load!(expectedId);
  if (!isAsyncIterable(loaded)) return null;

  const base = normalizeIterator(loaded[Symbol.asyncIterator](), hasLoadingWindow(options));
  // Terminal tracking for the live handover below. The wrapper thenable keeps
  // the base iterator's delivery timing: syncThenable runs its callback
  // synchronously, and windowless claims NEED that sync first value.
  let terminal = false;
  const it = {
    next() {
      const p = base.next();
      return {
        then(res: any, rej: any) {
          return p.then(
            (r: any) => {
              if (r.done) terminal = true;
              return res(r);
            },
            (e: any) => {
              terminal = true;
              if (rej) return rej(e);
              throw e;
            }
          );
        }
      };
    },
    return(value?: any) {
      return base.return(value);
    }
  };
  const iterable = {
    [Symbol.asyncIterator]() {
      return it;
    }
  };
  return coreFn((prev: any) => {
    // A run after the serialized stream reached its terminal state (done or
    // error) is a real invalidation — a dependency change or refresh() — and
    // the stream answers the OLD question (and is already consumed). Hand
    // over to the live compute (#3060). Runs BEFORE that are NotReady
    // retries of the same flight (e.g. the compute read a sibling async
    // source that was still pending) and must keep adopting the replay.
    if (terminal) return compute(prev);
    // Run the user compute up to its first await on the client so any reactive
    // dependencies read before the first suspension are tracked. subFetch mocks
    // fetch/Promise so the async generator cannot progress past that point —
    // the server iterator drives the actual values from here on.
    subFetch(compute, prev);
    return iterable;
  }, options);
}

// --- Hydration-aware implementations ---

// The shared pre-hydration gate lifecycle for the ssrSource branches
// (signal × client, store × client): create the node with a compute that
// branches on the gate, then flip it — the flip's recompute is the node's
// first real run. `ownedWrite` because the write happens inside the node's
// own creation scope. (The hybrid branches flip their own gate at the
// adopted answer's landing instead — see hydrateStoreLikeFn, #3498, and
// hydrateSignalLike's hybrid branch.)
/** @internal — shared with the store adapter module (store-hydration.ts). */
export function withHydrationGate(create: (hydrated: () => boolean) => any) {
  // No owner: the server never creates this signal, so it must take no
  // plain-signal identity (deferred hydration names signals by position).
  const [hydrated, setHydrated] = runWithOwner(null, () => coreSignal(false, { ownedWrite: true }));
  const result = create(hydrated);
  setHydrated(true);
  return result;
}

// One signal-shaped hydration body for memo/signal/optimistic — the families
// only ever differed in which core primitive committed the result, so the
// core function is a parameter. createOptimistic reaches this through the
// _hydrateSignalLike slot precisely so the wrapper does not statically couple
// the optimistic engine to this body (which would drag it into CSR bundles).
function hydrateSignalLike(coreFn: Function, fn: any, options?: any) {
  // Not hydrating positionally: a transparent node (invisible to the id
  // scheme — it must not peek, and adopt, the NEXT sibling's slot), or no id
  // counter to peek from (#3609). Straight to the core primitive.
  if (options?.transparent || noHydrationId()) return coreFn(fn, options);
  markTopLevelSnapshotScope();

  const ssrSource = options?.ssrSource;

  if (ssrSource === "client") {
    return withHydrationGate(hydrated =>
      coreFn((prev: any) => {
        // UNASKED (never prev) — a sync return would count as a first answer:
        // it would close a loading window before the real compute ever runs,
        // or commit `undefined` on a bare node (see UNASKED).
        if (!hydrated()) return UNASKED;
        return fn(prev);
      }, options)
    );
  }

  // Hybrid async-iterable handoff (#2993). The server consumes exactly one
  // yield from its iterator and serializes it as a plain promise — the
  // contract is that the CLIENT continues the iteration. Without this branch
  // a signal-shaped node would adopt the first yield and latch there forever
  // (readSerializedOrCompute only re-runs the compute on invalidation). The
  // handoff follows the store's rules 1–5 (see the rule block in
  // hydrateStoreLikeFn): it waits for the adopted answer to LAND (rule 1 —
  // the gate flips at the landing, never at creation: a creation flip ran
  // the client generator as a fresh flight ahead of the pending server
  // answer, superseding it and reading pending from creation until the
  // client's first yield — #3574's key miss on a streamed <Loading>, with a
  // wider window than the store's); only the handoff run's first yield is
  // the duplicate (rule 2); a rejected answer is adopted (rule 3); a
  // dependency change before the landing supersedes it (rule 4); and the
  // handoff opens no pending window (rule 5). Value semantics make the run
  // simpler than the store's — no shadow draft: the adopted answer is the
  // node's `prev`, so wrapFirstYield yields it as the quiet steps and the
  // duplicate lands as an equal write.
  //
  // The handoff only ARMS when the adoption pass saw an async-iterable
  // compute (rule 6 in the store's block): sync and promise-shaped hybrid
  // computes keep their documented adopt-the-serialized-value semantics
  // (re-running those would clobber the server value / trigger a client
  // refetch). For those nothing flips: the adoption IS the answer, and every
  // later run re-enters the adoption path — readSerializedOrCompute, the
  // "server" body, which re-adopts while hydration is open and runs the
  // compute live once it is done. (The creation flip this path used to make
  // for them was not a free re-adopt: the gate write is held by the snapshot
  // scope and replays at its release, AFTER `done` flips in the plain
  // hydrate() path — so the recompute ran the compute live, refetching what
  // the server had serialized.)
  if (ssrSource === "hybrid" && sharedConfig.has!(peekNextChildId(getOwner()!))) {
    // undefined until the trace has completed once: a sync NotReady from the
    // trace (the compute read a pending sibling before returning) leaves the
    // shape unknown, and the retry decides.
    let takeover: boolean | undefined;
    const detect = (prev: any) => {
      const r = fn(prev);
      takeover = isAsyncIterable(r);
      return r;
    };
    const [hydrated, setHydrated] = coreSignal(false, { ownedWrite: true });
    let live = false;
    const flip = () => {
      if (!live) setHydrated(true);
    };
    let adopted = false;
    let creating = true;
    let landedOnCreate = false;
    const result = coreFn((prev: any) => {
      if (live) return fn(prev);
      if (hydrated()) {
        // The handoff run (rule 5: quiet through its duplicate). The gate
        // only ever flips for an async-iterable compute.
        live = true;
        const r = fn(prev);
        return isAsyncIterable(r) ? wrapFirstYield(r, undefined, prev) : r;
      }
      if (adopted) {
        // Rule 4: the gate is down and an adoption already returned, so a
        // dependency changed. The recompute released the adopted flight, so
        // the server's late landing is dropped and its flip never comes.
        live = true;
        return fn(prev);
      }
      // Adoption; the trace inside detects the compute's shape. Re-entered
      // by a NotReady retry of the trace (nothing adopted yet), and — for a
      // non-iterable compute, which never arms — by every later run.
      let answer: any;
      try {
        answer = readSerializedOrCompute(detect, prev, options);
      } catch (e) {
        // The trace completed (an async-iterable compute cannot throw
        // synchronously), so this is the settled rejection — the adopted
        // answer (rule 3): authority transfers without a handoff run.
        if (takeover) live = true;
        throw e;
      }
      // Rule 6: a non-iterable compute's adoption is the answer.
      if (!takeover) return answer;
      adopted = true;
      if (answer != null && typeof answer.then === "function")
        return adoptedAnswerStream(answer, flip, () => (live = true));
      // Settled, landing synchronously in this run: flip after construction
      // (creation) or on a microtask (a retry inside a flush).
      if (creating) landedOnCreate = true;
      else queueMicrotask(flip);
      return answer;
    }, options);
    creating = false;
    // The creation flip: the handoff for a synchronously landed answer. An
    // untraced node (NotReady) has no shape yet, and a non-iterable compute
    // has nothing to hand off (rule 6).
    if (landedOnCreate) flip();
    return result;
  }

  // "server", "hybrid", or undefined — use serialized value from server
  const aiResult = hydrateSignalFromAsyncIterable(coreFn, fn, options);
  if (aiResult !== null) return aiResult;

  return coreFn((prev: any) => readSerializedOrCompute(fn, prev, options, true), options);
}

function hydratedCreateMemo(compute: any, options?: any) {
  if (!sharedConfig.hydrating) return coreMemo(compute, options);
  return hydrateSignalLike(coreMemo, compute, options);
}

function hydratedCreateSignal(fn?: any, second?: any) {
  if (typeof fn !== "function" || !sharedConfig.hydrating) return coreSignal(fn, second);
  return hydrateSignalLike(coreSignal, fn, second);
}

function hydratedCreateErrorBoundary<T, U>(
  fn: () => T,
  fallback: (error: () => unknown, reset: () => void) => U
): Accessor<T | U> {
  if (sharedConfig.hydrating && !noHydrationId()) {
    markTopLevelSnapshotScope();
    const expectedId = peekNextChildId(getOwner()!);
    // The server drew the fallback; the client's own run decides. The
    // content runs now with its data adopted by id but claiming no DOM —
    // the markup is the fallback's — so what it throws is the client's
    // error, held and tracked like any other. Content that runs clean keeps
    // the server's fallback up behind a hold: a render effect in the content
    // throwing the server's error until reset(), disposed with the content
    // when it re-runs (#4273).
    if (sharedConfig.has!(expectedId)) {
      const err = sharedConfig.load!(expectedId);
      // The content's owner, until a fallback is built.
      let o: any;
      const read = coreErrorBoundary(
        // While hydrating, a claim window over no owner (`~clock`): nothing
        // under it claims. (`hydrateWindow` with no id or scope — 0, the
        // shortest falsy — hydration already on and the snapshot root marked
        // above, only swaps the claim owner.) A later run claims nothing
        // either way: claims are read only while hydrating. The boundary's
        // owner (the content run's parent) is marked too: what the content
        // creates later under it — children it resolves lazily, in the
        // boundary's flatten after this window closed — claims nothing
        // either (#4348).
        () =>
          _hydratingValue
            ? hydrateWindow(
                0 as any,
                fn,
                0 as any,
                ((o = getOwner()), (o._parent._nc = 1), ~clock as any)
              )
            : fn(),
        (e, reset) => ((o = 0), fallback(e, reset))
      );
      // No fallback yet: the content ran clean. Hold the server's fallback
      // behind a render effect throwing its error once — until reset()
      // re-runs it, or the content re-runs and disposes it.
      if (o)
        runWithOwner(o, () =>
          coreRenderEffect(() => {
            if (o) throw ((o = 0), err);
          }, noop)
        );
      return read;
    }
  }
  return coreErrorBoundary(fn, fallback);
}

// --- Hydration-aware root ---

// A hydrating root is the snapshot scope from its first child on. The scope
// used to be marked lazily, by the first hydration-aware primitive created
// under it — so a control-flow memo made before that (Show's condition, on
// the core createMemo) sat outside it, and a user-tier write during the
// hydration pass (onSettled, createEffect) cascaded through it live: the
// branch it revealed claimed fresh templates against the registry, missed,
// and rendered detached (#3504). Marking at the root makes the scope
// creation-order independent: every write during the pass is held and
// replays at release, once the claim pass is over.
function hydratedCreateRoot(init: Function, options?: { id?: string; transparent?: boolean }) {
  return coreRoot(
    sharedConfig.hydrating
      ? dispose => {
          markTopLevelSnapshotScope();
          return init(dispose);
        }
      : (init as any),
    options
  );
}

// --- Hydration-aware effect implementations ---

function hydratedEffect(coreFn: Function, compute: any, effectFn: any, options?: any) {
  if (!sharedConfig.hydrating || options?.transparent || noHydrationId())
    return coreFn(compute, effectFn, options);

  const ssrSource = options?.ssrSource;

  if (ssrSource === "client") {
    let active = false;
    withHydrationGate(hydrated =>
      coreFn(
        (prev: any) => {
          if (!hydrated()) return prev;
          active = true;
          return compute(prev);
        },
        (next: any, prev: any) => {
          if (!active) return;
          return effectFn(next, prev);
        },
        options
      )
    );
    return;
  }

  // "server", "hybrid", or undefined — use serialized value from server
  markTopLevelSnapshotScope();
  coreFn((prev: any) => readSerializedOrCompute(compute, prev), effectFn, options);
}

function hydratedCreateRenderEffect(compute: any, effectFn: any, options?: any) {
  return hydratedEffect(coreRenderEffect, compute, effectFn, options);
}

function hydratedCreateEffect(compute: any, effectFn: any, options?: any) {
  return hydratedEffect(coreEffect, compute, effectFn, options);
}

// --- Public API ---

/**
 * Switches the primitive wrappers above (`createMemo`, `createSignal`,
 * `createStore`, etc.) into hydration-aware mode. Called by `hydrate()`
 * before mounting; cross-package wiring not part of the user-facing API.
 *
 * @internal
 */
// The server keys the module mapping by the hydration id of lazy()'s render
// memo; compute the same id positionally (peek — the memo consumes the slot).
// This keeps module identity fully server-side: glob/dynamically composed
// lazy modules hydrate without a moduleUrl.
function lazyHydrationLookup<T>(
  comp: (() => T | undefined) | undefined,
  moduleUrl?: string,
  exportName?: string
): (() => T) | undefined {
  const o = getOwner();
  const key = o && o.id != null ? peekNextChildId(o) : undefined;
  const cached = key != null ? (globalThis as any)._$HY?.modules?.[key] : undefined;
  // Hydration resolves the component synchronously from the preloaded module
  // — its default export, or the call-site `export` option (a literal present
  // in both bundles, so the sync claim is preserved). A wrapper that selects
  // an export at runtime inside the import thunk cannot work here: the thunk
  // hasn't run, and rendering the raw namespace's default would silently
  // orphan the server DOM (#3011). Fail loudly in dev instead — there is no
  // supported async fallback during hydration.
  if (cached) {
    const component = exportName ? cached[exportName] : cached.default;
    if (IS_DEV && typeof component !== "function")
      throw new Error(
        `lazy() (hydration id "${key}") preloaded a module whose "${exportName ?? "default"}" ` +
          "export is not a component. lazy() hydrates synchronously from the preloaded " +
          "module; select a named export with the { export } option, or re-export the " +
          "component as the module's default. Wrappers that pick an export at runtime " +
          "inside the import thunk are not supported."
      );
    return () => component as T;
  }
  if (!comp && moduleUrl) {
    // moduleUrl present means the bundler transform ran, so the server
    // must have registered this position. A miss is a broken preload — the
    // server never filed a client entry under this id, or filed it under a
    // different one. It is NOT a missing Loading boundary: root-level lazy()
    // preloads through the root module map (#3338 was misdiagnosed from the
    // previous wording of this message). The throw is unconditional; only the
    // diagnosis is dev-only — prose in a prod string is paid for by every
    // hydrating app (size gate, #2883).
    throw new Error(
      `lazy() module "${moduleUrl}" (hydration id "${key}") was not preloaded before hydration` +
        (IS_DEV
          ? ": the server serialized no client entry for it. Check the server log for " +
            '"Asset manifest returned no client assets for module" — the manifest passed to ' +
            "renderToStream/renderToString did not answer for this moduleUrl (a key that does not " +
            "match the client manifest, or a manifest built for different output). If the server " +
            "did register it, the server and client hydration id namespaces are misaligned."
          : ".")
    );
  }
  return comp as (() => T) | undefined;
}

export function enableHydration() {
  createRoot = hydratedCreateRoot as any;
  _createMemo = hydratedCreateMemo;
  createSignal = hydratedCreateSignal as any;
  _createErrorBoundary = hydratedCreateErrorBoundary;
  // Generic adapters only: nothing installed here references the store
  // engine (coreStore/coreOptimisticStore/coreProjection/coreOptimistic) —
  // the wrappers pass those in, so a hydrating app that never imports a
  // store primitive shakes the engine entirely.
  _hydrateSignalLike = hydrateSignalLike;
  _hydrateStoreLike = hydrateStoreLike;
  createRenderEffect = hydratedCreateRenderEffect as any;
  _createEffect = hydratedCreateEffect;
  _createLoadingBoundary = hydratedCreateLoadingBoundary;
  _lazyHydrationLookup = lazyHydrationLookup;
  sharedConfig.holdHydration = () => {
    _pendingBoundaries++;
    _hydratingValue = false;
    return () => {
      _pendingBoundaries--;
      checkHydrationComplete();
    };
  };
  sharedConfig.getNextContextId = hydrationGetNextContextId;
  if (IS_DEV) sharedConfig.devPeekNextContextId = hydrationDevPeekNextContextId;
  // Installed here rather than in the sharedConfig literal so CSR bundles
  // shake the hydration-phase bookkeeping these close over. Consumers treat
  // absence as "not hydrating": the refresh runtime optional-chains
  // isHydrationInProgress, and clientOnly falls back to a bare microtask —
  // the exact CSR behavior onHydrationEnd itself had.
  sharedConfig.isHydrationInProgress = isHydrationInProgress;
  sharedConfig.onHydrationEnd = onHydrationEnd;
  sharedConfig.isClaiming = isClaiming;
  // What an integration that owns server markup wholesale needs of this
  // module — the hold, the claim window, fragment ownership, the ledger's
  // published answer — installs from `enableServerComponentHydration()`,
  // not here: a page without server components never reaches any of it.

  // Take ownership of streamed-fragment reveals (see the fragment ledger).
  // The header script creates `_$HY` before any module runs, so the hook is
  // in place before the first `$df` the stream can emit under hydration —
  // and installing here (not module load) keeps CSR bundles free of it.
  // `_$HY.f` is the once-marker: one owner of the reveal policy per page.
  const hy = (globalThis as any)._$HY;
  if (hy && !hy.f) {
    hy.f = fragmentPolicy;
    // Every $dfr announces its swap through `_$HY.fe`; fanning it out here
    // gives ledger subscribers one channel for "content just landed".
    const prevFe = hy.fe;
    hy.fe = (id: string, parent?: ParentNode) => {
      prevFe && prevFe(id, parent);
      for (const sub of _revealSubs) sub(id, parent);
    };
    watchTruncation(hy);
  }

  _hydratingValue = sharedConfig.hydrating;
  _doneValue = sharedConfig.done;
  Object.defineProperties(sharedConfig, hydrationAccessors);
}

// Shared by every call: V8 also slows an object whose accessor is replaced by another.
const hydrationAccessors: PropertyDescriptorMap = {
  hydrating: {
    get() {
      return _hydratingValue;
    },
    set(v: boolean) {
      const was = _hydratingValue;
      _hydratingValue = v;
      if (!was && v) {
        _hydrationDone = false;
        _doneValue = false;
        // Deliberately NOT zeroing _pendingBoundaries: a second hydration
        // root can start while an earlier root still has pending boundaries
        // (#2917). The counter spans roots — hydration is globally done only
        // when every root's boundaries have resumed.
        setSnapshotCapture(true);
        _snapshotRootOwner = null;
      } else if (was && !v) {
        if (_snapshotRootOwner) {
          releaseSnapshotScope(_snapshotRootOwner);
          // the root pass is over: its live nodes take over now, whatever
          // boundaries are still pending (D8)
          releaseLiveScope(_snapshotRootOwner);
          _snapshotRootOwner = null;
        }
        checkHydrationComplete();
      }
    },
    configurable: true,
    enumerable: true
  },
  done: {
    get() {
      return _doneValue;
    },
    set(v: boolean) {
      _doneValue = v;
      if (v) drainHydrationCallbacks();
    },
    configurable: true,
    enumerable: true
  }
};

/**
 * Installs what an integration that owns server-rendered markup wholesale —
 * the frames client's document adoption (`@solidjs/web/frames`'
 * `installServerComponents`) — needs of this module, and nothing else
 * reaches: `sharedConfig.holdBoundary`, `sharedConfig.hydrateWindow`,
 * fragment ownership by rendering (the `_$HY.fa` term of the reveal
 * policy), and the ledger's published answer `_$HY.fr`. Installed from the
 * integration, not from `enableHydration()`, so a hydrating page without
 * server components carries none of it (hydration-split-measured.md,
 * candidate (g-sc)). Idempotent, and independent of `enableHydration()`'s
 * order: call it before or after `hydrate()` — the frames client calls it
 * where it installs its reveal hook, once at `installServerComponents()`
 * and again at the first document boundary, where hydration is necessarily
 * live. Cross-package wiring; not part of the user-facing API.
 *
 * @internal
 */
export function enableServerComponentHydration() {
  // A client hold on adopted markup is a resume's registration — the count,
  // the owner's `_hp` mark (a rerun under it is still the claim in
  // progress), the disposal release — with nothing to resume; `id` keys the
  // registration's bookkeeping, and the holder passes one no fragment uses.
  sharedConfig.holdBoundary = id => {
    const release = initBoundaryResume(getOwner()!, id)[2];
    return () => release() && checkHydrationComplete();
  };
  // An adopted occurrence's claim is a resume's window — the keys under its
  // producer prefix, the current owner the claim owner — without a resume's
  // registration (the frame's hold above is that).
  sharedConfig.hydrateWindow = hydrateWindow;
  // Ownership by rendering (see the ledger's policy): a post-done swap into
  // a placeholder the integration's `_$HY.fa` predicate owns proceeds.
  _ownedFragment = ownedFragment;
  // The ledger's answer, published for the integration: whether the
  // document may still deliver a fragment, and the reveal channel. Needs
  // the page's `_$HY` (the header script creates it before any module runs
  // on a server-rendered page; a client-only boot has none, and nothing to
  // publish for).
  const hy = (globalThis as any)._$HY;
  if (hy && !hy.fr) {
    hy.fr = {
      pending: anyFragmentPending,
      subscribe: subscribeFragments
    };
  }
}

// Wrapped primitives — delegate to override or core

/**
 * Creates a readonly derived reactive memoized signal.
 *
 * `compute(prev)` runs reactively — every reactive read inside it is
 * tracked, and the returned value becomes the memo's current value.
 * The memo is cached: it only recomputes when one of its tracked
 * sources changes.
 *
 * ```ts
 * const value = createMemo<T>(compute, options?: MemoOptions<T>);
 * ```
 *
 * @example
 * ```ts
 * const [first, setFirst] = createSignal("Ada");
 * const [last, setLast] = createSignal("Lovelace");
 *
 * const fullName = createMemo(() => `${first()} ${last()}`);
 *
 * fullName(); // "Ada Lovelace"
 * ```
 *
 * @example
 * ```ts
 * // Async memo — reads suspend inside <Loading>
 * const user = createMemo(async () => {
 *   const res = await fetch(`/users/${id()}`);
 *   return res.json();
 * });
 * ```
 *
 * **Hydration:** `MemoOptions` accepts an `ssrSource` field
 * (`"server"` | `"hybrid"` | `"client"`) that controls what initial
 * value the client uses and whether `compute` re-runs. See
 * {@link HydrationSsrFields}. `transparent: true` opts a memo out of
 * hydration (it consumes no id slot and computes live); a memo created
 * with no owner, or under a root without an `id`, has no id to consume
 * and takes that path on its own.
 *
 * @param compute receives the previous value, returns the new value
 * @param options `MemoOptions` — `id`, `name`, `equals`, `unobserved`,
 *   `lazy`, `transparent`, `ssrSource`
 *
 * @description https://docs.solidjs.com/reference/solid-js/reactivity/create-memo
 */
export const createMemo: {
  // Commit #0 (loadingValue) removes the uninitialized window: the accessor
  // never reads undefined — even for `ssrSource: "client"`, where the loading
  // value serves until the post-hydration compute lands — and `prev` is
  // always T (the loading value seeds the first compute). Bare
  // `ssrSource: "client"` is the structural form: the source suspends on the
  // server as a FINAL hole and the nearest <Loading> hands off to the client.
  <T>(
    compute: ComputeFunction<NoInfer<T>, T>,
    options: HydrationMemoOptions<T> & { loadingValue: T }
  ): SourceAccessor<T>;
  <T>(
    compute: ComputeFunction<undefined | NoInfer<T>, T>,
    options?: HydrationMemoOptions<T>
  ): SourceAccessor<T>;
} = ((...args: any[]) => {
  return (_createMemo || coreMemo)(...args);
}) as any;

/**
 * Creates a simple reactive state with a getter and setter.
 *
 * - **Plain form** — `createSignal(value, options?: SignalOptions<T>)`:
 *   stores a value; the setter writes a new value or applies an
 *   updater `(prev) => next`.
 * - **Function form (writable memo)** —
 *   `createSignal(fn, options?: SignalOptions<T> & MemoOptions<T>)`:
 *   the value is computed by `fn` like a memo, but the setter can
 *   locally override it (useful for optimistic edits over a derived
 *   default).
 *
 * ```ts
 * // Plain
 * const [count, setCount] = createSignal(0);
 *
 * count();              // 0
 * setCount(1);          // explicit value
 * setCount(c => c + 1); // updater
 *
 * // Writable memo: derives from `fn()` and can be written like a signal.
 * // A write lands at once and never re-runs `fn` on its own; when `userId`
 * // changes, in the same update or later, `fn` re-runs and receives the
 * // written value as `prev`. While a transaction holds a re-derived value, a
 * // write from outside it does not replace that derivation — it becomes its
 * // `prev`.
 * const [user, setUser] = createSignal(() => fetchUser(userId()));
 * setUser({ ...user(), name: "Alice" });
 * ```
 *
 * **Hydration:** in the function form, `SignalOptions & MemoOptions`
 * accepts an `ssrSource` field (`"server"` | `"hybrid"` | `"client"`)
 * that controls what initial value the client uses and whether `fn`
 * re-runs. See {@link HydrationSsrFields}. `transparent: true` and the
 * ownerless / id-less cases behave as for `createMemo`.
 *
 * @returns `[state: Accessor<T>, setState: Setter<T>]`
 *
 * @description https://docs.solidjs.com/reference/solid-js/reactivity/create-signal
 */
export let createSignal: {
  <T>(): Signal<T | undefined>;
  <T>(value: Exclude<T, Function>, options?: SignalOptions<T>): Signal<T>;
  // Commit #0 (loadingValue): never undefined, `prev` is always T — see
  // createMemo (bare "client" is the structural form there too).
  <T>(
    fn: ComputeFunction<NoInfer<T>, T>,
    options: HydrationSignalOptions<T> & { loadingValue: T }
  ): Signal<T>;
  <T>(
    fn: ComputeFunction<undefined | NoInfer<T>, T>,
    options?: HydrationSignalOptions<T>
  ): Signal<T>;
} = coreSignal as any;

/**
 * Internal primitive that backs the `<Errored>` flow control.
 * Catches errors thrown inside `fn` and renders `fallback(error,
 * reset)` instead. `error` is an accessor for the latest captured error;
 * `reset()` recomputes the failing sources so the boundary can attempt to recover.
 *
 * App code should use `<Errored fallback={...}>` directly. This primitive is
 * kept exported for renderer, test, and compatibility use, but it is not part
 * of the recommended application authoring surface.
 *
 * **Hydration:** if the server serialized an error for this boundary,
 * the client re-throws it on the first hydration pass so `fallback`
 * renders the same content the server emitted.
 *
 * @internal
 */
export const createErrorBoundary = ((...args: any[]) =>
  (_createErrorBoundary || coreErrorBoundary)(...args)) as <T, U>(
  fn: () => T,
  fallback: (error: Accessor<unknown>, reset: () => void) => U
) => Accessor<T | U>;

/**
 * Internal primitive that backs `<Reveal>` coordination of sibling loading
 * boundaries. App code should use `<Reveal>` directly.
 *
 * @internal
 */
export function createRevealOrder<T>(
  fn: () => T,
  options?: { order?: () => RevealOrder; collapsed?: () => boolean }
): T {
  return coreRevealOrder(fn, options);
}

/**
 * Creates an optimistic signal — a `Signal<T>` whose writes inside an
 * `action` transition are guesses: they show up immediately and always
 * revert when the transition settles, whether the action succeeded or
 * failed. A guess never becomes the value. What stays is the source of
 * truth: write or refresh it in the action, and the guess reverts onto it
 * in the same frame. With nothing held to guess over (outside an
 * action), a write does nothing.
 *
 * Use this for single-value optimistic state. For collection-shaped
 * state, prefer `createOptimisticStore`.
 *
 * - **Function form** — `createOptimistic(fn, options?: SignalOptions<T> & MemoOptions<T>)`:
 *   `fn` reads the source of truth. The usual form for data.
 * - **Plain form** — `createOptimistic(value, options?: SignalOptions<T>)`:
 *   over a fixed value, so every guess reverts to it. Suits transient
 *   state such as a "saving" flag set inside the action.
 *
 * @example
 * ```ts
 * const [name, setName] = createSignal("Ada"); // the source of truth
 * const [shownName, guessName] = createOptimistic(() => name());
 *
 * const rename = action(function* (next: string) {
 *   guessName(next);        // shows now
 *   yield api.rename(next);
 *   setName(next);          // the truth; the guess reverts onto it
 * });
 * ```
 *
 * **Hydration:** in the function form, accepts an `ssrSource` field
 * (`"server"` | `"hybrid"` | `"client"`). See {@link HydrationSsrFields}.
 *
 * @returns `[state: Accessor<T>, setState: Setter<T>]`
 *
 * @description https://docs.solidjs.com/reference/solid-js/reactivity/create-optimistic
 */
export const createOptimistic: {
  <T>(): Signal<T | undefined>;
  <T>(value: Exclude<T, Function>, options?: SignalOptions<T>): Signal<T>;
  // Commit #0 (loadingValue): never undefined, `prev` is always T — see
  // createMemo (bare "client" is the structural form there too).
  <T>(
    fn: ComputeFunction<NoInfer<T>, T>,
    options: HydrationSignalOptions<T> & { loadingValue: T }
  ): Signal<T>;
  <T>(
    fn: ComputeFunction<undefined | NoInfer<T>, T>,
    options?: HydrationSignalOptions<T>
  ): Signal<T>;
} = ((...args: any[]) => {
  // `hydrating` can only be true once enableHydration() installed the
  // adapter slot; passing coreOptimistic in here (instead of a dedicated
  // hydrated impl installed by enableHydration) is what lets the optimistic
  // engine shake out of hydrating bundles that never import this primitive.
  return typeof args[0] === "function" && sharedConfig.hydrating
    ? _hydrateSignalLike!(coreOptimistic, args[0], args[1])
    : (coreOptimistic as Function)(...args);
}) as any;

/**
 * Creates an async memo that may lag, but never leads: after its first
 * answer, a refetch holds nothing — readers keep the previous answer until
 * the new one lands, and `isPending` reports the refetch. See
 * `createDeferred` in `@solidjs/signals`. Hydrates like `createMemo`: the
 * server's answer is its first.
 */
export const createDeferred: {
  <T>(
    compute: ComputeFunction<NoInfer<T>, T>,
    options: HydrationMemoOptions<T> & { loadingValue: T }
  ): SourceAccessor<T>;
  <T>(
    compute: ComputeFunction<undefined | NoInfer<T>, T>,
    options?: HydrationMemoOptions<T>
  ): SourceAccessor<T>;
} = ((fn: any, options?: any) =>
  // As createOptimistic: the adapter slot keeps the deferred module out of
  // hydrating bundles that never import this primitive.
  sharedConfig.hydrating
    ? _hydrateSignalLike!(coreDeferred, fn, options)
    : coreDeferred(fn, options)) as any;

/**
 * Creates a derived (projected) store — `createMemo` for stores. The
 * derive function receives a mutable draft and either mutates it in
 * place (canonical) or returns a new value. Either way the result is
 * reconciled against the previous draft by `options.key` (default
 * `"id"`), so surviving items keep their proxy identity — only
 * added/removed items are created/disposed.
 *
 * Returns the projected store directly (no setter — reads only).
 *
 * Reach for this when you want the structural-sharing / per-property
 * tracking of a store on top of a derived computation. For simple
 * read-only derivations, `createMemo` is lighter.
 *
 * @example
 * ```ts
 * // Mutation form — update individual fields on the draft.
 * const summary = createProjection<{ total: number; active: number }>(
 *   draft => {
 *     draft.total = users().length;
 *     draft.active = users().filter(u => u.active).length;
 *   },
 *   { total: 0, active: 0 }
 * );
 *
 * // Return form — produce a derived collection. Reconciled by `id`
 * // so each surviving user keeps the same store identity.
 * const activeUsers = createProjection<User[]>(
 *   () => allUsers().filter(u => u.active),
 *   []
 * );
 * ```
 *
 * **Hydration:** `ProjectionOptions` accepts an `ssrSource` field
 * (`"server"` | `"hybrid"` | `"client"`) for the same client-vs-server
 * tradeoffs as the other primitives. See {@link HydrationSsrFields}.
 */
export const createProjection: {
  <T extends object = {}>(
    fn: (() => T | Promise<T> | AsyncIterable<T>) & NoArray<T>,
    seed?: null,
    options?: Omit<HydrationProjectionOptions, "seedLoadingValue">
  ): Refreshable<Store<T>>;
  <T extends object = {}>(
    fn: (draft: T) => void | T | Promise<void | T> | AsyncIterable<void | T>,
    seed: NoFn<T> | Store<NoFn<T>>,
    options?: HydrationProjectionOptions
  ): Refreshable<Store<T>>;
} = ((...args: any[]) => {
  // `hydrating` can only be true once enableHydration() installed the
  // adapter slot (see createOptimistic above for the retention story).
  return sharedConfig.hydrating
    ? _hydrateStoreLike!(coreProjection, args[0], args[1] ?? {}, args[2])
    : (coreProjection as Function)(...args);
}) as any;

type NoArray<T> = Extract<T, readonly unknown[]> extends never ? unknown : never;

/**
 * Creates a deeply-reactive store backed by a Proxy. Reads track each
 * property accessed; only the parts that change trigger updates.
 *
 * Store properties hold **plain values**, not accessors. The proxy
 * already tracks reads per-property — wrapping a value in
 * `() => state.foo` produces a getter that *won't* track when called,
 * which looks like a reactivity bug but is just a category error. If
 * you have a signal-shaped piece of state, make it a property of the
 * store (`{ foo: 1 }`) rather than nesting an accessor inside
 * (`{ foo: () => signal() }`).
 *
 * The setter takes a **draft-mutating** function — mutate the draft
 * in place (canonical). The callback may also return a new value:
 * arrays are replaced by index (length adjusted), objects are
 * shallow-diffed at the top level (keys present in the returned value
 * are written, missing keys deleted). Use the return form for shapes
 * where mutation is awkward — most commonly removing items via
 * `filter`. The setter does **not** do keyed reconciliation; for
 * that, use the derived/projection form (or `createProjection`).
 *
 * - **Plain form** — `createStore(initialValue, options?)`: wraps a value in a
 *   reactive proxy.
 * - **Derived form** — `createStore(fn, seed, options?)`: a
 *   *projection store* whose contents are computed by `fn(draft)`.
 *   `fn` may be sync, async, or an `AsyncIterable`; the projection's
 *   result reconciles against the existing store by `options.key`
 *   (default `"id"`) for stable identity.
 *
 * @example
 * ```ts
 * const [state, setState] = createStore({
 *   user: { name: "Ada", age: 36 },
 *   todos: [] as { id: string; text: string; done: boolean }[]
 * });
 *
 * // Canonical: mutate the draft in place.
 * setState(s => { s.user.age = 37; });
 * setState(s => { s.todos.push({ id: "1", text: "x", done: false }); });
 *
 * // Return form: reach for it when mutation is awkward.
 * setState(s => s.todos.filter(t => !t.done));               // remove items
 * setState(s => ({ ...s, user: { name: "Grace", age: 85 } })); // shallow replace
 * ```
 *
 * @example
 * ```ts
 * // Derived store — auto-fetches & reconciles by `id`.
 * const [users] = createStore(
 *   async () => fetch("/users").then(r => r.json()),
 *   [] as User[]
 * );
 * ```
 *
 * **Hydration:** the derived form accepts `ProjectionOptions`, including
 * an `ssrSource` field
 * (`"server"` | `"hybrid"` | `"client"`). See {@link HydrationSsrFields}.
 *
 * @returns `[store: Store<T>, setStore: StoreSetter<T>]`
 */
export const createStore: {
  <T extends object = {}>(
    initialValue: NoFn<T> | Store<NoFn<T>>,
    options?: StoreOptions
  ): [get: Store<T>, set: StoreSetter<T>];
  <T extends object = {}>(
    fn: (() => T | Promise<T> | AsyncIterable<T>) & NoArray<T>,
    seed?: null,
    options?: Omit<HydrationProjectionOptions, "seedLoadingValue">
  ): [get: Refreshable<Store<T>>, set: StoreSetter<T>];
  <T extends object = {}>(
    fn: (draft: T) => void | T | Promise<void | T> | AsyncIterable<void | T>,
    seed: NoFn<T> | Store<NoFn<T>>,
    options?: HydrationProjectionOptions
  ): [get: Refreshable<Store<T>>, set: StoreSetter<T>];
} = ((...args: any[]) => {
  // `hydrating` can only be true once enableHydration() installed the
  // adapter slot (see createOptimistic above for the retention story).
  return typeof args[0] === "function" && sharedConfig.hydrating
    ? _hydrateStoreLike!(coreStore, args[0], args[1] ?? {}, args[2])
    : (coreStore as Function)(...args);
}) as any;

/**
 * The store equivalent of `createOptimistic`. Writes inside an
 * `action` transition are guesses: they show up immediately and always
 * revert when the transition settles, whether the action succeeded or
 * failed — including writes made after a `yield`. A guess never becomes
 * the value. What stays is the source of truth: refresh or write it in
 * the action, and the guesses revert onto it in the same frame.
 *
 * Use this for optimistic UI on collection-shaped data. For
 * single-value optimistic state, prefer `createOptimistic`.
 *
 * - **Derived form** — `createOptimisticStore(fn, seed, options?)`:
 *   a projection store whose value is recomputed by `fn` from the
 *   source of truth (a fetch, a store), with guesses laid over it. The
 *   usual form for data.
 * - **Plain form** — `createOptimisticStore(initialValue, options?)`:
 *   over a fixed value, so every guess reverts to it.
 *
 * In the derived form, `options.key` defaults to `"id"`; specify it only when your data
 * uses a different identity field (e.g. `{ key: "uuid" }` or
 * `{ key: t => t.slug }`). Restating the default just adds noise.
 *
 * @example
 * ```ts
 * const [todos, setTodos] = createOptimisticStore(() => api.listTodos(), []);
 *
 * // Mutation: guess the new row, save it, then re-fetch the truth.
 * const addTodo = action(function* (text: string) {
 *   setTodos(t => { t.push({ id: crypto.randomUUID(), text, pending: true }); });
 *   yield api.createTodo(text);
 *   refresh(todos); // the guess reverts onto the re-fetched list
 * });
 *
 * // Return form: filter is the natural shape for removal.
 * const removeTodo = action(function* (id: string) {
 *   setTodos(t => t.filter(x => x.id !== id));
 *   yield api.removeTodo(id);
 *   refresh(todos);
 * });
 * ```
 *
 * **Hydration:** the derived form accepts `ProjectionOptions`, including
 * an `ssrSource` field
 * (`"server"` | `"hybrid"` | `"client"`). See {@link HydrationSsrFields}.
 *
 * @returns `[store: Store<T>, setStore: StoreSetter<T>]`
 */
export const createOptimisticStore: {
  <T extends object = {}>(
    initialValue: NoFn<T> | Store<NoFn<T>>,
    options?: StoreOptions
  ): [get: Store<T>, set: StoreSetter<T>];
  <T extends object = {}>(
    fn: (() => T | Promise<T> | AsyncIterable<T>) & NoArray<T>,
    seed?: null,
    options?: Omit<HydrationProjectionOptions, "seedLoadingValue">
  ): [get: Refreshable<Store<T>>, set: StoreSetter<T>];
  <T extends object = {}>(
    fn: (draft: T) => void | T | Promise<void | T> | AsyncIterable<void | T>,
    seed: NoFn<T> | Store<NoFn<T>>,
    options?: HydrationProjectionOptions
  ): [get: Refreshable<Store<T>>, set: StoreSetter<T>];
} = ((...args: any[]) => {
  // `hydrating` can only be true once enableHydration() installed the
  // adapter slot (see createOptimistic above for the retention story).
  return typeof args[0] === "function" && sharedConfig.hydrating
    ? _hydrateStoreLike!(coreOptimisticStore, args[0], args[1] ?? {}, args[2])
    : (coreOptimisticStore as Function)(...args);
}) as any;

/**
 * Creates a reactive root — an owner scope with its own `dispose()`. A root
 * created inside an existing owner is owned by it and is disposed when the
 * parent is disposed; call `dispose()` to tear it down earlier. To create a
 * root that outlives its creator, detach explicitly:
 * `runWithOwner(null, () => createRoot(...))`. Pass `id` to seed hydration
 * ids for the tree it owns.
 *
 * ```ts
 * const dispose = createRoot(dispose => {
 *   // ...
 *   return dispose;
 * });
 *
 * // Detached from the current owner (lives until `detached()` is called):
 * const detached = runWithOwner(null, () => createRoot(d => d));
 * ```
 *
 * **Hydration:** a root created during hydration marks itself as the
 * snapshot scope, so writes landing during the hydration pass are held
 * until the pass completes (the mark used to depend on which primitive
 * ran first under it).
 *
 * @description https://docs.solidjs.com/reference/solid-js/advanced/owner-introspection/create-root
 */
export let createRoot: typeof coreRoot = coreRoot;

/**
 * Creates a reactive computation that runs during the render phase as
 * DOM elements are created and updated but not necessarily connected.
 *
 * Same compute/effect split as `createEffect` (`compute(prev)` tracks,
 * `effect(next, prev?)` runs imperatively), but scheduled inside the
 * render queue rather than after it. Reach for this only when
 * authoring renderer plumbing — app code should use `createEffect`.
 *
 * ```ts
 * createRenderEffect<T>(compute, effectFn, options?: EffectOptions);
 * ```
 *
 * **Hydration:** `EffectOptions` accepts an `ssrSource` field
 * (`"server"` | `"hybrid"` | `"client"`). See {@link HydrationSsrFields}.
 * `transparent: true` makes the effect invisible to hydration entirely —
 * it consumes no hydration id slot and its compute runs live rather than
 * adopting the serialized server value — for client-only effects the
 * server never created. An effect created with no owner, or under a
 * root without an `id`, has no id slot to consume and takes that path on
 * its own.
 *
 * @example
 * ```ts
 * // Custom directive: bind an element's textContent to a reactive source
 * // synchronously during render. App code should use `createEffect` for
 * // post-render side effects.
 * function bindText(el: HTMLElement, source: () => string) {
 *   createRenderEffect(
 *     () => source(),
 *     value => { el.textContent = value; }
 *   );
 * }
 * ```
 *
 * @description https://docs.solidjs.com/reference/solid-js/advanced/specialized-reactivity/create-render-effect
 */
export let createRenderEffect: typeof coreRenderEffect = coreRenderEffect;

/**
 * Creates a reactive effect with **separate compute and effect phases**.
 *
 * - `compute(prev)` runs reactively — *put all reactive reads here*.
 *   The returned value is passed to `effect` and is also the new
 *   "previous" value for the next run.
 * - `effect(next, prev?)` runs imperatively (untracked) after the
 *   queue flushes. *Put DOM writes / fetch / logging / subscriptions
 *   here.* It may return a cleanup function which runs before the
 *   next effect or on disposal.
 *
 * Reactive reads inside `effect` will *not* re-trigger this effect —
 * that's intentional. If you need a single-phase tracked effect, use
 * `createTrackedEffect` (with the tradeoffs noted there).
 *
 * Pass an `EffectBundle` (`{ effect, error }`) instead of a plain
 * function to intercept errors thrown from the compute or effect
 * phases.
 *
 * ```ts
 * createEffect<T>(compute, effectFn | { effect, error }, options?: EffectOptions);
 * ```
 *
 * @example
 * ```ts
 * const [count, setCount] = createSignal(0);
 *
 * createEffect(
 *   () => count(),                  // compute: tracks `count`
 *   value => console.log(value)     // effect: side effect
 * );
 *
 * setCount(1); // logs 1 after the next flush
 * ```
 *
 * @example
 * ```ts
 * createEffect(
 *   () => userId(),
 *   id => {
 *     const ctrl = new AbortController();
 *     fetch(`/users/${id}`, { signal: ctrl.signal });
 *     return () => ctrl.abort(); // cleanup before next run / disposal
 *   }
 * );
 * ```
 *
 * **Hydration:** `EffectOptions` accepts an `ssrSource` field
 * (`"server"` | `"hybrid"` | `"client"`). See {@link HydrationSsrFields}.
 * `transparent: true` makes the effect invisible to hydration entirely —
 * it consumes no hydration id slot and its compute runs live rather than
 * adopting the serialized server value — for client-only effects the
 * server never created. An effect created with no owner, or under a
 * root without an `id`, has no id slot to consume and takes that path on
 * its own.
 *
 * @description https://docs.solidjs.com/reference/solid-js/reactivity/create-effect
 */
export const createEffect: typeof coreEffect = ((...args: any[]) =>
  (_createEffect || coreEffect)(...args)) as typeof coreEffect;

// === Loading component ===
function createBoundaryTrigger(): () => void {
  setSnapshotCapture(false);
  const [s, set] = coreSignal(undefined, { equals: false });
  s();
  setSnapshotCapture(true);
  return set;
}

/**
 * The claim window: `fn` runs claiming server-rendered DOM under `o`.
 *
 * - The keys under `id` are gathered into the registry (none without an
 *   `id`); `scope` is the registry/gather pair the claimant registered
 *   under — another `hydrate()` root may have replaced the live globals
 *   since (#2917) — swapped in for the synchronous window; without one the
 *   live globals apply.
 * - Hydrating is on, `o` is the claim owner — the window claims `o`'s
 *   subtree only; a re-render it forces elsewhere (a write from the claimed
 *   content's user effects reaching a signal above it) is a client render
 *   (#3504). A claimant whose range may be detached declares it in
 *   `sharedConfig.claimRoots` around the window (the frames client does).
 * - `o` is the window's snapshot and live scope (D8) when no scope is open
 *   — a late claim, after the root pass. Writes during the window are held
 *   from `o`'s subtree and replay at release, once the claim is over; the
 *   live nodes it hydrated take over then. Inside an open scope (the root
 *   pass; an enclosing window) the claim joins it and releases with it —
 *   releasing `o` on its own would let a write later in the pass cascade
 *   live into a claim pass whose DOM writes are skipped. Capture is on
 *   through hydration; a window opened after hydration-done (an adopted
 *   frame's claim at a fragment's reveal) turns it on for its span and
 *   clears what it captured.
 *
 * Everything is restored on the way out, nested windows included. The body
 * of a streamed boundary's resume (below), factored so the frames client's
 * adopted occurrences re-enter hydration the same way — it IS
 * `sharedConfig.hydrateWindow`, `o` defaulting to the current owner there —
 * instead of through a registry and a hydrating flag of their own. The
 * caller sees to it that a root has gathered (`sharedConfig.registry`): a
 * window with no registry to claim against would miss every key.
 */
function hydrateWindow<T>(
  id: string | undefined,
  fn: () => T,
  scope?: { registry?: Map<string, object>; gather?: (key: string) => void },
  o: Owner | null = getOwner()
): T {
  const prevRegistry = sharedConfig.registry;
  const prevGather = sharedConfig.gather;
  const prevHydrating = _hydratingValue;
  const prevClaim = _claimOwner;
  const own = !_snapshotRootOwner && o;
  const capture = own && _hydrationDone;
  if (scope) {
    sharedConfig.registry = scope.registry;
    sharedConfig.gather = scope.gather;
  }
  try {
    if (id) sharedConfig.gather?.(id);
    _hydratingValue = true;
    _claimOwner = o;
    _claimRound = clock;
    if (own) {
      if (capture) setSnapshotCapture(true);
      markSnapshotScope(own);
      openLiveScope(own);
      _snapshotRootOwner = own;
    }
    return fn();
  } finally {
    _hydratingValue = prevHydrating;
    _claimOwner = prevClaim;
    if (scope) {
      sharedConfig.registry = prevRegistry;
      sharedConfig.gather = prevGather;
    }
    if (own) {
      _snapshotRootOwner = null;
      releaseSnapshotScope(own);
      // this claim's hydration is over: its live nodes take over now,
      // without waiting for the rest of the page (D8)
      releaseLiveScope(own);
      if (capture) clearSnapshots();
    }
  }
}

function resumeBoundaryHydration(
  o: Owner,
  id: string,
  set: () => void,
  release: () => boolean,
  shouldHydrate: boolean | 0 = true
) {
  flush();
  // Read before release(): releasing removes the boundaryScopes entry.
  const scope = sharedConfig.boundaryScopes?.get(id);
  // Disposal already released this boundary's pending count (#2917).
  if (!release()) return;
  if (isDisposed(o)) {
    checkHydrationComplete();
    return;
  }
  // Hydration mode is off once a boundary has resumed — whatever the flag
  // read before (a resume never runs inside a root's synchronous pass; the
  // client-gated nodes the resume created compute in the flush below). A
  // claiming resume turns it on for its window alone.
  _hydratingValue = false;
  shouldHydrate
    ? // A late resume claims against the root this boundary registered under
      // (the captured `scope`), its subtree the snapshot and live scope for
      // the window; the trigger re-runs the boundary's compute inside it.
      hydrateWindow(
        id,
        () => {
          set();
          flush();
        },
        scope,
        o
      )
    : // The client renders the boundary fresh (recover): no claim, a served
      // pass. After a rejection (0: the server's, or the stream cut short)
      // the render adopts what the server sent by id, as a hydrated
      // `<Errored>`'s content run does: the failing read's error included,
      // thrown to the nearest client boundary — the outcome the server drew
      // for it, if any (#4287), or an uncaught error — instead of asking
      // again. What the server never sent (a truncated ref is dropped from
      // the registry) computes.
      servedPass(set, shouldHydrate === 0 && o)();
  flush();
  checkHydrationComplete();
}

/**
 * The client renders a boundary the server could not finish — its fragment
 * rejected, or the stream was cut before it arrived — as fresh DOM, and the
 * observe build records it: how long the fallback stood while the server
 * still tried, and what the fresh render cost. Joins the server's
 * `"boundary"` record by `id`. Nothing but `resume(false)` when no one
 * listens (`registeredAt` is -1 then; the clock was never read).
 */
function recover(
  id: string,
  registeredAt: number,
  resume: (shouldHydrate?: boolean | 0) => void
): void {
  if (registeredAt < 0 || !OBSERVE!.records.observed("recovery")) {
    resume(false);
    return;
  }
  const start = performance.now();
  resume(false);
  OBSERVE!.records.emit(
    "recovery",
    { id, at: registeredAt, waitedMs: start - registeredAt, renderMs: performance.now() - start },
    {}
  );
}

function initBoundaryResume(
  o: Owner,
  id: string
): [trigger: () => void, resume: (shouldHydrate?: boolean | 0) => void, release: () => boolean] {
  _pendingBoundaries++;
  (o as any)._hp = 1;
  // Capture the current root's registry/gather pair for this boundary's
  // late resume (#2917). Runs while the registering root's globals are live:
  // during its hydrate() pass, or — for nested streamed boundaries — inside
  // an ancestor's resume window where that root's pair is swapped in.
  sharedConfig.captureBoundaryScope?.(id);
  // Each registration releases its pending count exactly once — via resume,
  // the $$f asset path, or disposal. The counter now spans hydration roots
  // (#2917), so a boundary that can never resume must not hold global
  // hydration open forever.
  let released = false;
  const release = () => {
    if (released) return false;
    released = true;
    _pendingBoundaries--;
    (o as any)._hp = 0;
    sharedConfig.boundaryScopes?.delete(id);
    // Retire the fragment claim (see claimFragment): after this boundary
    // resumes or is disposed, a late swap must be held rather than landing
    // in a range nobody will claim.
    const claim = _fragments.get(id);
    if (claim) claim.claimed = false;
    return true;
  };
  onCleanup(() => {
    if (!isDisposed(o as Owner)) return;
    sharedConfig.cleanupFragment?.(id);
    if (release()) checkHydrationComplete();
  });
  const set = createBoundaryTrigger();
  return [
    set,
    shouldHydrate => resumeBoundaryHydration(o, id, set, release, shouldHydrate),
    release
  ];
}

// === The document fragment ledger (one reveal owner) ===
//
// The streaming layer's inline script owns only the parse-time swap
// MECHANICS ($dfr: replace the `pl-*` range with the template payload, then
// record the reveal as `_$HY.v[id] = 1`); this module owns the reveal
// POLICY, and it answers every "what may the document still deliver?"
// question from records rather than DOM scans. The ledger's states:
//
// - DECLARED: the serializer writes `<id>_fr` into `_$HY.r` the moment a
//   boundary registers a pending fragment, so a declaration always reaches
//   the client before the content it promises.
// - SETTLED: seroval marks the `_fr` ref (`.s`) when the resolving chunk
//   executes — the same task batch that carries the fragment's content.
// - REVEALED: `_$HY.v[id]`, marked by $dfr itself — valid across the
//   pre-boot window (swaps that ran before this module loaded are on
//   record too).
// - CLAIMED / HELD: this module's post-boot policy state below.
//
// enableHydration() installs `_$HY.f` — from that moment every `$df(id)`
// the stream emits routes here (the same one-owner handoff the head-patch
// runtime uses via `_$HY.h`). enableServerComponentHydration() publishes the
// ledger as `_$HY.fr` ({ pending, subscribe }) so integrations (the frames
// client's document adoption) share this one answer instead of scanning for
// `pl-*` templates or patching `_$HY.fe` themselves — published from the
// integration's install, since nothing else reads it.
//
// Policy: while global hydration is still in progress, swaps proceed —
// boundaries are coming to claim them. Once hydration completes, a swap only
// proceeds when a claimant is on record for the id: a boundary inside a
// deferred claim scope (a frames slot fill, a lazy route module) can still
// be waiting on the fragment after global hydration reads as done, and its
// markup IS the boundary's content — swapping it with no claimant would
// leave inert nodes in a range the client may re-render (#2964). Unclaimed
// late swaps are HELD (placeholder, fallback, and template all stay in
// place) and replayed when their claimant registers.
//
// The one other post-done claimant is OWNERSHIP BY RENDERING (frames A5′,
// ruled 2026-10-06): a `<Loading>` the server rendered inside a server
// component's element has no client boundary at all — its producer ran on
// the server — and its fragment is the component's content whether or not
// a client has adopted the element yet. An integration that owns ranges of
// server markup wholesale installs `_$HY.fa(placeholder)`, a predicate over
// the fragment's `pl-*` template; a post-done swap it owns proceeds. Nothing
// is ever held inside an owned range, so there is no claim to retire and no
// replay: disposal is geometry — a disposed range leaves the document, its
// placeholder with it, and a swap aimed at it is held like any other.
const _fragments = new Map<string, { claimed?: boolean; held?: boolean }>();
const _truncated = new Set<string>();
const _revealSubs = new Set<(id: string, parent?: ParentNode) => void>();
const _truncationRejectors = new Map<string, (err: Error) => void>();

function fragmentState(id: string) {
  let f = _fragments.get(id);
  if (!f) _fragments.set(id, (f = {}));
  return f;
}

// The ownership-by-rendering term of the policy — `ownedFragment` below —
// reached through a slot `enableServerComponentHydration()` fills: only an
// integration that owns server markup wholesale installs `_$HY.fa`, so a
// page without one never asks, and does not carry the predicate.
let _ownedFragment: ((id: string) => boolean) | undefined;

function fragmentPolicy(id: string) {
  const f = fragmentState(id);
  if (!_hydrationDone || f.claimed || (_ownedFragment !== undefined && _ownedFragment(id)))
    return (globalThis as any).$dfr(id);
  f.held = true;
  return 0;
}

// Ownership by rendering (see the ledger's policy above): the fragment's
// placeholder is in the document and the integration's predicate owns it.
// A placeholder GONE from the document (its range morphed away, or the
// owning range disposed) is nobody's: the swap holds.
function ownedFragment(id: string) {
  const hy = (globalThis as any)._$HY;
  const pl = document.getElementById("pl-" + id);
  return !!(pl && hy.fa && hy.fa(pl));
}

// A held swap replays the moment its boundary shows up — BEFORE any of the
// boundary's paths walk the DOM. This covers the settled path too: a held
// swap arrives in the same chunk that resolves the `<id>_fr` ref, so a
// boundary rendering later sees a settled ref and hydrates straight through
// assuming the content is in the DOM. It is, once this runs.
function replayHeldFragment(id: string) {
  const f = _fragments.get(id);
  if (f && f.held) {
    f.held = false;
    (globalThis as any).$dfr(id);
  }
}

// A boundary registering against a still-pending `<id>_fr` goes on record as
// the fragment's claimant, so a late swap lands for its resume to claim. The
// claim is cleared by initBoundaryResume's release() when the boundary
// resumes or is disposed.
function claimFragment(id: string) {
  fragmentState(id).claimed = true;
  replayHeldFragment(id);
}

/**
 * May the document still deliver fragment `id`'s content? An unsettled
 * declaration is in flight; a settled one stays pending until its swap runs
 * — `_$HY.v` records completed swaps, and the content template still being
 * in the document covers every deferred-swap state at once (style-gated,
 * retry-queued, reveal-grouped, policy-held) without tracking each. A
 * settled declaration with neither was inlined into the shell — it never
 * streamed, nothing is coming. (getElementById is an id-table lookup, not
 * the tree scan this ledger replaces.)
 *
 * A REVEALED fragment is read from its swap (`_$HY.v`), not from its `_fr`
 * stamp: the producer emits the swap script and then the `_fr` settle in
 * the same task batch, so a reader inside the reveal notification
 * (`_$HY.fe` → a ledger subscriber asking "is anything still pending?") sees
 * the revealing fragment's declaration unstamped. Read by the stamp alone,
 * the last reveal of a page never flipped `pending()` false, and a waiter
 * released on exhaustion waited forever.
 *
 * Content whose `pl-*` placeholder range is GONE can never swap either
 * (#2978, secondary defect): a frame refetch that morphs over the region
 * removes the placeholder, and the swap has nowhere to land — the stale
 * content template alone must not keep the ledger reading "in flight" for
 * the rest of the page's life. The placeholder always parses before its
 * content, so with the template present its absence can only mean removal.
 */
function fragmentPending(hy: any, id: string): boolean {
  if (_truncated.has(id) || (hy.v && hy.v[id])) return false;
  const ref = hy.r[id + "_fr"];
  if (!ref || typeof ref !== "object") return false;
  return !ref.s || fragmentParked(id);
}

/**
 * A settled declaration whose swap can no longer land: the `pl-*` placeholder
 * is still in the document (so $df never ran and the content wasn't inlined)
 * but no content template exists and none is coming (`.s` is set — the
 * resolving chunk already executed). This is the SUPERSEDED fragment shape:
 * an outer boundary settled first and shipped the converged branch, retiring
 * this fragment's markup before it streamed. Its DOM truth is the fallback.
 */
function fragmentSuperseded(id: string): boolean {
  const hy = (globalThis as any)._$HY;
  if (hy && hy.v && hy.v[id]) return false;
  if (document.getElementById(id)) return false;
  return !!document.getElementById("pl-" + id);
}

/**
 * A settled declaration whose swap has not run yet: its content template and
 * `pl-*` placeholder are both still in the document. `$dfs` holds a swap like
 * this until its stylesheets load, well after the `_fr` ref settles.
 */
function fragmentParked(id: string): boolean {
  const hy = (globalThis as any)._$HY;
  if (hy && hy.v && hy.v[id]) return false;
  return !!document.getElementById(id) && !!document.getElementById("pl-" + id);
}

function whenRevealed(id: string, cb: () => void) {
  if (!fragmentParked(id)) return cb();
  const unsubscribe = subscribeFragments(revealed => {
    if (revealed !== id) return;
    unsubscribe();
    queueMicrotask(cb);
  });
}

function anyFragmentPending(): boolean {
  const hy = (globalThis as any)._$HY;
  if (!hy || !hy.r) return false;
  for (const key in hy.r) {
    if (key.length > 3 && key.endsWith("_fr") && fragmentPending(hy, key.slice(0, -3))) {
      return true;
    }
  }
  return false;
}

function subscribeFragments(cb: (id: string, parent?: ParentNode) => void): () => void {
  _revealSubs.add(cb);
  return () => _revealSubs.delete(cb);
}

// Truncation (#2958): a stream that ends without settling its declarations
// would otherwise leave boundaries waiting forever. The parser finishing
// (DOMContentLoaded) is the document transport's close — any `_fr` still
// unsettled then can never settle, because the script that would resolve it
// executes during parse. Each one becomes a rejected fragment: an
// error-class write, distinguishable from a server-sent rejection by its
// error, surfaced through the boundary's normal rejection path. A runtime
// that boots while the document is still streaming sweeps at
// DOMContentLoaded. One that boots after the parser finished (an entry that
// waits on a route module, a deferred entry) sweeps at boot, but only under
// the in-render bootstrap (`_$HY.s`, #3971): every declaration and settle in
// that document is a parser-inserted script, so the transport has already
// closed. Both passes then run before hydrate()'s claim walk: the records
// that can no longer settle leave the registry, boundaries register against
// rejected declarations, and only the rejection of consumed refs waits its
// macrotask. Without the ledger (a host-placed bootstrap, a
// hand-built `_$HY`) nothing says the parser carried the records, and a late
// runtime stays out.
function watchTruncation(hy: any) {
  const sweep = () => {
    if (!hy.r) return;
    // First, before any boundary below resumes: a cut fragment's fresh
    // render adopts by id, so the records that can no longer settle must
    // already be gone from the registry when it reads them.
    const consumed = dropTruncatedRefs(hy);
    for (const key in hy.r) {
      if (key.length <= 3 || !key.endsWith("_fr")) continue;
      const ref = hy.r[key];
      if (ref && typeof ref === "object" && !ref.s) markTruncated(hy, key.slice(0, -3));
    }
    // A macrotask later, on purpose: the fragment rejections above release
    // their boundaries through microtask chains (abort race -> resume ->
    // fresh render), and that teardown disposes the computations that
    // adopted pending owner-id refs while hydrating. Rejecting refs
    // synchronously would race the disposal and land an unhandled error in
    // a still-live computation, halting the reactive system. After the
    // boundaries have released, whoever still holds a consumed ref (keyed
    // consumers like the router's query channel) is exactly who needs the
    // rejection.
    setTimeout(() => rejectTruncatedRefs(consumed));
  };
  if (typeof document === "undefined") return;
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", sweep, { once: true });
  else if (hy.s) sweep();
}

// The fragment pass above releases BOUNDARIES, but the registry also carries
// plain serialized promises — owner-id computation values and library-keyed
// data refs (e.g. @solidjs/router's query channel). A truncated stream
// leaves those forever-pending too. The settle scripts execute during parse,
// so at DOMContentLoaded every still-pending seroval resolver ({p, s, f},
// kept in the cross-reference scope `self.$R` — indexed values on the
// global for the wire the hydration serializer emits, or inside per-scope
// arrays for scoped renders) is dead. What each one needs depends on who is
// left holding its promise:
//
// - A ref STILL in the registry either was adopted by a live reactive
//   computation (owner-id channel — never deleted) or awaits a late reader,
//   a cut fragment's fresh render among them. Rejecting those promises raw
//   lands an unhandled error inside live computations (no boundary routes
//   it — the fragment pass already released the boundaries) and halts the
//   reactive system. Deleting the entry instead makes every future presence
//   check (`sharedConfig.has`) fall through to a fresh compute/fetch —
//   recovery, not failure — while already-adopted computations keep their
//   pre-existing stall until their sources re-run. A delete notifies no
//   one, so it runs at the cut itself (dropTruncatedRefs), before the
//   fragment pass resumes any boundary: a fresh render that read the entry
//   first would adopt the dead promise and never ask.
// - A ref GONE from the registry was consumed one-shot by a keyed consumer
//   (the router deletes `_$HY.r[key]` on load) — that consumer holds the
//   bare promise and hangs permanently unless it actually rejects, and its
//   `.then` chain is built for rejections. Reject through the resolver, a
//   macrotask later (rejectTruncatedRefs). Walking the resolvers rather
//   than the registry keys is what reaches these at all.
//
// Settled promises carry the status stamp (`.s`) the settle helpers write,
// so they are skipped. The `_fr` declarations are the fragment pass's.
function dropTruncatedRefs(hy: any): any[] {
  const consumed: any[] = [];
  const R = (globalThis as any).$R;
  if (!R || typeof R !== "object") return consumed;
  let registryKeys: Map<any, string> | undefined;
  const sweep = (entry: any) => {
    if (
      !entry ||
      typeof entry !== "object" ||
      typeof entry.f !== "function" ||
      !entry.p ||
      typeof entry.p.then !== "function" ||
      entry.p.s
    )
      return;
    if (!registryKeys) {
      registryKeys = new Map();
      for (const key in hy.r) registryKeys.set(hy.r[key], key);
    }
    const key = registryKeys.get(entry.p);
    if (key === undefined) consumed.push(entry);
    else if (!key.endsWith("_fr")) delete hy.r[key];
  };
  for (const key in R) {
    const value = R[key];
    if (Array.isArray(value)) for (const entry of value) sweep(entry);
    else sweep(value);
  }
  return consumed;
}

function rejectTruncatedRefs(consumed: any[]) {
  for (const entry of consumed) {
    if (entry.p.s) continue;
    const err = new Error("Hydration value was truncated: the stream ended before it settled.");
    // Mirror seroval's failure helper: reject through the resolver and stamp
    // the promise's status for status-based readers.
    entry.f(err);
    entry.p.s = 2;
    entry.p.v = err;
    // Guard the harness itself against an unhandled-rejection report; the
    // consumer observes the rejection through its own chain.
    entry.p.then(undefined, noop);
  }
}

function markTruncated(hy: any, id: string) {
  if (_truncated.has(id)) return;
  _truncated.add(id);
  const err = new Error(
    `Hydration fragment "${id}" was truncated: the stream ended before its content arrived.`
  );
  const ref = hy.r[id + "_fr"];
  if (ref && typeof ref === "object") {
    ref.s = 2;
    ref.v = err;
  }
  const reject = _truncationRejectors.get(id);
  if (reject) {
    _truncationRejectors.delete(id);
    reject(err);
  }
  // No parent argument distinguishes this from a reveal: subscribers
  // re-evaluate pending state rather than adopting new content.
  for (const sub of _revealSubs) sub(id);
}

// A boundary already waiting on `<id>_fr` when truncation is detected needs
// its wait to reject — the ref's promise itself can never settle. The abort
// promise loses the race to every normally-delivered fragment.
function fragmentAbort(id: string): Promise<never> {
  return new Promise<never>((_, reject) => _truncationRejectors.set(id, reject));
}

function waitAndResume(
  p: any,
  resume: (shouldHydrate?: boolean | 0) => void,
  assetPromise?: Promise<void>,
  hydrateRejected: boolean | 0 = true,
  abort?: Promise<never>
) {
  // Settle data and assets independently: an asset error must not be written
  // into the data ref's rejected state, and a data rejection must still keep
  // its own hydrate semantics. (`p` may be an exotic thenable — coerce first.)
  // An abort promise (fragment truncation) races the data: its rejection
  // flows through the same rejected-state write as a server-sent rejection.
  const data: Promise<boolean | 0> = (
    abort ? Promise.race([Promise.resolve(p), abort]) : Promise.resolve(p)
  ).then(
    () => {
      if (p && typeof p === "object") p.s = 1;
      return true;
    },
    (err: any) => {
      if (p && typeof p === "object") {
        p.s = 2;
        p.v = err;
      }
      return hydrateRejected;
    }
  );
  if (!assetPromise) {
    data.then(shouldHydrate => resume(shouldHydrate));
    return;
  }
  const assets = assetPromise.then(
    () => true,
    (err: any) => {
      reportAssetFailure(err);
      return false;
    }
  );
  Promise.all([data, assets]).then(([dataHydrate, assetsOk]) =>
    // Without its preloaded module the boundary can't claim server DOM —
    // render fresh so lazy's own import() retries through normal channels.
    resume(assetsOk ? dataHydrate : false)
  );
}

// A rejected module preload means the boundary's code can't hydrate the
// server DOM (lazy() has no module). Surface the error and resume with
// shouldHydrate=false: the boundary renders fresh client DOM and lazy's own
// import() retries through normal channels — never hang hydration silently.
function reportAssetFailure(err: any) {
  console.error("Hydration module preload failed; rendering boundary content on the client:", err);
}

function scheduleResumeAfterAssets(
  id: string,
  resume: (shouldHydrate?: boolean | 0) => void,
  assetPromise?: Promise<void>
): boolean {
  sharedConfig.gather?.(id);
  const doResume = () => queueMicrotask(resume);
  if (assetPromise) {
    assetPromise.then(doResume, err => {
      reportAssetFailure(err);
      queueMicrotask(() => resume(false));
    });
    return true;
  }
  doResume();
  return false;
}

/**
 * Internal primitive that backs the `<Loading>` component. Returns a
 * computation that yields `fallback()` while async reads inside `fn` are
 * pending, and `fn()` once they have settled. App code should use `<Loading>`
 * directly. This primitive is kept exported for renderer, test, and
 * compatibility use, but it is not part of the recommended application
 * authoring surface.
 *
 * @internal
 */
export const createLoadingBoundary = (<T, U>(
  fn: () => T,
  fallback: () => U,
  options?: { on?: () => any }
): Accessor<T | U> => (_createLoadingBoundary || coreLoadingBoundary)(fn, fallback, options)) as <
  T,
  U
>(
  fn: () => T,
  fallback: () => U,
  options?: { on?: () => any }
) => Accessor<T | U>;

/** Loads the modules in the boundary's map (`<id>_assets`; none when the
 * server wrote no map) that its content needs before it can claim server
 * DOM. */
const boundaryAssets = (id: string): Promise<void> | undefined =>
  sharedConfig.loadModuleAssets?.(sharedConfig.load!(id + "_assets"));

function hydratedCreateLoadingBoundary<T, U>(
  fn: () => T,
  fallback: () => U,
  options?: { on?: () => any }
): Accessor<T | U> {
  if (!sharedConfig.hydrating || noHydrationId()) return coreLoadingBoundary(fn, fallback, options);

  let settledSerializationResumeQueued = false;

  return coreMemo(() => {
    const o = getOwner()!;
    const id = o.id!;

    const assetPromise = sharedConfig.hydrating ? boundaryAssets(id) : undefined;

    // Check boundary serialization key (sync SSR path: ctx.serialize(id, ...))
    if (sharedConfig.hydrating && sharedConfig.has!(id)) {
      const ref = sharedConfig.load!(id);
      let p: Promise<any> | any;
      if (ref) {
        if (typeof ref !== "object" || ref.s == null) p = ref;
        else if (ref.s === 1 || ref.s === 2) sharedConfig.gather?.(id);
        else p = ref;
      }
      if (
        ref &&
        typeof ref === "object" &&
        ref.s === 1 &&
        p == null &&
        !settledSerializationResumeQueued
      ) {
        if (assetPromise) {
          settledSerializationResumeQueued = true;
          const [, resume] = initBoundaryResume(o, id);
          scheduleResumeAfterAssets(id, resume, assetPromise);
          return undefined;
        }
        // Already settled: the server rendered content and it is in the DOM.
        // Hydrate straight through — the fallback only hydrates when it is
        // actually showing. Rendering it here would create phantom client DOM
        // and poison insert's node bookkeeping (#2801 bug 1).
        return coreLoadingBoundary(fn, fallback, options);
      }
      if (p) {
        const [, resume, release] = initBoundaryResume(o, id);
        if (p !== "$$f") {
          waitAndResume(p, resume, assetPromise);
        } else {
          // One boundary from the start (#4286): its content waits on `open`
          // and its fallback hydrates the served one (built at the boundary's
          // id, as the server built it), so content that suspends after the
          // resume keeps it instead of a rebuilt one.
          const [open, setOpen] = coreSignal<any>();
          const afterAssets = () => {
            if (!release()) return;
            setOpen(1);
            checkHydrationComplete();
          };
          // Server showed the fallback, so content is always fresh client
          // DOM; on preload failure proceed anyway (waitAndResume reports
          // it) and let lazy's own import() retry/fail through normal
          // channels.
          waitAndResume(1, afterAssets, assetPromise);
          return coreLoadingBoundary(
            () => {
              if (!open()) throw new NotReadyError(getOwner());
              return fn();
            },
            () => coreRoot(fallback, { id }),
            options
          );
        }
        return fallback();
      }
    }

    // Check fragment registration key (streaming SSR path: registerFragment sets id + "_fr")
    if (
      sharedConfig.hydrating &&
      sharedConfig.has!(id + "_fr") &&
      !settledSerializationResumeQueued
    ) {
      const fr = sharedConfig.load!(id + "_fr");
      // A swap held for this boundary (arrived post-done, pre-claim) must
      // land before any branch below reads the DOM — the settled branches
      // all assume $df already ran.
      replayHeldFragment(id);
      // A parked fragment has settled but not swapped: it waits like a pending one.
      const s = fr && typeof fr === "object" ? (fr.s === 1 && fragmentParked(id) ? 0 : fr.s) : 0;

      // Where nothing claims — a hydrated `<Errored>`'s content (its run,
      // `~clock`, a window over no owner; or created later under its marked
      // owner, #4348), whose markup is the server's fallback for the failure
      // (#4287), or a render a resume window forces outside its boundary —
      // the fragment is never claimed: the content runs now with its data
      // adopted, so the Errored holds the client's own error and tracks its
      // inputs (#4273).
      const unclaimed = !isClaiming();
      // Nothing else consumes a rejected `_fr` promise then — swallow it so
      // a rejected fragment (error finalize or a client-hole handoff) doesn't
      // surface as an unhandled rejection.
      if (s === 2 || unclaimed) (fr as Promise<never>).catch?.(noop);

      if (unclaimed || (s === 1 && !assetPromise && !fragmentSuperseded(id))) {
        // Fragment already settled and swapped in ($df ran before hydration):
        // the content is in the DOM, so hydrate straight through. The fallback
        // only hydrates when it is actually showing — rendering it here would
        // create phantom client DOM and poison insert's node bookkeeping
        // (#2801 bug 1).
        sharedConfig.gather?.(id);
        return coreLoadingBoundary(fn, fallback, options);
      }

      settledSerializationResumeQueued = true;
      const [, resume] = initBoundaryResume(o, id);
      // Observe: the clock for a recovery record, read only when someone
      // will hear it (a listener on "recovery"). Prod: a dead constant.
      const registeredAt =
        IS_OBSERVE && OBSERVE!.records.observed("recovery") ? performance.now() : -1;

      if (s === 1 && fragmentSuperseded(id)) {
        // SUPERSEDED (#2801's inverse): the declaration settled but its markup
        // was retired before it shipped — an outer boundary settled first and
        // its fragment carries the final branch instead, so this placeholder
        // will never swap. The DOM shows this boundary's fallback: hydrate
        // that (it IS showing), then resume WITHOUT claiming — the children
        // must render as fresh client DOM off the settled records, because
        // there is no server-rendered content branch to adopt. Hydrating
        // straight through here claims keys the document never emitted (the
        // welcome/status mid-stream ticker miss).
        waitAndResume(1, () => resume(false), assetPromise);
        return fallback();
      }

      if (s === 1 || s === 2) {
        if (s === 2) {
          // Rejected stream fragments with no server outcome swap nothing
          // in: the fallback stays (#5223) (under a hydrated `<Errored>`,
          // the fallback it claims — above); any outer error fallback here
          // is created as fresh client DOM.
          // Observe: the fresh render is a "recovery" record; prod folds the
          // branch and `recover` with it.
          waitAndResume(
            1,
            IS_OBSERVE ? () => recover(id, registeredAt, () => resume(0)) : () => resume(0),
            assetPromise
          );
          return undefined;
        }
        scheduleResumeAfterAssets(id, resume, assetPromise);
        return undefined;
      }

      // The fragment is still streaming, and global hydration may already
      // read as "done" — this boundary can be rendering inside a deferred
      // claim scope (a frames slot fill, behind a lazy route module) that
      // runs after the root sync pass (#2964). Go on record as the
      // fragment's claimant so the reveal policy swaps the late content in
      // for this resume to claim instead of holding it; if the swap already
      // arrived and was held awaiting a claimant, replay it now.
      claimFragment(id);
      const hy = (globalThis as any)._$HY;
      // Revealed ahead of its `_fr` settlement (two scripts on the wire; an
      // async entry can run between them, #4074): the fallback is gone and
      // the content is in the DOM, so render nothing until the resume
      // adopts it.
      const revealed = hy.v?.[id];
      waitAndResume(
        fr,
        shouldHydrate =>
          shouldHydrate
            ? whenRevealed(id, () => {
                // A fragment can be the first to carry the boundary's
                // module map (its content rendered after the shell
                // flushed): load what it brought before claiming the
                // revealed content. Resuming first renders nothing while
                // the module loads, and that empty render clears the
                // parent (#4087).
                const assets = boundaryAssets(id);
                assets ? waitAndResume(true, resume, assets) : resume(true);
              })
            : // Rendered fresh. A rejected fragment swapped in over the
              // claimed fallback left its nodes — the server's outcome for
              // the failure, which `$dfr` lists in the reveal record
              // (#4287) — beside the range the fresh render takes: clear
              // them first.
              (revealed || hy.v?.[id]?.forEach?.((n: ChildNode) => n.remove()),
              IS_OBSERVE
                ? recover(id, registeredAt, () => resume(shouldHydrate))
                : resume(shouldHydrate)),
        assetPromise,
        // A rejection (the server's, or the stream cut short) resumes with 0:
        // the fresh render adopts what the server sent (resumeBoundaryHydration).
        0,
        fragmentAbort(id)
      );
      return revealed ? undefined : fallback();
    }

    if (assetPromise && !sharedConfig.has!(id)) {
      const [, resume] = initBoundaryResume(o, id);
      assetPromise.then(
        () => resume(),
        err => {
          reportAssetFailure(err);
          resume(false);
        }
      );
      return undefined;
    }
    return coreLoadingBoundary(fn, fallback, options);
  }) as unknown as Accessor<T | U>;
}

/**
 * Disables hydration for its children on the client.
 * During hydration, skips the subtree entirely (returns undefined so DOM is left untouched).
 * After hydration, renders children fresh.
 *
 * @example
 * ```tsx
 * // Mount a client-only widget that the server didn't render. The subtree
 * // is left empty during hydration, then renders fresh once hydration ends.
 * <NoHydration>
 *   <ClientOnlyMap />
 * </NoHydration>
 * ```
 */
export function NoHydration(props: { children: SolidElement }): SolidElement {
  const o = createOwner();
  return runWithOwner(o, () => {
    setContext(NoHydrateContext, true);
    // Claiming, not the bare flag: a rejected fragment's fresh render
    // (adopting by id, claiming nothing) renders the children like any
    // client render.
    if (isHydrating()) return undefined as unknown as SolidElement;
    return props.children;
  }) as unknown as SolidElement;
}

/**
 * Re-enables hydration within a `<NoHydration>` zone (passthrough on the
 * client). Use it to opt a subtree back into hydration when the surrounding
 * region was opted out.
 *
 * @example
 * ```tsx
 * // Inside a `<NoHydration>` region, re-enable hydration for one inner
 * // subtree that does need to match a server-rendered fragment.
 * <NoHydration>
 *   <ClientOnlyShell>
 *     <Hydration>
 *       <ServerHydratedWidget />
 *     </Hydration>
 *   </ClientOnlyShell>
 * </NoHydration>
 * ```
 */
export function Hydration(props: { id?: string; children: SolidElement }): SolidElement {
  return props.children as unknown as SolidElement;
}
