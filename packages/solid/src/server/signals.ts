// Mock @solidjs/signals for server-side rendering
// Re-exports infrastructure from the real package, reimplements reactive primitives as pull-based.

import { $REFRESH, from as signalsFrom, type FromSource } from "@solidjs/signals";
import { brandFrom, isLiveSource } from "../from.js";
export { $REFRESH };
export type { FromSource } from "@solidjs/signals";

// === Re-exports from @solidjs/signals (infrastructure — no reactive scheduling) ===
//
// Owner runtime (`createOwner`, `runWithOwner`, `getOwner`, `isDisposed`,
// `onCleanup`, `getNextChildId`, `createContext`, `setContext`, `getContext`,
// `createRoot`) is implemented locally below. The upstream owner carries
// scheduler / heap / zombie / dev-mode metadata that SSR doesn't need — the
// lean SSR owner is a forward-only linked list with cleanup hooks and an id.
//
// Errors and pure-utility surface stays imported from upstream.

export {
  NotReadyError,
  NoOwnerError,
  ContextNotFoundError,
  TimeoutError,
  isEqual,
  isWrappable,
  SUPPORTS_PROXY,
  enableExternalSource,
  enforceLoadingBoundary
} from "@solidjs/signals";

export { flatten } from "@solidjs/signals";

const fromOwners = new WeakMap<object, Owner>();

/**
 * Server `from`: the same stream as the client's, so the per-`ssrSource`
 * machinery decides how much of it the server consumes (`processResult`). A
 * subscription or Observable is branded live (`brandFrom`): the server takes
 * its first value and closes it, and the hydrated client reconnects, so a
 * never-ending source can't hold the response open. An AsyncIterable stays a
 * plain stream. The source is released when the server stops consuming
 * (return()) or when its owner is disposed. A memo slot shared across
 * retries belongs to the render, not to the pass that opened it.
 */
export function from<T>(source: FromSource<T>): AsyncIterable<T> {
  if (isLiveSource(source)) return source as AsyncIterable<T>;
  const inner = signalsFrom(source);
  // The compute's owner: the runtime opens the iterable later, from a seat
  // on its shared multicast, where no owner is current.
  const iterable = brandFrom(source, {
    [Symbol.asyncIterator](): AsyncIterator<T> {
      const done = (): Promise<IteratorResult<T>> =>
        Promise.resolve({ value: undefined, done: true });
      const owner = fromOwners.get(iterable);
      if (owner && isDisposed(owner)) return { next: done, return: done };
      const it = inner[Symbol.asyncIterator]();
      let closed = false;
      const close = () => {
        if (closed) return;
        closed = true;
        closeAsyncIterator(it);
      };
      if (owner) runWithOwner(owner, () => onCleanup(close));
      return {
        next: () => (closed ? done() : Promise.resolve(it.next())),
        return: () => (close(), done())
      };
    }
  });
  const owner = getOwner();
  if (owner) fromOwners.set(iterable, owner);
  return iterable;
}
export { snapshot, omit, storePath, isStatic, markRaw, $PROXY, $TRACK } from "@solidjs/signals";

// === Type re-exports ===

import type {
  Accessor as SignalAccessor,
  ProjectionOptions,
  Refreshable,
  StoreOptions
} from "@solidjs/signals";

export type SourceAccessor<T> = Refreshable<SignalAccessor<T>>;

export type {
  Accessor,
  ComputeFunction,
  EffectFunction,
  EffectBundle,
  EffectOptions,
  ExternalSource,
  ExternalSourceConfig,
  ExternalSourceFactory,
  MemoOptions,
  NoFn,
  NoInfer,
  SignalOptions,
  Setter,
  Signal,
  Owner,
  Refreshable,
  Maybe,
  Store,
  StoreSetter,
  StoreNode,
  NotWrappable,
  SolidStore,
  Merge,
  Omit,
  Context,
  ContextRecord,
  IQueue,
  StorePathRange,
  ArrayFilterFn,
  CustomPartial,
  Part,
  PathSetter
} from "@solidjs/signals";

// === Local imports ===

import {
  $PROXY,
  isWrappable,
  merge as signalMerge,
  NotReadyError,
  NoOwnerError,
  ContextNotFoundError
} from "@solidjs/signals";

import type {
  Accessor,
  ComputeFunction,
  EffectFunction,
  EffectBundle,
  EffectOptions,
  MemoOptions,
  NoFn,
  SignalOptions,
  Setter,
  Signal,
  Merge,
  Owner,
  Store,
  StoreSetter,
  Context,
  UntilOptions
} from "@solidjs/signals";

import { sharedConfig, NoHydrateContext, renderRootFor } from "./shared.js";
import {
  IS_DEV,
  IS_OBSERVE,
  devCheck,
  emitFinding,
  errorText,
  flightOrigin,
  markFlight,
  recordFinding
} from "./diagnostics.js";
import type { DiagnosticSubject } from "@solidjs/signals";

// === Lean SSR Owner Runtime ===
//
// SSR is single-pass and pull-based: there is no scheduler, no heap, no
// zombie/check graph, no observer link list. We replace the upstream owner
// runtime with a minimal forward-only linked list that supports just what
// SSR needs:
//
//   * id allocation (for hydration plumbing) + transparent ancestor walk
//   * onCleanup hooks (used by boundary retry in `createErrorBoundary`)
//   * context lookup via lazily-cloned record (matches upstream semantics)
//   * runWithOwner / getOwner / isDisposed / createRoot
//
// Compared to the upstream `Owner` shape (~14 fields), `SSROwner` carries 10
// — no `_queue`, `_pendingDisposal`, `_pendingFirstChild`, `_prevSibling`,
// `_config`, `_snapshotScope`, `_flags`. Smaller object → less per-render
// allocation and faster GC.

type Disposable = () => void;

interface SSROwner {
  /**
   * The hydration id, or — while `_scopeSlot >= 0` — the PREFIX of a
   * pending one (see `ssrScope`). Read it for id derivation only through
   * `materializeId` / `ownerId`, never directly.
   */
  id?: string;
  _transparent: boolean;
  _disposal: Disposable | Disposable[] | null;
  _parent: SSROwner | null;
  _context: Record<symbol | string, unknown>;
  _childCount: number;
  _firstChild: SSROwner | null;
  _nextSibling: SSROwner | null;
  _disposed: boolean;
  /**
   * A reserved-but-unformatted hole slot (`ssrScope`), or -1. While a hole
   * scope is swapped onto this owner, its id is the pair (`id` = the
   * enclosing owner's id, `_scopeSlot` = the slot the hole reserved) and
   * the string `formatChildId(id, _scopeSlot)` is only built on demand —
   * a text hole never asks for one. Owned by the swap: set and restored
   * around every evaluation; -1 in every literal and on pool reuse.
   */
  _scopeSlot: number;
  /**
   * Observe/dev tiers only: the label the core's `ownerPath` walk reads
   * (`<Name>` on a component's owner — see `createComponentOwner`), the
   * same field and the same walk as client owners, so a server finding
   * locates itself as `<App> › <Page>` without the core learning this
   * shape. Prod owners never carry the slot (a second literal, like the
   * signals node shapes), so the 10-field layout above is untouched there.
   */
  _name?: string;
  /**
   * Observe/dev tiers only: the component's JSX site (`file:line:col`) the
   * compiler emitted beside its name — the core's `emitDiagnostic` walks
   * `_parent` for the first one, so a server finding carries `loc` the way
   * a client one does. A slot beside `_name`, for the same hidden-class
   * reason.
   */
  _loc?: string;
}

const defaultSSRContext: Record<symbol | string, unknown> = {};

let currentOwner: SSROwner | null = null;

// SSR owner pool. SSR disposes the entire owner tree at end-of-render via
// `createRoot`'s dispose hook, so we can reclaim every owner back into a
// freelist for the next render. Pooling moves steady-state owner allocation
// from O(owners-per-render) down to ~0 for repeat renders of the same shape.
//
// Capped to bound memory; oversize bursts (e.g. one-shot 100k row render)
// just re-allocate beyond the cap.
const OWNER_POOL_MAX = 4096;
const ownerPool: SSROwner[] = [];

/** @internal */
export function formatChildId(prefix: string, id: number): string {
  const num = id.toString(36);
  const len = num.length - 1;
  return prefix + (len ? String.fromCharCode(64 + len) : "") + num;
}

/**
 * The owner's id, folding a pending hole slot (`ssrScope`) into it on first
 * demand: `id` becomes `formatChildId(prefix, slot)` — the exact string the
 * eager reservation used to build up front — and the slot clears. Every read
 * that DERIVES from an owner's id (a child id, a transparent child's copy)
 * goes through here, so a scoped text hole that never derives anything
 * never pays for the string. Idempotent; the string is byte-identical
 * whenever it is built.
 */
/** @internal */
export function materializeId(owner: SSROwner): string | undefined {
  if (owner._scopeSlot >= 0) {
    owner.id = formatChildId(owner.id!, owner._scopeSlot);
    owner._scopeSlot = -1;
  }
  return owner.id;
}

/**
 * The owner's id for a reader that is NEVER a pending hole scope — its own
 * freshly created owner (boundaries, rows, Reveal, an async node's
 * serialization key). The direct field read is the prod build; the dev
 * build asserts the premise, so a future reader that lands on a swapped
 * owner fails loudly instead of deriving from the bare prefix. Readers that
 * CAN see a pending owner use `materializeId`.
 */
export function ownerId(owner: Owner | SSROwner): string | undefined {
  const o = owner as unknown as SSROwner;
  if (IS_DEV && o._scopeSlot >= 0) {
    throw new Error(
      "Internal: read of a hole-scoped owner's id without materializing it — use materializeId"
    );
  }
  return o.id;
}

function nextChildIdFor(owner: SSROwner, consume: boolean): string {
  let counter = owner;
  while (counter._transparent && counter._parent) counter = counter._parent;
  if (counter.id != null) {
    const prefix = counter._scopeSlot >= 0 ? materializeId(counter)! : counter.id;
    return formatChildId(prefix, consume ? counter._childCount++ : counter._childCount);
  }
  throw new Error("Cannot get child id from owner without an id");
}

export function getNextChildId(owner: Owner): string {
  return nextChildIdFor(owner as unknown as SSROwner, true);
}

export function peekNextChildId(owner: Owner): string {
  return nextChildIdFor(owner as unknown as SSROwner, false);
}

/**
 * Dev only — installed as `sharedConfig.devPeekNextContextId`, never
 * exported from the entry (the prod and observe artifacts carry none of it).
 * The id the NEXT child of the current owner would take, read with no side
 * effect: a pending hole slot (`ssrScope`) is folded into the prefix
 * arithmetically — the same string `materializeId` would build — without
 * materializing it onto the owner. `undefined` outside an id-carrying tree.
 * `@solidjs/web` snapshots it around an unscoped hole's evaluation: a hole
 * that moved it took ids from the enclosing counter, which the client
 * allocates at a different time (`UNSCOPED_HOLE_ALLOCATED_IDS`).
 */
export function devPeekNextChildId(): string | undefined {
  let counter = currentOwner;
  if (!counter) return undefined;
  while (counter._transparent && counter._parent) counter = counter._parent;
  if (counter.id == null) return undefined;
  const prefix =
    counter._scopeSlot >= 0 ? formatChildId(counter.id, counter._scopeSlot) : counter.id;
  return formatChildId(prefix, counter._childCount);
}

// Monotonic count of owner creations in this process — the reactive-scope
// creation stamp. The live-hole engine (`@solidjs/web` server runtime)
// diffs it around a hole evaluation to detect render-once work: memos,
// boundaries, and stateful components all allocate owners, so a hole whose
// evaluation moves this stamp is not safely re-runnable and latches instead
// of opening a live binding. Process-global is sufficient: the diff spans
// one synchronous evaluation, which nothing interleaves.
let ownerCreations = 0;

/** The reactive-scope creation stamp (see `ownerCreations`). */
export function creationStamp(): number {
  return ownerCreations;
}

export function createOwner(options?: { id?: string; transparent?: boolean }): Owner {
  ownerCreations++;
  const transparent = options?.transparent ?? false;
  return allocateOwner(options?.id, transparent) as unknown as Owner;
}

/**
 * Observe/dev tiers: the transparent, labelled owner a component body runs
 * under, so the owner tree reads as the component tree — the server twin of
 * the client's `observedComponent` root. Transparent, so it consumes no
 * hydration id (ids keep walking up to the enclosing id-bearing owner).
 * NOT counted in `creationStamp()`: the live-hole engine reads that stamp
 * to tell render-once work from re-runnable holes, and a label must not
 * change that verdict between tiers — a component that latches in the
 * observe tier and binds live in prod would be a tier-dependent render.
 * Never called from the prod build.
 */
export function createComponentOwner(name: string, loc?: string): Owner {
  const owner = allocateOwner(undefined, true);
  owner._name = name;
  owner._loc = loc;
  return owner as unknown as Owner;
}

function allocateOwner(explicitId: string | undefined, transparent: boolean): SSROwner {
  const parent = currentOwner;
  // A transparent child COPIES the parent's id (ids keep walking up to it),
  // so a pending hole slot on the parent must be folded in first — the copy
  // is read directly later (an async node's serialization key).
  const id =
    explicitId ??
    (transparent
      ? parent && parent._scopeSlot >= 0
        ? materializeId(parent)
        : parent?.id
      : parent?.id != null
        ? nextChildIdFor(parent, true)
        : undefined);
  const ctx = parent?._context ?? defaultSSRContext;
  let owner: SSROwner;
  if (ownerPool.length) {
    // Reuse a recycled owner. Reset all fields so the hidden class stays
    // monomorphic and we don't carry stale references. (Allocation is the
    // hot path — re-initializing 10 slots is much cheaper than `new`.)
    owner = ownerPool.pop()!;
    owner.id = id;
    owner._transparent = transparent;
    owner._disposal = null;
    owner._parent = parent;
    owner._context = ctx;
    owner._childCount = 0;
    owner._firstChild = null;
    owner._nextSibling = null;
    owner._disposed = false;
    owner._scopeSlot = -1;
    if (IS_OBSERVE) {
      owner._name = undefined;
      owner._loc = undefined;
    }
  } else {
    // Two literals, one per tier: the observe/dev shape carries the label
    // and location slots so every owner of the tier shares a hidden class (a pooled
    // component owner reused as a plain one included); prod's 10-field
    // literal is the same shape in every allocation site.
    owner = IS_OBSERVE
      ? {
          id,
          _transparent: transparent,
          _disposal: null,
          _parent: parent,
          _context: ctx,
          _childCount: 0,
          _firstChild: null,
          _nextSibling: null,
          _disposed: false,
          _scopeSlot: -1,
          _name: undefined,
          _loc: undefined
        }
      : {
          id,
          _transparent: transparent,
          _disposal: null,
          _parent: parent,
          _context: ctx,
          _childCount: 0,
          _firstChild: null,
          _nextSibling: null,
          _disposed: false,
          _scopeSlot: -1
        };
  }
  if (parent) {
    // Forward-only linked list. We push at head; iteration during disposal
    // walks `_firstChild` -> `_nextSibling`. SSR doesn't depend on sibling
    // order — only the bag of children, which is fully covered.
    const lastChild = parent._firstChild;
    if (lastChild) owner._nextSibling = lastChild;
    parent._firstChild = owner;
  }
  return owner;
}

export function runWithOwner<T>(owner: Owner | null, fn: () => T): T {
  const prev = currentOwner;
  currentOwner = owner as unknown as SSROwner | null;
  // One handler frame, not two. V8 runs a `finally` as a catch-and-rethrow,
  // and a `NotReadyError` unwinds through every owner scope between the
  // suspended read and the boundary that catches it — each re-raise costs
  // about what the throw did. So the normal path restores inline and the
  // catch restores before it stamps and re-raises.
  let result: T;
  try {
    result = fn();
  } catch (error) {
    currentOwner = prev;
    stampThrower(error, owner);
    throw error;
  }
  currentOwner = prev;
  return result;
}

/**
 * Where an error was THROWN, for the server error hook and the findings: the
 * innermost owner whose scope it escaped — stamped at the first owner scope
 * it crosses (component bodies and effects run through `runWithOwner`, a
 * memo's pull through its inlined twin), kept as it propagates to the
 * boundary that meets it. Object errors only; a `NotReadyError` is the
 * engine's own signal, not a failure. Kept on the error's verdict in the
 * scope it was thrown in (the request in scope, else the render running —
 * see `verdictOf`), never process-wide: a reused error object (a
 * module-level constant) must neither name the first request's owners to a
 * later request nor keep that request's owner tree alive past its scope.
 */
function stampThrower(error: unknown, owner: Owner | null): void {
  if (owner === null || error instanceof NotReadyError) return;
  const verdict = verdictOf(error, currentRequestEvent() || sharedConfig.context?._errorScope);
  if (!verdict.thrower) verdict.thrower = owner;
}
/**
 * @internal The owner `error` was stamped as thrown under in `scope` (a
 * render's `_errorScope`; the request in scope without one), if it crossed one.
 */
export function throwerOf(error: unknown, scope?: object): Owner | undefined {
  return verdictOf(error, scope || currentRequestEvent()).thrower;
}

export function getOwner(): Owner | null {
  return currentOwner as unknown as Owner | null;
}

export function isDisposed(owner: Owner): boolean {
  return (owner as unknown as SSROwner)._disposed;
}

/**
 * Server mirror of `onCleanup`. Cleanups run in unwind order: an owner's
 * children are disposed before its own cleanups, and within one owner later
 * registrations run before earlier ones (see `disposeOwner`).
 */
export function onCleanup(fn: Disposable): Disposable {
  const o = currentOwner;
  if (!o) return fn;
  if (!o._disposal) o._disposal = fn;
  else if (Array.isArray(o._disposal)) o._disposal.push(fn);
  else o._disposal = [o._disposal, fn];
  return fn;
}

export function createContext<T>(defaultValue?: T, description?: string): Context<T> {
  // Dev: an explicit `undefined` default is still no default (#4181).
  if (IS_DEV && arguments.length && defaultValue === undefined)
    return { id: Symbol(description), defaultValue, _undefinedDefault: true } as Context<T>;
  return { id: Symbol(description), defaultValue };
}

export function getContext<T>(
  context: Context<T>,
  owner: Owner | null = currentOwner as unknown as Owner | null
): T {
  if (!owner) throw new NoOwnerError();
  const map = (owner as unknown as SSROwner)._context;
  const stored = map[context.id];
  const value = stored !== undefined ? (stored as T) : context.defaultValue;
  if (value === undefined)
    // Dev names the context and why it has no value (no provider, or a
    // provider that passed `undefined`), as the client's getContext does.
    throw IS_DEV
      ? new ContextNotFoundError(context, context.id in map)
      : new ContextNotFoundError();
  return value as T;
}

export function setContext<T>(
  context: Context<T>,
  value?: T,
  owner: Owner | null = currentOwner as unknown as Owner | null
): void {
  if (!owner) throw new NoOwnerError();
  const o = owner as unknown as SSROwner;
  // Clone (matches upstream): without this, a child's setContext would leak
  // back into the parent's _context map.
  o._context = {
    ...o._context,
    [context.id]: value === undefined ? context.defaultValue : value
  };
}

// Detach a disposed owner from its parent's child chain before pooling.
// Without this, the parent still points at the pooled node, and once the
// pool recycles it into a *different* tree, disposing the old parent walks
// into the new tree and tears down live owners (#2863).
/**
 * Returns a disposed owner to the pool. The next `createOwner` overwrites
 * every field, so only references that would keep the finished render alive
 * are dropped here: `_context` holds the render's provided values (and, under
 * a boundary, its error handler and HTML), and a pooled owner can sit idle
 * for as long as the process runs while concurrent renders fill the pool
 * (#4890). An owner a full pool turns away is reset too: a closure of an
 * earlier render that reused it can still reach it (#5180). `_parent` /
 * `_nextSibling` are cleared by `unlinkOwner`, `_firstChild` / `_disposal` by
 * the dispose walk.
 */
function recycleOwner(node: SSROwner): void {
  node.id = undefined;
  node._context = defaultSSRContext;
  if (ownerPool.length < OWNER_POOL_MAX) ownerPool.push(node);
}

function unlinkOwner(node: SSROwner): void {
  const parent = node._parent;
  if (!parent) return;
  if (parent._firstChild === node) parent._firstChild = node._nextSibling;
  else {
    let sibling = parent._firstChild;
    while (sibling && sibling._nextSibling !== node) sibling = sibling._nextSibling;
    if (sibling) sibling._nextSibling = node._nextSibling;
  }
  node._parent = null;
  node._nextSibling = null;
}

/**
 * Tears down `owner` (optionally) and all of its descendants. Walks the
 * forward-only `_firstChild` -> `_nextSibling` chain, recursively disposing
 * each child with `self=true`, then runs the owner's own `_disposal` queue
 * in unwind order (later registrations first) and resets `_firstChild` /
 * `_childCount`. A cleanup that throws does not stop the walk: every cleanup
 * runs, and the first error is rethrown once the walk is done (#4193).
 *
 * `self=false` keeps `owner` itself alive (its `_disposed` flag stays clear,
 * future `runWithOwner(owner, ...)` keeps working) but tears down its
 * subtree. This is what `createErrorBoundary` and `createLoadingBoundary`
 * use on retry — wipe the children, keep the boundary owner around for the
 * re-run.
 *
 * @internal
 */
export function disposeOwner(owner: Owner, self: boolean = true): void {
  const node = owner as unknown as SSROwner;
  if (node._disposed) return;
  // Leaf fast path: no children, no cleanup. Most For/Repeat row owners
  // hit this — `<li>` row bodies don't onCleanup and don't spawn nested
  // owners. Skips the recursion stack frame and the work-detection branches.
  if (!node._firstChild && !node._disposal) {
    if (self) {
      node._disposed = true;
      unlinkOwner(node);
      recycleOwner(node);
    } else {
      // Id slots can be consumed without creating child owners
      // (createUniqueId, ssrScope reservations, client-computed slots), so a
      // retry reset (`self=false`) must still rewind the counter — otherwise
      // every boundary discovery pass drifts the ids of the eventual
      // successful run past the client's (#2900).
      node._childCount = 0;
      node._scopeSlot = -1;
    }
    return;
  }
  if (self) node._disposed = true;
  // A cleanup that throws stops neither the rest of the tree nor this
  // owner's other cleanups (#4193): the first error is rethrown once the
  // walk is done — a child's walk rethrows its own, collected here.
  let error: [unknown] | undefined;
  let child = node._firstChild;
  while (child) {
    const next = child._nextSibling;
    try {
      disposeOwner(child as unknown as Owner, true);
    } catch (e) {
      error ||= [e];
    }
    child = next;
  }
  node._firstChild = null;
  node._childCount = 0;
  // Defensive: a kept-alive owner (`self=false`) re-runs from its own,
  // settled id. The slot is swap-owned (`ssrScope` restores it in `finally`),
  // so this is never observed set here — pinned by `ownerId`'s dev check.
  node._scopeSlot = -1;
  // Detached before it runs, mirroring the client `runDisposal` (#3601): a
  // cleanup that re-enters this owner's disposal must find nothing to re-run.
  const d = node._disposal;
  node._disposal = null;
  // Unwind order, mirroring the client `runDisposal` (#3572): later
  // registrations run before earlier ones.
  if (d) {
    const many = Array.isArray(d);
    for (let i = many ? d.length - 1 : 0; i >= 0; i--)
      try {
        (many ? d[i] : d)();
      } catch (e) {
        error ||= [e];
      }
  }
  if (self) unlinkOwner(node);
  // Recycle the disposed owner. Skip the root case (`self=false`) and the
  // already-pooled case so we don't double-add.
  if (self) recycleOwner(node);
  if (error) throw error[0];
}

/**
 * Client parity for async retries (#2900): on the client every recompute
 * disposes the owner's children and resets `_childCount`, so child hydration
 * ids are stable across reruns. Call before re-running a compute under the
 * same owner. Runs the owner's own `_disposal` too — the failed run's
 * onCleanups must fire like any recompute's — which is why the retrying
 * primitives register their lifecycle cleanup (`comp.disposed`) on the
 * creation context rather than on `owner`: a retry must not cancel itself.
 *
 * @internal
 */
export function resetOwnerForRerun(owner: Owner): void {
  const node = owner as unknown as SSROwner;
  if (node._firstChild || node._disposal) disposeOwner(owner, false);
  node._childCount = 0;
  node._scopeSlot = -1;
}

export function createRoot<T>(
  init: ((dispose: () => void) => T) | (() => T),
  options?: { id?: string; transparent?: boolean }
): T {
  const owner = createOwner(options);
  return runWithOwner(owner, () => init(() => disposeOwner(owner)));
}

/**
 * Id scope for a dynamic child hole ("hole owner"). One id slot is reserved
 * from the enclosing owner at registration time — in source order — so
 * sibling ids can't shift when the hole's evaluation is deferred by async
 * and retried later. Every evaluation attempt runs with the reserved id and
 * a zeroed child counter, making retries deterministic. Mirrors the client,
 * where the outer insert effect for the same hole is non-transparent (its
 * own id scope).
 *
 * Emitted by the ssr generate as `_$scope(...)` around deferred child holes
 * that can allocate hydration ids. Hot per-row path (one per qualifying
 * hole), so no owner object is allocated — like mapArray's row-owner
 * elision, the scope is virtual: the parent owner's `id`/`_childCount` are
 * swapped around the evaluation. Content created during the evaluation
 * attaches to the parent owner, which matches the pre-scope disposal
 * semantics (boundary retries dispose it via the boundary owner).
 *
 * The swapped owner is the nearest ID-BEARING one, not necessarily the
 * current one: content created inside the hole reads its ids through
 * `nextChildIdFor`, which walks up past transparent owners, so a swap on a
 * transparent owner (the server-component scope owner; in observe/dev, the
 * labelled `<Name>` owner every component body runs under) would be
 * invisible to it and the hole's content would take fresh ids from the
 * enclosing counter — a different id than the client, which scopes the
 * hole by its own insert effect regardless of what sits between.
 *
 * The reservation is a counter increment; the scope's id STRING is not
 * built here. Most scoped holes are text (`{row.label}` — since #3599 every
 * hole that is not provably primitive is scoped) and nothing inside them
 * ever asks for a child id, so formatting `prefix + slot` up front was the
 * dominant per-hole cost. Instead the swap installs the pair
 * (`id = prefix`, `_scopeSlot = slot`) and `materializeId` folds it into the
 * string on the first derivation — the same string the eager form built.
 * `prefix` is the enclosing owner's id at reservation time, materialized
 * once if that owner is itself a pending scope (a hole inside a hole).
 */
export function ssrScope<T>(fn: () => T): () => unknown {
  let parent = currentOwner;
  // No id plumbing to protect (non-hydrating SSR / owner-less evaluation).
  if (!parent || parent.id == null) return fn;
  while (parent._transparent && parent._parent) parent = parent._parent;
  const prefix = parent._scopeSlot >= 0 ? materializeId(parent)! : parent.id!;
  const slot = parent._childCount++;
  // An accessor the unwrap below reached that suspended, with the scope's
  // counter at its call: the retry pull resumes there. Re-running `fn`
  // re-reads the hole's expression, and a `props.children` getter creates
  // its components afresh — the client reads it once and unwraps in an
  // inner effect.
  let resume: (() => unknown) | undefined;
  let resumeCount = 0;
  return () => {
    const prevId = parent.id;
    const prevSlot = parent._scopeSlot;
    const prevCount = parent._childCount;
    parent.id = prefix;
    parent._scopeSlot = slot;
    parent._childCount = resume ? resumeCount : 0;
    const prevSig = edgeHooks !== null ? edgeHooks.enter(fn, parent, resume !== undefined) : 0;
    // The unwrap step in flight, so the one catch below can record the
    // resume point: a single handler frame on the NotReady unwind (see
    // `runWithOwner`) instead of an inner catch and an outer finally.
    let next: (() => unknown) | undefined;
    let count = 0;
    let v: unknown;
    try {
      v = resume || fn();
      resume = undefined;
      // Unwrap accessor chains in-scope: reading a memo / component thunk can
      // create owners and allocate ids, which must land under the hole scope
      // just like the client's inner unwrapping effect (transparent, so it
      // shares the outer insert effect's scope).
      while (typeof v === "function") {
        next = v as () => unknown;
        count = parent._childCount;
        if (edgeHooks !== null) edgeHooks.mark(fn, parent);
        v = next();
      }
    } catch (err) {
      parent.id = prevId;
      parent._scopeSlot = prevSlot;
      parent._childCount = prevCount;
      const kept = next !== undefined && err instanceof NotReadyError;
      if (edgeHooks !== null) edgeHooks.leave(fn, parent, prevSig, kept ? 1 : 0);
      if (kept) {
        resume = next;
        resumeCount = count;
      }
      throw err;
    }
    parent.id = prevId;
    parent._scopeSlot = prevSlot;
    parent._childCount = prevCount;
    if (edgeHooks !== null) edgeHooks.leave(fn, parent, prevSig, 0);
    return v;
  };
}

// === Observer tracking (for async memo) ===

interface ServerComputation<T = any> {
  owner: Owner;
  value: T;
  compute: ComputeFunction<any, T>;
  error: unknown;
  // Error presence is a flag, not a truthiness test on `error` — a rejection
  // with a falsy value (undefined, null, "", 0, false) is still a rejection
  // and must throw on read like any other (#2857).
  errored: boolean;
  computed: boolean;
  disposed: boolean;
  // Per-epoch caching for frame renders (DR-2 case 1): `sync` marks a
  // compute whose last result was a plain synchronous value — the only kind
  // a commit can invalidate (async results advance through their own settle
  // machinery and must NOT be re-run, which would mint new promises /
  // iterators). `epoch` is the commit epoch the value was computed at; a
  // read at a later epoch recomputes. Absent outside frame renders — the
  // hook (`ctx.commitEpoch`) only exists where a binding ledger is live.
  sync?: boolean;
  epoch?: number;
  // The value can change between live-hole sweeps: the result is async, or
  // a compute read something that is (see asyncReads).
  moving?: boolean;
  // Runs when the owner disposes the compute (see `armDispose`), for work
  // that cannot wait for its next pull to notice `disposed`: a pumped
  // iterator parked on a `next()` that will not settle until the world
  // moves has to be `return()`ed NOW — at a client disconnect, not at the
  // source's next yield.
  onDisposed?: Array<() => void>;
}

/**
 * Live-source brand (registered symbol — set by the transport's `live()`
 * declaration in `@solidjs/web`; registered so separately bundled
 * copies agree). A branded iterable is a STANDING ANSWER — every yield is
 * the complete current value and the source re-yields current state on any
 * invocation — not a bounded trace whose completion ends the response.
 * That contract is what makes the auto-hybrid policy below sound: taking
 * the first value and closing loses nothing the client can't re-ask for.
 */
const LIVE_SOURCE = Symbol.for("solid.LiveSource");

/**
 * One async source, every reader under a server render.
 *
 * A generator yields to ONE reader: `[Symbol.asyncIterator]()` returns the
 * generator itself, so two readers split its values between them. Under a
 * render that is the common case, not the corner — the serializer pumps a
 * memo's answer `{ meta, progress: gen }` to the client while a child memo
 * reads `answer().progress`; a slot arg and the server component's own read
 * meet the same way. So every read of an async iterable the runtime makes
 * on the server goes through a SEAT on a shared multicast of the source:
 *
 * - one pump — the source is opened once, on the first pull, and stepped
 *   once per value however many seats wait for it;
 * - every seat sees the whole sequence from where it joined: values are
 *   logged until every open seat has passed them (the log is trimmed to
 *   the slowest seat, so a long stream under a frame's pump doesn't grow
 *   without bound), and a failure is replayed to each seat once, after the
 *   values that preceded it;
 * - a seat leaves by `return()`, by reaching the end, or by taking the
 *   failure; the LAST seat out closes the source (`return()`), so a hybrid
 *   read that takes one value and leaves still closes a source nobody else
 *   holds — and doesn't close one the serializer is still pumping.
 *
 * Seats are handed out by `shareAsyncIterable`, which is what the border
 * walk in `@solidjs/web` calls on each iterable in a serialized value
 * (`toBorderForm`) and what the iterable branches below open for their own
 * reads. A seat is counted from the moment it is handed out — reserved,
 * not merely opened — so a face that prepares a value for the serializer
 * holds its place before a faster reader can be the last one out. Seats
 * and the runtime's own channel wrappers are recognized and passed through
 * (`sharedChannels`), so a value prepared twice is not wrapped twice.
 *
 * Projections don't go through this: a projection's generator is its own
 * (its yields mutate the draft), and its multi-consumer form is the trace
 * (`getProjectionTrace`).
 */
type SharedSource = {
  /** A new seat: its cursor is registered now, pulled later. */
  open(): AsyncIterator<any>;
};
const sharedSources = new WeakMap<object, SharedSource>();
const sharedChannels = new WeakSet<object>();

function createSharedSource(source: AsyncIterable<any>): SharedSource {
  const log: any[] = [];
  let base = 0; // sequence index of log[0]
  let done = false;
  let failure: { error: any } | undefined;
  let iter: AsyncIterator<any> | undefined;
  let step: Promise<void> | undefined;
  const cursors = new Set<{ i: number }>();
  const settle = (r?: IteratorResult<any>, error?: { error: any }) => {
    step = undefined;
    if (done) return; // closed under an in-flight step: nothing more lands
    if (error) {
      failure = error;
      done = true;
    } else if (r!.done) done = true;
    else log.push(r!.value);
  };
  const pull = () => {
    if (!step) {
      try {
        if (!iter) iter = source[Symbol.asyncIterator]();
        step = Promise.resolve(iter.next()).then(
          r => settle(r),
          error => settle(undefined, { error })
        );
      } catch (error) {
        settle(undefined, { error });
        return Promise.resolve();
      }
    }
    return step;
  };
  const trim = () => {
    let min = Infinity;
    for (const c of cursors) if (c.i < min) min = c.i;
    if (min !== Infinity && min > base) {
      log.splice(0, min - base);
      base = min;
    }
  };
  return {
    open() {
      const cursor = { i: base };
      let finished = false;
      cursors.add(cursor);
      const leave = () => {
        if (finished) return;
        finished = true;
        cursors.delete(cursor);
        if (cursors.size === 0) {
          if (!done) {
            done = true;
            if (iter) closeAsyncIterator(iter);
          }
        } else trim();
      };
      const next = (): Promise<IteratorResult<any>> => {
        if (finished) return Promise.resolve({ done: true, value: undefined });
        if (cursor.i - base < log.length) {
          const value = log[cursor.i - base];
          cursor.i++;
          trim();
          return Promise.resolve({ done: false, value });
        }
        if (done) {
          leave();
          return failure
            ? Promise.reject(failure.error)
            : Promise.resolve({ done: true, value: undefined });
        }
        return pull().then(next);
      };
      return {
        next,
        return(value?: any) {
          leave();
          return Promise.resolve({ done: true, value });
        }
      };
    }
  };
}

/**
 * A seat on the shared multicast of `source` (see `createSharedSource`):
 * an async iterable whose first `[Symbol.asyncIterator]()` is the cursor
 * reserved by this call, and whose later ones open further seats. A seat,
 * or one of the runtime's own channel wrappers, is returned as is.
 * @internal — the border walk's hook (`@solidjs/web`) and the runtime's
 * own iterable reads; the client has no server render to share under.
 */
export function shareAsyncIterable<T>(source: AsyncIterable<T>): AsyncIterable<T> {
  if (sharedChannels.has(source)) return source;
  let shared = sharedSources.get(source);
  if (!shared) sharedSources.set(source, (shared = createSharedSource(source)));
  let reserved: AsyncIterator<T> | undefined = shared.open();
  const seat: AsyncIterable<T> = {
    [Symbol.asyncIterator]() {
      if (reserved) {
        const cursor = reserved;
        reserved = undefined;
        return cursor;
      }
      return shared!.open();
    }
  };
  if ((source as any)[LIVE_SOURCE]) (seat as any)[LIVE_SOURCE] = true;
  sharedChannels.add(seat);
  return seat;
}

/** The runtime's own serialized channel over a node's read: passes the border walk untouched. */
function asSharedChannel<T>(channel: AsyncIterable<T>): AsyncIterable<T> {
  sharedChannels.add(channel);
  return channel;
}

type SsrSourceMode = "server" | "hybrid" | "client";
interface ServerProjectionOptions extends ProjectionOptions {
  deferStream?: boolean;
  ssrSource?: SsrSourceMode;
}
type ServerMemoOptions<T> = MemoOptions<T> & {
  /**
   * Keep this value out of the hydration payload. The subtree still hydrates;
   * the client is expected to RECOMPUTE the value instead of reading it back.
   * Only correct where recomputation is intended — see processResult.
   *
   * @internal
   */
  serialize?: false;
};
type ServerSignalOptions<T> = SignalOptions<T> &
  Pick<MemoOptions<T>, "lazy" | "id" | "transparent">;
type NoArray<T> = Extract<T, readonly unknown[]> extends never ? unknown : never;

/**
 * The pending source for BARE `ssrSource: "client"` (no declared commit #0):
 * a hole the server can never fill. Reads throw a `NotReadyError` carrying
 * this thenable; the `$clientHole` tag classifies the suspension as FINAL —
 * boundaries hand the position to the client (the "$$f" client-continue
 * route) instead of awaiting a settle that will never come.
 *
 * One shared instance, and deliberately NOT a native Promise. A never-
 * settling Promise still records every `then`/`await` against it in its
 * reaction list, and that list is reachable from the module scope — so each
 * retry subscription a derived read attached (`subscribePendingRetry` from
 * a `<Show when={client().length}>`, a `dynamic()` source memo, …) pinned
 * that request's computation, props and data for the life of the process
 * (#3657). This thenable's `then` drops its callbacks: subscribing to it is
 * inert at the object, not by convention at each call site. `await` and the
 * `Promise` combinators go through `Promise.resolve(thenable)`, which mints
 * a fresh never-settling promise per call and holds no reference back here.
 */
type ClientHole = PromiseLike<never> & { $clientHole: true };
const CLIENT_HOLE: ClientHole = /* @__PURE__ */ (() => {
  const hole = {
    $clientHole: true as const,
    then: () => hole,
    catch: () => hole,
    finally: () => hole
  };
  return Object.freeze(hole) as unknown as ClientHole;
})();
const isClientHole = (source: unknown): boolean => source === CLIENT_HOLE;

/**
 * A final (client-hole) suspension is only meaningful where a `<Loading>`
 * boundary can catch it and take the client-continue route. Read outside a
 * Loading discovery pass (`_loadingPhase`), it would wedge the stream as an
 * unresolvable top-level hole — throw a real error instead, loudly.
 */
function clientHoleRead(): never {
  if (!(sharedConfig.context as any)?._loadingPhase) {
    const message =
      `[ASYNC_OUTSIDE_LOADING_BOUNDARY] ssrSource: "client" read during SSR outside a <Loading> ` +
      `boundary — the server cannot run this source, so a boundary must own the position's ` +
      `fallback. Wrap the read in <Loading>, or declare a loadingValue/seedLoadingValue to ` +
      `render a provisional value instead.`;
    // The client's code for the same rule; `side` tells the two apart. The
    // site throws (this is a hard error in every tier), so the record is
    // wiring, not a console report — the throw is the console face.
    if (IS_OBSERVE)
      recordFinding({
        code: "ASYNC_OUTSIDE_LOADING_BOUNDARY",
        kind: "async",
        severity: "error",
        message,
        data: { side: "server" }
      });
    throw new Error(message);
  }
  throw new NotReadyError(CLIENT_HOLE);
}

let Observer: ServerComputation | null = null;

function runWithObserver<T>(comp: ServerComputation, fn: () => T): T {
  const prev = Observer;
  Observer = comp;
  try {
    return fn();
  } finally {
    Observer = prev;
  }
}

export function getObserver() {
  return Observer;
}

type DeferredPromise<T> = {
  promise: Promise<T> & { s?: 1 | 2; v?: any };
  resolve: (value: T) => void;
  reject: (error: any) => void;
};

function createDeferredPromise<T>(): DeferredPromise<T> {
  let settled = false;
  let resolvePromise!: (value: T) => void;
  let rejectPromise!: (error: any) => void;
  const promise = new Promise<T>((resolve, reject) => {
    resolvePromise = resolve;
    rejectPromise = reject;
  }) as DeferredPromise<T>["promise"];
  // Observed at birth. This deferred is an internal channel: its outcome is
  // always mirrored where it matters (`comp.error`, the slot record, the
  // guarded serialized promise), and `settleServerAsync` settles it
  // unconditionally — a serialized flight must land whatever the node's
  // lifetime. But not every flight has a consumer: under renderToString
  // there is no serialization channel (`ctx.async` unset) and the sync
  // `<Loading>` path never awaits the NotReadyError's source; a
  // NoHydration zone or `serialize: false` opts out of the stream; an
  // unread source has no reader at all. There, a terminal rejection landed
  // on a promise with zero subscribers — an unhandledRejection that took
  // the process down after the HTML had already been returned (#3570).
  // A no-op rejection arm is a separate derived promise: real subscribers
  // still see the rejection exactly as before.
  promise.then(undefined, () => {});

  return {
    promise,
    resolve(value: T) {
      if (settled) return;
      settled = true;
      promise.s = 1;
      promise.v = value;
      resolvePromise(value);
    },
    reject(error: any) {
      if (settled) return;
      settled = true;
      promise.s = 2;
      promise.v = error;
      rejectPromise(error);
    }
  };
}

// Object-thenable detection (Promises/A+ shape) — mirrors the client async
// runtime (`isThenable` in @solidjs/signals core/async.ts). Custom thenables,
// cache wrappers, and cross-realm promises must take the async path like
// native Promises (#2858).
function isThenable<T>(value: any): value is PromiseLike<T> {
  return value != null && typeof value === "object" && typeof value.then === "function";
}

function subscribePendingRetry(error: any, retry: () => void): boolean {
  if (!(error instanceof NotReadyError)) return false;
  (error as any).source?.then(
    () => retry(),
    () => retry()
  );
  return true;
}

/**
 * By-slot flight memory for retry convergence (#3003) — see the adoption
 * site in `processResult`. Keyed weakly by the render context object the node
 * captured at creation (a boundary's buffered ctx or the render root): the
 * same scope its re-creations run in, so concurrent renders never share and
 * entries die with the render. States mirror the promise stamp — `s: 1`
 * fulfilled / `s: 2` rejected with `v` payload — plus `s: 0` for a flight
 * still in the air, carrying the deferred so re-creations of the slot share
 * one serialized promise instead of planting a fresh one per pass.
 */
type SlotRecord = { s: 0 | 1 | 2; v: any; d: DeferredPromise<any> | undefined };
// Stored as a symbol-keyed property ON the context object rather than a
// WeakMap<ctx, Map> — same lifetime (dies with the render) and same identity
// key (a node's re-creations run under the same buffered ctx object), but
// the hot path allocates one plain object per ctx instead of a WeakMap entry
// plus a Map, and settle transitions mutate the record in place (single
// {s,v,d} shape) instead of allocating a fresh entry per state change —
// recordSlot was the top allocation site in shell profiles (#stage-4 §15).
// Context clones (spread copies) share the parent's store by reference,
// which is safe: owner ids are unique per render, so keys cannot collide.
const SLOTS = /* @__PURE__ */ Symbol("settledSlots");
// Projection flavor of the slot store (#3068): id → the pending-proxy store
// returned by an async `createProjection` at that slot, so re-creations
// across retry passes join the in-flight instance instead of allocating a
// fresh one per pass. Same lifetime and keying rationale as SLOTS above.
const PROJECTION_SLOTS = /* @__PURE__ */ Symbol("projectionSlots");
// A joining pass takes over the instance (#5602): the discarded first pass's
// cleanup must not leave it marked disposed, and its re-runs read through the
// joining pass's derive, whose memos are alive.
const rejoinProjection = /* @__PURE__ */ new WeakMap<object, (derive: any) => void>();

// A retry pass adopts or joins a slot without serializing it again (#4809).
export function hasAsyncSlot(ctx: object, id: string): boolean {
  return !!((ctx as any)[SLOTS]?.[id] || (ctx as any)[PROJECTION_SLOTS]?.[id]);
}

function adoptSlot(comp: ServerComputation<any>, slot: SlotRecord) {
  if (slot.s === 1) {
    comp.value = slot.v;
    comp.error = undefined;
    comp.errored = false;
  } else {
    comp.error = slot.v;
    comp.errored = true;
  }
}

function settleServerAsync<T, U>(
  initial: T | PromiseLike<T>,
  rerun: () => T | PromiseLike<T>,
  deferred: DeferredPromise<U>,
  onSuccess: (value: T) => U,
  onError: (error: any) => void,
  isDisposed: () => boolean
) {
  let first = true;

  // A pending read inside the compute. A real source's NotReady joins the
  // retry chain: the attempt re-runs once it settles. A CLIENT HOLE's is
  // FINAL for this computation (#3659): the compute derives from a value the
  // server can never have, so the node has no server answer and never will.
  // Retrying is pointless (the hole never settles), and leaving `deferred`
  // pending wedged everything that waited on it — the enclosing <Loading>
  // (`Promise.all(pending.p)` over an untagged promise) and seroval's onDone
  // for the serialized channel — so the response never completed. Classify
  // the node as the bare client source it derives from: its error becomes
  // the tagged client-hole NotReady (reads take that path — loud outside a
  // boundary, FINAL inside one, where the boundary's re-pull sees the tag
  // and hands off to the client), and the deferred resolves `undefined`,
  // the abandonment ledger's value for a channel nobody consumes (the
  // handed-off subtree renders fresh on the client, unhydrated). The tag is
  // the classification (`hasFinalHole`'s rule), not identity: an <Errored>
  // aggregate over a hole carries it too.
  const pending = (error: any): boolean => {
    if (!(error instanceof NotReadyError)) return false;
    if ((error.source as any)?.$clientHole === true) {
      onError(new NotReadyError(CLIENT_HOLE));
      deferred.resolve(undefined as U);
      return true;
    }
    subscribePendingRetry(error, attempt);
    return true;
  };

  const attempt = () => {
    if (isDisposed()) return;

    let current: T | PromiseLike<T>;
    try {
      current = first ? initial : rerun();
      first = false;
    } catch (error) {
      if (pending(error)) return;
      onError(error);
      deferred.reject(error);
      return;
    }

    Promise.resolve(current).then(
      value => {
        // No disposal guard: the deferred may be serialized into the stream
        // (and shared across slot re-creations), so a known answer must land
        // regardless of this node's lifetime — an unresolved serialized
        // promise holds the response open forever. Mutating a disposed comp
        // is inert; slot recording wants the answer either way. A landing
        // `onSuccess` refuses (throws — ASYNC_MEMO_ELEMENT) settles as the
        // node's error, never as a rejection nobody observes that leaves the
        // deferred pending.
        let landed: U;
        try {
          landed = onSuccess(value);
        } catch (error) {
          onError(error);
          deferred.reject(error);
          return;
        }
        deferred.resolve(landed);
      },
      error => {
        // NotReady defers to the retry chain (`attempt` no-ops once disposed —
        // a re-created node joins the flight and drives the shared deferred)
        // or, for a client hole, ends it (see `pending`). Terminal errors
        // settle unconditionally, same as the success path.
        if (pending(error)) return;
        onError(error);
        deferred.reject(error);
      }
    );
  };

  attempt();
}

// === Reactive Primitives (pull-based) ===

// --- Server write deprecation -----------------------------------------------
//
// Server render is pure: change enters through async sources, never setters.
// Setter calls are tolerated this release (signal/store writes land as inert
// data, optimistic writes are no-ops) but deprecated on the way to throwing —
// see RFC 11's server mutation policy. Warned once per process per category
// so subscription-driven writes can't flood server logs. A dev check
// (`SERVER_WRITE`, server-dev-build-plan D1): the deprecation notice is a
// developer's concern, so the observe and prod artifacts carry neither the
// check nor the text — before the server dev build existed this fired in
// production by accident of having no gate.
const warnedServerWrites = new Set<string>();
function warnServerWrite(category: "signal" | "store" | "optimistic"): void {
  if (!IS_DEV) return;
  if (warnedServerWrites.has(category)) return;
  warnedServerWrites.add(category);
  const message =
    category === "optimistic"
      ? "[SERVER_WRITE] Optimistic writes are inert on the server and will become an error. " +
        "Optimistic state reverts once the async work it accompanies settles, and server " +
        "output is settled state — optimistic updates only have meaning on the client."
      : category === "store"
        ? "[SERVER_WRITE] Writing a store on the server is deprecated and will become an " +
          "error. Server render is pure: state changes flow from async sources (promises, " +
          "async iterables), never setters — this write landed as inert data (nothing " +
          "re-renders). Derive the store from its source (createStore(fn, seed)) instead " +
          "of writing into it."
        : "[SERVER_WRITE] Writing a signal on the server is deprecated and will become an " +
          "error. Server render is pure: state changes flow from async sources (promises, " +
          "async iterables), never setters — this write landed as inert data (nothing " +
          "re-renders). If you are bridging a subscription, make it the async source " +
          "itself instead of pushing writes from its callback.";
  devCheck({
    code: "SERVER_WRITE",
    kind: "write",
    severity: "warn",
    message,
    data: { category }
  });
}

// Reads of values that can change between two live-hole sweeps, counted so
// a sweep can tell a `For` row that read one (see mapArray). Only async
// sources move on the server — a plain signal or store has no writer once
// the render runs — so this counts reads of async memos and async
// projections, and of any memo whose last compute read one of those.
let asyncReads = 0;

// ---------------------------------------------------------------------------
// Deferred hydration, dependency edges: plain-signal identities and read
// tracking live in edges.ts, which only the frames server loads. These
// paths hold one null-checked slot, so a render without server components
// carries none of it.
/** @internal The dependency-edge hooks (edges.ts). */
export interface EdgeHooks {
  /** The current render asked for edges. */
  on(): boolean;
  /** A plain signal created under the current owner: its named read. */
  signal<T>(read: () => T): () => T;
  /** A plain store root created under the current owner: a view whose every read reports its name. */
  store<T extends object>(state: T): T;
  /** Run a memo's compute (keyed by its owner), keeping what it read. Only when `on()`. */
  run<T>(owner: object, fn: () => T): T;
  /** A memo was read: report what its last compute read. */
  report(owner: object): void;
  /** A projection's compute, its reads reported as wide. */
  projection<F extends Function>(ctx: object, fn: F): F;
  /** The current slot fill ran a computation whose reads the server cannot see. */
  untracked(): void;
  /**
   * An id scope (`key`) swaps in over `owner`: its plain-signal count starts
   * at 0, or where the scope's last kept pass left it (`resumed`). Returns
   * the count to restore.
   */
  enter(key: object, owner: object, resumed: boolean): number;
  /** The scope's resume point: `owner`'s count now. */
  mark(key: object, owner: object): void;
  /** The scope swaps out: keep its mark (1) or its count (2) for a resumed pass; restore `prev`. */
  leave(key: object, owner: object, prev: number, keep: 0 | 1 | 2): void;
  /**
   * A reused row owner starts a pass: its plain-signal count restarts (and
   * restarts again whenever its id moves on to the next row).
   */
  reset(owner: object): void;
}
/** @internal */
export let edgeHooks: EdgeHooks | null = null;
/** @internal */
export function setEdgeHooks(hooks: EdgeHooks | null): void {
  edgeHooks = hooks;
}

export function createSignal<T>(): Signal<T | undefined>;
export function createSignal<T>(value: Exclude<T, Function>, options?: SignalOptions<T>): Signal<T>;
// Commit #0 (loadingValue) removes the uninitialized window: never undefined
// (the server flushes the loading value even for ssrSource "client"), and
// `prev` is always T — mirrors the client wrapper and the signals core.
export function createSignal<T>(
  fn: ComputeFunction<NoInfer<T>, T>,
  options: ServerSignalOptions<T> & { loadingValue: T }
): Signal<T>;
export function createSignal<T>(
  fn: ComputeFunction<undefined | NoInfer<T>, T>,
  options?: ServerSignalOptions<T>
): Signal<T>;
export function createSignal<T>(
  first?: T | ComputeFunction<any, any>,
  second?: ServerSignalOptions<any>
): Signal<T | undefined> {
  if (typeof first === "function") {
    const hasLoadingValue = second != null && "loadingValue" in (second as any);
    const opts =
      second?.lazy ||
      second?.deferStream ||
      second?.ssrSource ||
      second?.id != null ||
      second?.transparent ||
      hasLoadingValue
        ? {
            lazy: second?.lazy,
            deferStream: second?.deferStream,
            ssrSource: second?.ssrSource,
            id: second?.id,
            transparent: second?.transparent,
            ...(hasLoadingValue ? { loadingValue: (second as any).loadingValue } : {})
          }
        : undefined;
    const memo = createMemo<T>((prev?: T) => (first as (prev?: T) => T)(prev), opts as any);
    return [
      memo,
      (() => {
        warnServerWrite("signal");
        return undefined;
      }) as Setter<T | undefined>
    ];
  }
  // Plain value form — no ID allocation (IDs are only for owners/computations).
  const read = () => first as T;
  return [
    edgeHooks !== null ? edgeHooks.signal(read) : read,
    v => {
      warnServerWrite("signal");
      return ((first as any) = typeof v === "function" ? (v as (prev: T) => T)(first as T) : v);
    }
  ] as Signal<T | undefined>;
}

// Commit #0 (loadingValue): never undefined, `prev` is always T — see
// createSignal. Bare `ssrSource: "client"` (no loadingValue) is the
// structural form: the source suspends server-side as a FINAL hole and the
// nearest <Loading> boundary hands the position to the client.
export function createMemo<T>(
  compute: ComputeFunction<NoInfer<T>, T>,
  options: ServerMemoOptions<T> & { loadingValue: T }
): SourceAccessor<T>;
export function createMemo<T>(
  compute: ComputeFunction<undefined | NoInfer<T>, T>,
  options?: ServerMemoOptions<T>
): SourceAccessor<T>;
export function createMemo<T>(
  compute: ComputeFunction<undefined | NoInfer<T>, T>,
  options?: ServerMemoOptions<T>
): SourceAccessor<T | undefined> {
  // Sync fast path — set by the compiler-emitted `_$memo()` / `_$effect()`
  // wrappers (see `@solidjs/web`'s `render.js`) and by internal control-flow
  // primitives (mapArray, repeat, Show, Switch, children, lazy). These
  // computes are statically guaranteed never to return a Promise /
  // AsyncIterable, so we skip the full async-aware ServerComputation /
  // processResult / $REFRESH / runWithObserver / onCleanup scaffolding.
  // They CAN still throw `NotReadyError`; that propagates to the nearest
  // boundary on read, which is exactly the same behaviour the boundary
  // already drives via re-discovery — no per-memo retry subscription needed.
  if (options?.sync) {
    return createSyncMemo(compute, options);
  }
  // Covers createSignal's and createOptimistic's function forms too — both
  // delegate here.
  // Capture SSR context at creation time — async re-computations (via .then callbacks)
  // may run after a concurrent request has overwritten sharedConfig.context.
  const ctx = sharedConfig.context;
  // `options` carries the id plumbing (`id`, `transparent`): the client's
  // inheritId honors both, so dropping them here would consume a child-id
  // slot the client doesn't and shift every sibling hydration id (#3012).
  const owner = createOwner(options);
  // Commit #0 (loadingValue): the server serves the loading value instead of
  // suspending — markup flushes with it, and the landing streams as data for
  // the client to adopt at hydration. `served` flips the moment the loading
  // value becomes the read-visible value; from then on the first-value lock
  // applies (markup rendered from commit #0 keeps reading commit #0) and any
  // landing — even a synchronous one from a NotReady retry — must serialize.
  const loadingState =
    options != null && typeof options === "object" && "loadingValue" in options
      ? { value: (options as any).loadingValue as T, served: false }
      : undefined;
  // A loading value served ahead of its landing is a value a later commit
  // replaces (server-owned renders advance past it). Told at creation —
  // before the first read, lazy or not — so a document's live holes know
  // the render is no longer settled before any hole can read it.
  if (loadingState) ctx?.unsettled?.();
  const comp: ServerComputation<T> = {
    owner,
    value: undefined as any,
    compute: compute as ComputeFunction<any, T>,
    error: undefined,
    errored: false,
    computed: false,
    disposed: false
  };
  // When the surrounding scope is disposed (e.g., Loading boundary retries),
  // mark the computation so in-flight Promise chains don't produce stale
  // serialization. Registered on the creation context, NOT on `owner`:
  // async-retry reruns reset `owner` via resetOwnerForRerun (which runs its
  // `_disposal`), and a self-registered flag would cancel the retry (#2900).
  // DEFERRED to first async engagement (async-shaped result or NotReady
  // retry): the flag only guards in-flight async against stale
  // serialization, and eagerly registering a closure per memo taxed every
  // sync-valued memo on the hot creation path. The creation owner is
  // captured by pointer so late arming still lands on the right scope.
  const creationOwner = currentOwner;
  let disposeArmed = false;
  function armDispose() {
    if (disposeArmed) return;
    disposeArmed = true;
    const o = creationOwner;
    if (!o) return;
    const flag = () => {
      comp.disposed = true;
      const hooks = comp.onDisposed;
      if (hooks) {
        comp.onDisposed = undefined;
        for (const hook of hooks) hook();
      }
    };
    if (!o._disposal) o._disposal = flag;
    else if (Array.isArray(o._disposal)) o._disposal.push(flag);
    else o._disposal = [o._disposal, flag];
  }

  // Hoisted once — previously re-allocated per update() invocation. Runs
  // under the creating render's context: a retry (a source settling) runs
  // after another request may have set its own, and everything the pass
  // creates — a sync memo it pulls, a slot's content — would take that
  // render's ids (#3972).
  const run = () => {
    resetOwnerForRerun(owner);
    const prev = sharedConfig.context;
    sharedConfig.context = ctx;
    const reads = asyncReads;
    try {
      return runWithOwner(owner, () =>
        runWithObserver(comp, () =>
          edgeHooks !== null && edgeHooks.on()
            ? edgeHooks.run(owner, () => comp.compute(comp.value))
            : comp.compute(comp.value)
        )
      );
    } finally {
      sharedConfig.context = prev;
      if (asyncReads !== reads) comp.moving = true;
    }
  };

  function update() {
    if (comp.disposed) return;
    try {
      comp.error = undefined;
      comp.errored = false;
      const result = run();
      comp.computed = true;
      // Async-shaped results engage the in-flight machinery — arm the
      // disposal flag before processResult wires continuations. Predicate
      // mirrors processResult's own detection (asyncIterator, thenable).
      if (
        result !== null &&
        typeof result === "object" &&
        (typeof (result as any)[Symbol.asyncIterator] === "function" ||
          typeof (result as any).then === "function")
      ) {
        comp.moving = true;
        armDispose();
      }
      processResult(
        comp,
        result,
        owner,
        ctx,
        options?.deferStream,
        options?.ssrSource,
        run,
        (options as any)?.serialize,
        loadingState
      );
    } catch (err) {
      if (err instanceof NotReadyError) {
        armDispose();
        subscribePendingRetry(err, update);
        if (loadingState) {
          // An unready sync dependency doesn't suspend a loading-value memo:
          // serve commit #0 and let the retry produce the eventual result
          // (which processResult then serializes — the landing is data).
          loadingState.served = true;
          comp.value = loadingState.value;
          comp.error = undefined;
          comp.errored = false;
          comp.computed = true;
          return;
        }
      }
      comp.error = err;
      comp.errored = true;
      comp.computed = true;
    }
  }

  const ssrSource = options?.ssrSource;
  if (ssrSource === "client") {
    // Skip computation. Owner created for ID parity.
    if (edgeHooks !== null) edgeHooks.untracked();
    comp.computed = true;
    if (loadingState) {
      // Client-source with commit #0: markup flushes the loading value; the
      // client serves the same value while hydrating, then runs the compute.
      loadingState.served = true;
      comp.value = loadingState.value;
    } else {
      // Bare client source: a FINAL hole (see CLIENT_HOLE). Reads suspend the
      // nearest <Loading> boundary, which hands the position to the client.
      comp.error = new NotReadyError(CLIENT_HOLE);
      comp.errored = true;
    }
  } else if (!options?.lazy) {
    update();
  }

  const read = (() => {
    // Lazy: compute on first read
    if (!comp.computed) {
      update();
    } else if (comp.sync && ctx?.commitEpoch && ctx.commitEpoch() !== comp.epoch) {
      // Per-epoch recompute (frame renders only): a sync-valued memo pulled
      // after a commit re-runs, so a watched slot arg's sweep reads current
      // derivations instead of the first render's cache. Memos are pure by
      // contract — this is the client's source-driven recompute expressed
      // as epoch comparison, no subscriber graph needed.
      update();
    }
    if (comp.moving) asyncReads++;
    // Dependency edges: a read re-reports what the last compute read.
    if (edgeHooks !== null) edgeHooks.report(owner);
    if (comp.errored) {
      // A client hole read outside a Loading discovery pass must fail loudly
      // rather than wedge the stream (see clientHoleRead). Identity check on
      // the shared promise — cost is confined to the error-throw path.
      if ((comp.error as any)?.source === CLIENT_HOLE) clientHoleRead();
      throw comp.error;
    }
    return comp.value;
  }) as SourceAccessor<T | undefined>;
  (read as any)[$REFRESH] = comp;
  return read;
}

/**
 * Lean SSR memo for computes statically guaranteed to return synchronously
 * (no Promise / AsyncIterable result).
 *
 * Used by:
 *   - the compiler-emitted `_$memo()` / `_$effect()` wrappers
 *     (`@solidjs/web`'s `render.js`)
 *   - internal control-flow primitives (mapArray, repeat, Show, Switch,
 *     children flatten, lazy outer)
 *
 * Architecture note: SSR retry is owned by the streaming engine, not the
 * memo. When a hole pulls and the body throws `NotReadyError`, the engine
 * pushes the hole back into `result.h`/`result.p` and re-pulls when the
 * source promise resolves (see `resolveSSRNode` in `@solidjs/web`). So
 * we just don't latch a pending result — the next pull recomputes.
 *
 * Caches:
 *   - successful values (deduplicates re-reads inside one render walk)
 *   - real errors (engine surfaces these via `ssrHandleError`)
 *
 * Does NOT support (by design — sync memos don't sit on these surfaces):
 *   - `ssrSource` / hybrid client-server hints (those imply async data)
 *   - `equals` / observation (no subscriber graph on the server)
 *   - `$REFRESH` / async refresh subscriber path
 *
 * Honored options: `lazy` (defer compute until first read).
 */
function createSyncMemo<T>(
  compute: ComputeFunction<undefined | NoInfer<T>, T>,
  options?: ServerMemoOptions<T>
): SourceAccessor<T | undefined> {
  // Frame renders carry a commit epoch (DR-2 case 1): sync memos cache per
  // epoch there, for-the-render everywhere else. Captured at creation like
  // the async memo's ctx — async continuations may outlive request swaps.
  const ctx = sharedConfig.context;
  // Forward the id plumbing (`id`, `transparent`) like the async path (#3012).
  const owner = createOwner(options);
  let value: T | undefined;
  let error: unknown;
  // Presence flag for `error` — a falsy thrown value is still an error (#2857).
  let errored = false;
  // True iff the next read should return cached state (success or real error).
  // Stays false while `value` reflects a previous successful run AND a later
  // pull is needed (initial: never run; after `NotReadyError`: needs retry).
  let cached = false;
  // The commit epoch `value`/`error` was computed at (frame renders only).
  let epoch: number | undefined;
  // See ServerComputation.moving.
  let moving = false;
  function pull(): T | undefined {
    // Inlined `runWithOwner` — avoids the per-pull `() => compute(value)`
    // closure alloc that `runWithOwner(owner, fn)` would force. Hot for the
    // compiler-emitted `_$memo()` ternary wrap on conditional JSX, where one
    // memo + one pull is paid per row.
    const prev = currentOwner;
    currentOwner = owner as unknown as SSROwner;
    // A pull after `NotReadyError` re-runs the compute under the same owner.
    // Mirror the client's per-recompute child reset — otherwise every failed
    // pull leaks the child-id slots it consumed (e.g. the compiler-emitted
    // inner memo of `{cond && <jsx>}`) and the hydration keys of everything
    // created by the eventual successful pull drift ahead of the client's
    // (#2801, generalized to all retry paths in #2900).
    resetOwnerForRerun(owner);
    const reads = asyncReads;
    // One handler frame (see `runWithOwner`): the normal path restores
    // inline, the catch restores and re-raises.
    let result: T;
    try {
      result = (
        edgeHooks !== null && edgeHooks.on()
          ? edgeHooks.run(owner, () => compute(value))
          : compute(value)
      ) as T;
    } catch (err) {
      currentOwner = prev;
      if (asyncReads !== reads) moving = true;
      if (err instanceof NotReadyError) {
        // Don't latch a value — the engine re-pulls — but keep the signal
        // for a read in this same synchronous turn (see `latchNotReady`).
        pending = latchNotReady(pending, err);
        throw err;
      }
      stampThrower(err, owner);
      error = err;
      errored = true;
      cached = true;
      epoch = ctx?.commitEpoch?.();
      throw err;
    }
    currentOwner = prev;
    if (asyncReads !== reads) moving = true;
    value = result;
    error = undefined;
    errored = false;
    cached = true;
    epoch = ctx?.commitEpoch?.();
    return value;
  }

  // A NotReady the eager pull met, held for the rest of this synchronous
  // turn (cleared by `latchNotReady`'s microtask).
  let pending: NotReadyLatch | undefined;

  if (!options?.lazy) {
    try {
      pull();
    } catch {
      /* error/pending already recorded on `cached`/`error`; surface on read */
    }
  }

  return (() => {
    if (moving) asyncReads++;
    if (cached && (!ctx?.commitEpoch || ctx.commitEpoch() === epoch)) {
      // Dependency edges: a read re-reports what the last compute read.
      if (edgeHooks !== null) edgeHooks.report(owner);
      if (errored) throw error;
      return value;
    }
    // The eager pull suspended in this same turn: nothing can have settled
    // the source since (promises settle on microtasks, server renders are
    // pure), so a second pull could only re-run the compute to meet the
    // same NotReady — re-raise it instead.
    if (pending !== undefined && pending.e !== undefined) throw pending.e;
    // Stale epoch (a commit happened since this computed — frame renders
    // only) or never computed: (re)pull. Purity is the memo contract, so an
    // epoch recompute is the client's source-driven re-run, pull-paced.
    if (edgeHooks === null) return pull();
    const v = pull();
    edgeHooks.report(owner);
    return v;
  }) as SourceAccessor<T | undefined>;
}

// A suspended sync memo is read right after it is created: the compiler's
// hole memos are made as `ssr()`'s arguments and read by it in the same
// expression, and the eager pull already ran the compute once. The latch
// holds that NotReady for the rest of the synchronous turn; one microtask,
// shared by every latch armed in the turn, clears them, so the next turn —
// the boundary's retry, after the source may have settled — pulls again.
type NotReadyLatch = { e: NotReadyError | undefined };
const notReadyLatches: NotReadyLatch[] = [];
let notReadyClearQueued = false;
function clearNotReadyLatches(): void {
  notReadyClearQueued = false;
  const latches = notReadyLatches.splice(0);
  for (let i = 0; i < latches.length; i++) latches[i].e = undefined;
}
function latchNotReady(latch: NotReadyLatch | undefined, err: NotReadyError): NotReadyLatch {
  if (latch === undefined) latch = { e: err };
  else latch.e = err;
  notReadyLatches.push(latch);
  if (!notReadyClearQueued) {
    notReadyClearQueued = true;
    queueMicrotask(clearNotReadyLatches);
  }
  return latch;
}

// === Deep Proxy for Patch Tracking (projections with async iterables) ===

export type PatchOp =
  | [path: PropertyKey[]]
  | [path: PropertyKey[], value: any]
  | [path: PropertyKey[], value: any, insert: 1];

// A draft proxy's target. The state can hold a draft proxy: a draft read that
// is written back (`sort`, `reverse`, a swap, an alias) stores the proxy.
const draftTargets = new WeakMap<object, object>();
function draftTarget(value: any): any {
  while (value !== null && typeof value === "object" && draftTargets.has(value))
    value = draftTargets.get(value);
  return value;
}

export function createDeepProxy<T extends object>(
  target: T,
  patches: PatchOp[],
  basePath: PropertyKey[] = [],
  shallow?: boolean,
  root: object = target
): T {
  const childProxies = new Map<PropertyKey, any>();

  // A proxy can outlive its path. After a move the state still holds the
  // proxy under another key, and a write to the moved value goes through it.
  // That write must not patch the key the proxy was read at: another value is
  // there now. An alias keeps both paths, so both still get the patch.
  const attached = () => {
    let current: any = root;
    for (let i = 0; i < basePath.length && current != null; i++)
      current = draftTarget(current)[basePath[i]];
    return draftTarget(current) === draftTarget(target);
  };

  const handler: ProxyHandler<any> = {
    get(obj, key, receiver) {
      if (Array.isArray(obj)) {
        if (key === "shift") {
          return function () {
            if (obj.length === 0) return undefined;
            const removed = obj[0];
            const record = attached();
            Array.prototype.shift.call(obj);
            childProxies.clear();
            if (record) patches.push([[...basePath, 0]]);
            return removed;
          };
        }
        if (key === "unshift") {
          return function (...items: any[]) {
            const record = attached();
            const result = Array.prototype.unshift.apply(obj, items);
            childProxies.clear();
            for (let i = 0; record && i < items.length; i++) {
              patches.push([[...basePath, i], items[i], 1]);
            }
            return result;
          };
        }
        if (key === "splice") {
          return function (start: number, deleteCount?: number, ...items: any[]) {
            const len = obj.length;
            const s = start < 0 ? Math.max(len + start, 0) : Math.min(start, len);
            const d =
              arguments.length === 1 ? len - s : Math.min(Math.max(deleteCount ?? 0, 0), len - s);
            const record = attached();
            const removed = Array.prototype.splice.apply(obj, [s, d, ...items]);
            childProxies.clear();
            for (let i = 0; record && i < d; i++) patches.push([[...basePath, s]]);
            for (let i = 0; record && i < items.length; i++)
              patches.push([[...basePath, s + i], items[i], 1]);
            return removed;
          };
        }
      }

      const value = Reflect.get(obj, key, receiver);
      if (!shallow && typeof key !== "symbol" && isWrappable(value)) {
        if (!childProxies.has(key)) {
          childProxies.set(key, createDeepProxy(value, patches, [...basePath, key], false, root));
        }
        return childProxies.get(key);
      }
      return value;
    },

    set(obj, key, value) {
      childProxies.delete(key);
      if (attached()) patches.push([[...basePath, key], value]);
      return Reflect.set(obj, key, value);
    },

    deleteProperty(obj, key) {
      childProxies.delete(key);
      if (attached()) patches.push([[...basePath, key]]);
      return Reflect.deleteProperty(obj, key);
    }
  };

  const proxy = new Proxy(target, handler);
  draftTargets.set(proxy, target);
  return proxy;
}

/**
 * Rendered output: what JSX and components produce on the server, which has
 * no meaning as data — a boundary's output accessor (`$lhSkip`: <Loading>,
 * <Errored>) or an SSR template object (`SSRTemplateObject`, from `ssr()` /
 * `ssrElement()`), alone or inside a fragment array. Plain data never
 * matches: template objects carry the runtime's `solid.ssrNode` symbol as
 * `$`, a value no data (JSON included) can hold.
 */
function isRenderedOutput(value: any, seen?: Set<unknown>): boolean {
  if (typeof value === "function") return value.$lhSkip === true;
  if (value === null || typeof value !== "object") return false;
  if (Array.isArray(value)) {
    // Fragments nest arrays; the set is only for the (rare) nested case and
    // keeps a self-referencing data array from recursing forever.
    for (let i = 0; i < value.length; i++) {
      const item = value[i];
      if (Array.isArray(item)) {
        if ((seen ||= new Set([value])).has(item)) continue;
        seen.add(item);
      }
      if (isRenderedOutput(item, seen)) return true;
    }
    return false;
  }
  return value.$ === Symbol.for("solid.ssrNode");
}

/**
 * Refuses an async landing that is rendered output when the memo serializes
 * it for hydration (#4242). Elements cannot cross the wire: a boundary's
 * accessor has no encoding (the record would never resolve, and the client
 * memo would wait on it forever), and a template object would arrive as a
 * plain object the client cannot insert. The client also cannot rebuild the
 * element without re-running the async work under the boundary — the pending
 * beat `dynamic()` refuses for the same reason (DYNAMIC_ASYNC_COMPONENT). So
 * the memo rejects with this error, which its boundary contains like any
 * render error.
 */
function refuseRenderedLanding(value: unknown, owner: Owner): void {
  if (!isRenderedOutput(value)) return;
  const message = IS_DEV
    ? "[ASYNC_MEMO_ELEMENT] An async memo resolved to rendered output (JSX, or a component's " +
      "result), which cannot be serialized for hydration: the client would wait on a value " +
      "that never arrives, and the boundary around it would never hydrate. Return data from " +
      "the async memo and render the JSX from it in the component " +
      "(`const user = createMemo(async () => fetchUser(id)); return <Profile user={user()} />`)."
    : "[ASYNC_MEMO_ELEMENT] An async memo resolved to rendered output";
  if (IS_OBSERVE)
    recordFinding(
      { code: "ASYNC_MEMO_ELEMENT", kind: "ssr", severity: "error", message },
      owner as unknown as DiagnosticSubject
    );
  throw new Error(message);
}

/** Process async results from a computation (Promise / AsyncIterable) */
function processResult<T>(
  comp: ServerComputation<T>,
  result: any,
  owner: Owner,
  ctx: any,
  deferStream?: boolean,
  ssrSource?: SsrSourceMode,
  rerun?: () => any,
  serialize?: boolean,
  loadingState?: { value: T; served: boolean }
) {
  if (comp.disposed) return;
  // The node's own owner, read after its compute unwound — never a swapped
  // hole scope (the swap is restored in `finally` before the result is seen).
  const id = ownerId(owner);
  // Every (re)process resets the sync mark; only the synchronous tail sets
  // it. An epoch recompute that turned async must not stay epoch-cached.
  comp.sync = false;
  // `serialize: false` keeps this value out of the hydration payload while the
  // subtree still hydrates normally — distinct from NoHydrateContext, which
  // opts the whole subtree out (and suppresses the id allocation this needs
  // for client parity). The contract is that the client RECOMPUTES the value,
  // so it is only correct where recomputation is intended: lazy() re-imports
  // its module, which resolves to a component function — not serializable in
  // the first place. (dynamic() no longer opts out — #3666: its instance memo
  // serializes and the client adopts; a landing the wire cannot carry is
  // refused on the server, DYNAMIC_ASYNC_COMPONENT.)
  const noHydrate = serialize === false || getContext(NoHydrateContext, owner);
  // The owner whose context record says which render scope this memo reads
  // in (server component / live server component): judged from here, not
  // from `currentOwner`, because a stream arriving through a promise is
  // classified in a continuation where no owner is current.
  const scopeOwner = owner as unknown as SSROwner;
  const recordSlot = (s: 0 | 1 | 2, v: any, d?: DeferredPromise<any>) => {
    if (!id || !ctx) return;
    const store = ((ctx as any)[SLOTS] ||= Object.create(null));
    const prev: SlotRecord | undefined = store[id];
    if (prev) {
      prev.s = s;
      prev.v = v;
    } else store[id] = { s, v, d };
  };

  // Async-iterable takes precedence over thenable, mirroring the client
  // runtime's detection order (`handleAsync` in @solidjs/signals core/async.ts).
  if (typeof (result as any)?.[Symbol.asyncIterator] !== "function" && isThenable<T>(result)) {
    const slot: SlotRecord | undefined = id && ctx ? (ctx as any)[SLOTS]?.[id] : undefined;
    const serializes = !!(ctx?.async && ctx.serialize && id && !noHydrate);
    const status = (result as any).s;
    // A cached promise can outlive the render that stamped it. Each new
    // hydration slot still needs its own record, even on a synchronous read.
    if (!slot && (status === 1 || status === 2)) {
      const value = (result as any).v;
      if (serializes && status === 1) refuseRenderedLanding(value, owner);
      recordSlot(status, value);
      if (serializes) {
        const settled = createDeferredPromise<T>();
        if (status === 1) settled.resolve(value);
        else settled.reject(value);
        ctx.serialize(id, settled.promise, deferStream);
      }
    }
    if (status === 1) {
      // Sync-resolved: the window (if any) closes at birth — no loading value
      // ever becomes visible, so normal semantics apply.
      comp.value = (result as any).v;
      comp.error = undefined;
      comp.errored = false;
      return;
    }
    if (status === 2) {
      comp.error = (result as any).v;
      comp.errored = true;
      return;
    }
    if (status === 3) {
      // A flattened stream is already consuming this promise's resolution
      // (see the flattening block below): join its deferred. Re-attaching
      // through settleServerAsync would open a SECOND iterator on the same
      // iterable — the stream must have exactly one consumer.
      const d: DeferredPromise<T> = (result as any).d;
      if (loadingState) {
        loadingState.served = true;
        comp.value = loadingState.value;
      } else {
        comp.error = new NotReadyError(d.promise);
        comp.errored = true;
      }
      return;
    }
    // Slot memory (#3003): the retry loops converge by re-running creation
    // scopes, and a re-created node normally adopts its previous answer
    // through the `.s`/`.v` stamp above — which requires the SAME promise
    // object to come back on the rerun. Code that derives a fresh promise
    // per call (`cached.then(...)` — the router's query() does this) defeats
    // the stamp: every pass sees an unstamped pending thenable, throws
    // NotReady, settles a microtask later, and re-runs — an infinite
    // allocation loop that OOMs the process. Owner ids ARE stable across
    // those reruns (the hydration id contract), so the render context keeps
    // a by-slot flight record. A re-created node at a settled slot adopts
    // synchronously with exactly the sync-resolved semantics above; at a
    // still-pending slot it joins the existing flight — sharing the ONE
    // serialized deferred — instead of serializing a fresh one per pass
    // (a superseded pass's deferred would otherwise dangle in the stream
    // and hold the response open forever). Post-settle re-asks don't exist
    // for async thenable slots on the server (epoch recomputes are
    // sync-memo-only), so a recorded answer is final for the render.
    if (slot && slot.s) {
      // The just-created flight is abandoned — its answer is already known.
      // Observe its rejection so a rejecting duplicate doesn't surface as an
      // unhandled rejection (fatal under --unhandled-rejections=strict).
      (result as any).then(undefined, () => {});
      adoptSlot(comp, slot);
      return;
    }
    const deferred: DeferredPromise<T> = slot ? slot.d! : createDeferredPromise<T>();
    if (!slot) {
      if (IS_DEV) {
        // The boundary waits on the deferred, not on `result`: carry over the
        // start a preloader or cache stamped on what it handed out (#4105).
        const origin = flightOrigin(result as object);
        if (origin !== undefined) markFlight(deferred.promise, origin);
      }
      recordSlot(0, undefined, deferred);
      if (serializes) ctx.serialize(id, deferred.promise, deferStream);
    } else {
      // Joined flight (#3815): the slot may settle from the earlier node's
      // promise, which never touches this comp — adopt it, or readers retry
      // on that settled promise in microtasks forever.
      const settle = () => {
        if (slot.s !== 1 || !(loadingState?.served && serializes)) adoptSlot(comp, slot);
      };
      deferred.promise.then(settle, settle);
    }
    // Flatten one async level, mirroring the client core's handleAsync: a
    // thenable that RESOLVES to an AsyncIterable — the shape an async stub
    // returning a stream produces — is consumed as the stream itself, with
    // the SAME semantics the direct iterable branch below gives: first yield
    // settles the read (and locks the HTML-visible value), later yields
    // belong to the client through the serialized channel, hybrid takes the
    // first value and closes, and a frame render's binding ledger gets the
    // commit pump. The already-serialized `deferred.promise` stays the
    // channel: it resolves at first yield with a tapped stream (replay
    // first, then delegate), which client hydration adopts as a promise and
    // the client core flattens again.
    const flattenResolvedIterable = (source: AsyncIterable<T>) => {
      // Effective mode for the stream: declared hybrid, or a branded live
      // source under (default or declared) server mode. "server" has no
      // meaning for a standing answer — streaming it would hold the
      // document open forever — so the brand selects hybrid wherever the
      // server is the consumer, EXCEPT a server-owned frame render (the
      // ctx.commit pump below), where staying connected is the stream
      // face working as intended — and except again inside a LIVE
      // component's document render, where every source is first-value:
      // the standing render there is the client's connection after
      // hydration (RFC 11 §9.5, Server face 3). Declared "client" never
      // reaches here (the compute doesn't run on the server).
      const hybrid =
        ssrSource === "hybrid" ||
        inLiveServerComponentScope(scopeOwner) ||
        (!!(source as any)[LIVE_SOURCE] && !(!serializes && pumpsInScope(ctx, scopeOwner)));
      // In-flight stream stamp: a re-created node handed the SAME promise
      // must JOIN this consumption (`s === 3` above), never re-consume.
      (result as any).s = 3;
      (result as any).d = deferred;
      // A seat on the shared source (see shareAsyncIterable): the same
      // iterable nested in a serialized parent, or read by another memo, is
      // pumped once and seen whole by every reader.
      const iter = shareAsyncIterable(source)[Symbol.asyncIterator]();
      const fail = (error: any) => {
        // Terminal for this render: stream errors don't re-enter the
        // NotReady retry chain (the outer promise already resolved — the
        // compute's dependencies are settled; this is the stream failing).
        (result as any).s = 2;
        (result as any).v = error;
        recordSlot(2, error);
        comp.error = error;
        comp.errored = true;
        ctx?.commit?.();
        throw error;
      };
      return iter.next().then(
        (r: IteratorResult<T>) => {
          const first = (r.done ? undefined : r.value) as T;
          if (serializes) {
            try {
              refuseRenderedLanding(first, owner);
            } catch (error) {
              closeAsyncIterator(iter);
              return fail(error);
            }
          }
          // First yield is the settled answer for this render: stamp and
          // record it like a plain resolution (first-value lock — re-created
          // slots adopt V1, exactly what the document claims against).
          (result as any).s = 1;
          (result as any).v = first;
          recordSlot(1, first);
          if (!(loadingState?.served && serializes)) {
            comp.value = first;
            comp.error = undefined;
            comp.errored = false;
          }
          ctx?.commit?.();
          if (r.done) return first;
          if (hybrid) {
            // First value only; continuing the stream is the client's story
            // (re-run/reconnect on takeover).
            closeAsyncIterator(iter);
            return first;
          }
          if (serializes) {
            // Tapped stream through the promise channel: replay the first
            // result, then delegate. Later yields deliberately never advance
            // comp.value — the first-value lock, same as the direct branch.
            let tappedFirst = true;
            const close = tappedCloser(() => iter);
            return asSharedChannel({
              [Symbol.asyncIterator]: () => ({
                next() {
                  if (tappedFirst) {
                    tappedFirst = false;
                    return Promise.resolve(r);
                  }
                  if (comp.disposed) return close();
                  return iter.next();
                },
                return: close
              })
            } as any) as any;
          }
          if (pumpsInScope(ctx, scopeOwner)) {
            // Server-owned render (noHydrate — the HTML is the data): pump
            // yields into the binding ledger under a response hold. Mirrors
            // the direct iterable branch's pump; see its comment for the
            // full story.
            pumpIterator(comp, ctx, () => iter, deferred.promise);
          }
          return first;
        },
        (error: any) => fail(error)
      );
    };
    settleServerAsync(
      result,
      () => (rerun ? rerun() : result),
      deferred,
      (value: T) => {
        if (typeof (value as any)?.[Symbol.asyncIterator] === "function") {
          return flattenResolvedIterable(value as unknown as AsyncIterable<T>) as unknown as T;
        }
        if (serializes) refuseRenderedLanding(value, owner);
        (result as any).s = 1;
        (result as any).v = value;
        recordSlot(1, value);
        // First-value lock for commit #0: markup rendered from the loading
        // value keeps reading it — the landing reaches the client through the
        // serialized promise, never through later-rendered HTML. Without a
        // serialization channel (frames/noHydrate) the value advances as
        // usual: no hydration claim exists there.
        if (!(loadingState?.served && serializes)) {
          comp.value = value;
          comp.error = undefined;
          comp.errored = false;
        }
        // A settle is a commit: a frame render's binding ledger (watched
        // slot args, DR-2 case 1) re-reads memos at commits. Serialized
        // settles reach the sink through their own data flush, but a
        // server-owned render (noHydrate: the HTML is the data) has no
        // flush — this hook is its only signal. No-op outside frames.
        ctx?.commit?.();
        return value;
      },
      (error: any) => {
        (result as any).s = 2;
        (result as any).v = error;
        recordSlot(2, error);
        comp.error = error;
        comp.errored = true;
        ctx?.commit?.();
      },
      () => comp.disposed
    );
    if (loadingState) {
      // Serve commit #0 instead of suspending: the boundary never trips, the
      // markup flushes with the loading value, the landing streams as data.
      loadingState.served = true;
      comp.value = loadingState.value;
    } else {
      comp.error = new NotReadyError(deferred.promise);
      comp.errored = true;
    }
    return;
  }

  const iterator = result?.[Symbol.asyncIterator];
  if (typeof iterator === "function") {
    const serializes = !!(ctx?.async && ctx.serialize && id && !noHydrate);
    // Slot memory, as for thenables (#3734): a retry pass re-creates the
    // node, and the source may hand back a fresh iterable per call (a
    // subscriber, `liveQuery()`). The slot's first consumption stays its one
    // consumer and serialized channel: a re-creation adopts its answer, or
    // joins its flight, without opening this pass's iterable. Not a
    // server-owned pump (a frame render's binding ledger), whose later
    // yields drive the creating node.
    const slotted = !!(id && ctx) && (serializes || !pumpsInScope(ctx, scopeOwner));
    const slot: SlotRecord | undefined = slotted ? (ctx as any)[SLOTS]?.[id!] : undefined;
    if (slot) {
      if (slot.s) return adoptSlot(comp, slot);
      // A known answer lands in this node too; under a served loading value
      // the markup stays at commit #0 (the first-value lock).
      const settle = () => {
        if (slot.s !== 1 || !(loadingState?.served && serializes)) adoptSlot(comp, slot);
      };
      slot.d!.promise.then(settle, settle);
      if (loadingState) {
        loadingState.served = true;
        comp.value = loadingState.value;
      } else {
        comp.error = new NotReadyError(slot.d!.promise);
        comp.errored = true;
      }
      return;
    }
    // A retried <Loading> still needs this slot's first answer (F-4).
    if (slotted && fromOwners.get(result) === owner) {
      const root = renderRootFor(owner);
      if (root) fromOwners.set(result, root);
    }
    // Same effective-mode rule as the thenable flatten above: the live
    // brand selects hybrid under server mode, except in a server-owned
    // frame render where the pump keeps the standing answer connected.
    const hybrid =
      ssrSource === "hybrid" ||
      inLiveServerComponentScope(scopeOwner) ||
      (!!(result as any)[LIVE_SOURCE] && !(!serializes && pumpsInScope(ctx, scopeOwner)));
    if (hybrid) {
      let currentResult = result;
      let iter: AsyncIterator<T>;
      const deferred = createDeferredPromise<T>();
      if (slotted) recordSlot(0, undefined, deferred);
      const runFirst = () => {
        const source = currentResult ?? (rerun ? rerun() : result);
        currentResult = undefined;
        const nextIterator = source?.[Symbol.asyncIterator];
        if (typeof nextIterator !== "function") {
          throw new Error("Expected async iterator while retrying server createMemo");
        }
        iter = shareAsyncIterable<T>(source)[Symbol.asyncIterator]();
        return iter.next().then((value: IteratorResult<T>) => {
          // Leaves the seat; the source closes only if no other seat holds
          // it (the serializer pumping a parent value this sits in).
          if (!value.done) closeAsyncIterator(iter);
          return value.value;
        });
      };
      settleServerAsync(
        runFirst(),
        runFirst,
        deferred,
        (value: T) => {
          if (serializes) refuseRenderedLanding(value, owner);
          if (slotted) recordSlot(1, value);
          // First-value lock for commit #0 (see thenable branch).
          if (!(loadingState?.served && serializes)) {
            comp.value = value;
            comp.error = undefined;
            comp.errored = false;
          }
          ctx?.commit?.();
          return value;
        },
        (error: any) => {
          if (slotted) recordSlot(2, error);
          comp.error = error;
          comp.errored = true;
          ctx?.commit?.();
        },
        () => comp.disposed
      );
      if (serializes) ctx.serialize(id, deferred.promise, deferStream);
      if (loadingState) {
        loadingState.served = true;
        comp.value = loadingState.value;
      } else {
        comp.error = new NotReadyError(deferred.promise);
        comp.errored = true;
      }
    } else {
      // Full streaming ("server" or default): eagerly start the first iteration.
      // Tapped wrapper replays first value, then delegates to iter for the rest.
      let currentResult = result;
      let iter: AsyncIterator<T>;
      let firstResult: IteratorResult<T> | undefined;
      const deferred = createDeferredPromise<void>();
      if (slotted) recordSlot(0, undefined, deferred);
      const runFirst = () => {
        const source = currentResult ?? (rerun ? rerun() : result);
        currentResult = undefined;
        const nextIterator = source?.[Symbol.asyncIterator];
        if (typeof nextIterator !== "function") {
          throw new Error("Expected async iterator while retrying server createMemo");
        }
        iter = shareAsyncIterable<T>(source)[Symbol.asyncIterator]();
        return iter.next().then((value: IteratorResult<T>) => {
          firstResult = value;
          // Resolve nesting: delays outer promise settlement by 1 microtask,
          // giving seroval's push() time to call stream.next() before Loading completes.
          return Promise.resolve();
        });
      };

      settleServerAsync(
        runFirst(),
        runFirst,
        deferred,
        () => {
          const resolved = firstResult;
          if (serializes && resolved && !resolved.done) {
            try {
              refuseRenderedLanding(resolved.value, owner);
            } catch (error) {
              closeAsyncIterator(iter);
              throw error;
            }
          }
          if (slotted) recordSlot(1, resolved && !resolved.done ? resolved.value : undefined);
          // First-value lock for commit #0: with a loading value on a
          // serialized stream, HTML stays at commit #0 and the first yield
          // (like every later one) is the client's to apply.
          if (resolved && !resolved.done && !(loadingState?.served && serializes)) {
            comp.value = resolved.value;
          }
          if (!(loadingState?.served && serializes)) {
            comp.error = undefined;
            comp.errored = false;
          }
          ctx?.commit?.();
          return undefined;
        },
        (error: any) => {
          if (slotted) recordSlot(2, error);
          comp.error = error;
          comp.errored = true;
          ctx?.commit?.();
        },
        () => comp.disposed
      );

      if (serializes) {
        let tappedFirst = true;
        const close = tappedCloser(() => iter);
        const tapped = asSharedChannel({
          [Symbol.asyncIterator]: () => ({
            next() {
              if (tappedFirst) {
                tappedFirst = false;
                return deferred.promise.then(() =>
                  firstResult?.done
                    ? ({ done: true as const, value: undefined } as IteratorResult<T>)
                    : (firstResult as IteratorResult<T>)
                );
              }
              if (comp.disposed) return close();
              // Deliberately does NOT advance comp.value: the first-value
              // lock. Document markup rendered from V1 must keep reading V1
              // (a Loading retry re-rendering mid-stream would otherwise
              // bake V2 into HTML the client claims against V1) — later
              // yields are the CLIENT's to apply, through the serialized
              // stream. Within-response liveness for watched slot args is
              // the frame render's story (the ctx.commit pump below), where
              // no hydration claim exists.
              return iter.next().then((r: IteratorResult<T>) => r);
            },
            return: close
          })
        });
        ctx.serialize(id, tapped, deferStream);
      } else if (pumpsInScope(ctx, scopeOwner)) {
        // Server-owned render (noHydrate — the HTML is the data): nothing
        // serializes this iterable, so nothing pumps it past the first
        // value. When a binding ledger is listening (ctx.commit — a frame
        // render with watched slot args or live holes), keep pulling: each
        // yield advances the memo's value and commits, so bindings reading
        // this memo stay live. Scope-gated: on the document face ctx.commit
        // is armed render-wide, but an iterable memo in app-level
        // NoHydration content has no live holes reading it — pumping would
        // hold the response for nothing, so it keeps the first-value
        // latch. The pump HOLDS the response window
        // (ctx.hold): a server-consumed iterable is a bounded async trace —
        // its later yields ARE response content (hole re-emissions), so the
        // response must not complete under it. Completion (or error, or
        // disposal) releases the hold and latches the last yielded value.
        // Without a listener the iterator stays pull-paced (no consumer, no
        // pump), same as before.
        pumpIterator(comp, ctx, () => iter, deferred.promise);
      }
      if (loadingState) {
        loadingState.served = true;
        comp.value = loadingState.value;
      } else {
        comp.error = new NotReadyError(deferred.promise);
        comp.errored = true;
      }
    }
    return;
  }

  // Synchronous value — never serialized, even under explicit ssrSource:
  // "server" (which is just the default spelled out). The code itself is the
  // value transport for sync computes: the client re-runs them on hydrated
  // inputs, and the purity contract they already live under makes that
  // converge. Serialization is the async mechanism only.
  //
  // ONE exception: a loading-value memo whose placeholder already flushed
  // (an unready sync dependency served commit #0, then the retry landed
  // synchronously). Markup rendered from commit #0 is already on the wire,
  // so the sync landing must ship as data — the client can't re-derive its
  // way out of DOM that was claimed against the placeholder — and the
  // HTML-visible value stays locked at commit #0.
  if (loadingState?.served) {
    if (ctx?.async && ctx.serialize && id && !noHydrate)
      ctx.serialize(id, Promise.resolve(result), deferStream);
    return;
  }
  comp.value = result;
  comp.sync = true;
  comp.epoch = ctx?.commitEpoch?.();
}

// The frame-scope pump: after `start` (the first value, already latched by
// the caller), pull the iterator — read through `iterator`, since a retried
// first pull re-mints it — to its end under a response hold, each yield
// advancing the memo's value and committing the binding ledger. Completion,
// error and disposal release the hold once. Disposal also closes the source
// — and does so FROM the disposal, not at the next pull: a standing source
// (a room's change feed, a subscription) parks its `next()` until the world
// moves, so a pump that only noticed `disposed` on settle would hold the
// source, and everything it subscribed to, until an event nobody would see.
// The client-disconnect teardown (`renderToStream`'s `abandon`) reaches here
// through the owner's disposal.
// The safety cap on the document face (RFC 11 §9.5, Server face 4; open
// decision (c) resolved as a fixed dev-only check, no knob): an undeclared
// unbounded source pumping into a DOCUMENT render holds the document open
// for as long as it produces. A live-declared component never gets here —
// its scope takes first values — so a pump still open this long during a
// document render is the authoring error the check names.
const UNDECLARED_LIVE_SOURCE_MS = 5000;

/**
 * Opens the response hold a frame-scope pump runs under (memo or projection)
 * and arms the document-face cap; returns the release (idempotent). `alive`
 * says whether the pumping node still stands when the cap fires.
 */
function openPumpHold(ctx: any, owner: Owner | null, alive: () => boolean): () => void {
  const hold = ctx.hold?.();
  let released = false;
  let cap: any;
  if (IS_DEV && ctx.document) {
    cap = setTimeout(() => {
      cap = undefined;
      if (released || !alive()) return;
      devCheck(
        {
          code: "SSR_UNDECLARED_LIVE_SOURCE",
          kind: "ssr",
          severity: "warn",
          message:
            `[SSR_UNDECLARED_LIVE_SOURCE] An async iterable read in a server component is ` +
            `still producing ${UNDECLARED_LIVE_SOURCE_MS / 1000}s into a document render: the ` +
            `document stays open for as long as it does. Declare the server function ` +
            `live(...) so the document takes the source's first value and the client ` +
            `connects for the rest, or bound the source.`,
          data: { afterMs: UNDECLARED_LIVE_SOURCE_MS }
        },
        owner as any
      );
    }, UNDECLARED_LIVE_SOURCE_MS);
    cap.unref?.();
  }
  return () => {
    if (released) return;
    released = true;
    if (cap !== undefined) clearTimeout(cap);
    hold?.();
  };
}

function pumpIterator<T>(
  comp: ServerComputation<T>,
  ctx: any,
  iterator: () => AsyncIterator<T>,
  start: Promise<unknown>
) {
  ctx.unsettled?.();
  const release = openPumpHold(ctx, comp.owner, () => !comp.disposed);
  const close = () => {
    closeAsyncIterator(iterator());
    release();
  };
  (comp.onDisposed ??= []).push(close);
  const pump = () => {
    if (comp.disposed) return close();
    iterator()
      .next()
      .then((r: IteratorResult<T>) => {
        if (comp.disposed) return close();
        if (r.done) return release();
        comp.value = r.value;
        ctx.commit();
        pump();
      }, release);
  };
  start.then(pump, release);
}

// Best-effort `return()` on a source we are done with. Nothing here may
// escape: a rejection is swallowed, and so is a synchronous throw — the
// callers run from `.then` continuations and the tapped iterator's
// `next`/`return`, where an uncaught throw becomes an unhandled rejection.
function closeAsyncIterator(iter: any, value?: any) {
  try {
    const returned = iter.return?.(value);
    if (returned && typeof returned.then === "function") {
      returned.then(undefined, () => {});
    }
  } catch {}
}

function tappedCloser<T>(iter: () => AsyncIterator<T>) {
  let closed = false;
  return (value?: any): Promise<IteratorResult<T>> => {
    if (!closed) {
      closed = true;
      closeAsyncIterator(iter(), value);
    }
    return Promise.resolve({ done: true, value });
  };
}

// === Effects ===

function serverEffect<T>(
  compute: ComputeFunction<undefined | NoInfer<T>, T>,
  effectFn: EffectFunction<T, T> | undefined,
  options: EffectOptions | undefined
): void {
  const ssrSource = options?.ssrSource;
  if (ssrSource === "client") {
    if (edgeHooks !== null) edgeHooks.untracked();
    createOwner();
    return;
  }
  const ctx = sharedConfig.context;
  const owner = createOwner();
  const comp: ServerComputation<T> = {
    owner,
    value: undefined as any,
    compute: compute as ComputeFunction<any, T>,
    error: undefined,
    errored: false,
    computed: true,
    disposed: false
  };
  if (ssrSource || effectFn) {
    // On the creation context, not `owner` — retry resets `owner` (#2900).
    onCleanup(() => {
      comp.disposed = true;
    });
  }
  function apply(value: T) {
    const cleanup = effectFn?.(value, undefined);
    if (typeof cleanup !== "function") return;
    if (comp.disposed) return cleanup();
    const node = owner as unknown as SSROwner;
    const disposal = node._disposal;
    if (Array.isArray(disposal)) disposal.unshift(cleanup);
    else node._disposal = disposal ? [cleanup, disposal] : cleanup;
  }
  try {
    const result = runWithOwner(owner, () =>
      runWithObserver(comp, () => (compute as ComputeFunction<any, T>)(undefined))
    );
    if (ssrSource) {
      processResult(comp, result, owner, ctx, options?.deferStream, ssrSource);
    }
    // `defer: true` skips the initial side-effect run (client parity — the
    // compute still runs for tracking); on the server a "next change" never
    // comes, so the effect function simply never fires (#2811).
    if (effectFn && !options?.defer) apply((ssrSource ? (comp.value ?? result) : result) as T);
  } catch (err) {
    if (err instanceof NotReadyError) {
      // A pending read must never throw through the middle of the render —
      // that forces the surrounding Loading boundary to rebuild its whole
      // subtree on every settle, re-creating the async work each time in an
      // infinite discovery loop (#2801). Render effects impact boundaries
      // (they're the client's async notification path), so register the
      // pending source with the stream — holding flush like top-level JSX
      // async — and retry once it settles so the effect function runs with
      // the resolved value. Plain createEffect never impacts boundaries even
      // on the client (it runs the reactivity but doesn't register as an
      // async blocker), so it's swallowed outright.
      if (effectFn && ctx?.async) {
        const source = (err as NotReadyError).source as Promise<any>;
        // A client hole is FINAL: blocking the stream on it would hold the
        // response forever. Rethrow so the surrounding render (a Loading
        // discovery pass — the read throws loudly anywhere else) escalates
        // the suspension to the boundary, which hands off to the client.
        if (isClientHole(source)) throw err;
        // The retry runs after another request may have set its own context:
        // run it, and the effect, under this render's (#3972, as the memo's).
        const retry = () => {
          if (comp.disposed) return;
          const prev = sharedConfig.context;
          sharedConfig.context = ctx;
          try {
            resetOwnerForRerun(owner);
            const result = runWithOwner(owner, () =>
              runWithObserver(comp, () => (compute as ComputeFunction<any, T>)(undefined))
            );
            if (!options?.defer) apply(result as T);
          } catch (retryErr) {
            if (retryErr instanceof NotReadyError) {
              const next = (retryErr as NotReadyError).source as Promise<any>;
              // A retry that lands on a client hole can never settle — there
              // is no render on the stack to escalate to, so swallow: the
              // effect simply never fires server-side (the client runs it
              // after hydration), instead of blocking the stream forever.
              if (!isClientHole(next)) ctx.block(next.then(retry, () => {}));
              return;
            }
            // Out-of-band by now — route to the boundary's error handler.
            const handler = getContext(ErrorContext, owner);
            if (handler) handler(retryErr);
            else throw retryErr;
          } finally {
            sharedConfig.context = prev;
          }
        };
        ctx.block(source.then(retry, () => {}));
      }
      return;
    }
    // For real errors, record on the computation and re-throw so a wrapping
    // `createErrorBoundary` / `<Errored>` can catch instead of the error
    // vanishing into the void (#2777).
    comp.error = err;
    comp.errored = true;
    throw err;
  }
}

export function createEffect<const T>(
  compute: ComputeFunction<undefined | NoInfer<T>, T>,
  effect: EffectFunction<NoInfer<T>, T> | EffectBundle<NoInfer<T>, T>,
  options?: EffectOptions
): void {
  serverEffect(compute, undefined, options);
}

export function createRenderEffect<const T>(
  compute: ComputeFunction<undefined | NoInfer<T>, T>,
  effectFn: EffectFunction<NoInfer<T>, T>,
  options?: EffectOptions
): void {
  serverEffect(compute, effectFn, options);
}

/**
 * @deprecated Do not use in new code: `createEffect(compute, effect)` for
 * reactive side effects, `onSettled` for one-time post-render DOM work.
 * Retained only to ease 1.x migration — see the JSDoc in `@solidjs/signals`.
 */
export function createTrackedEffect(
  compute: () => void | (() => void),
  options?: { name?: string }
): void {
  // No-op on the server, and no id: the client's tracked effect is
  // transparent (a leaf that serializes nothing). Its reads are the
  // client's only, so a slot fill running one has edges the server misses.
  if (edgeHooks !== null) edgeHooks.untracked();
}

export function createReaction(
  effectFn: EffectFunction<undefined> | EffectBundle<undefined>,
  options?: EffectOptions
) {
  return (tracking: () => void) => {
    tracking();
  };
}

// === Optimistic ===

export function createOptimistic<T>(): Signal<T | undefined>;
export function createOptimistic<T>(
  value: Exclude<T, Function>,
  options?: SignalOptions<T>
): Signal<T>;
// Commit #0 (loadingValue): never undefined, `prev` is always T — see
// createSignal/createMemo (bare "client" is the structural form there too).
export function createOptimistic<T>(
  fn: ComputeFunction<NoInfer<T>, T>,
  options: ServerSignalOptions<T> & { loadingValue: T }
): Signal<T>;
export function createOptimistic<T>(
  fn: ComputeFunction<undefined | NoInfer<T>, T>,
  options?: ServerSignalOptions<T>
): Signal<T>;
export function createOptimistic<T>(
  first?: T | ComputeFunction<any, any>,
  second?: SignalOptions<any>
): Signal<T | undefined> {
  // Server optimistic writes are NO-OPS. On the client an optimistic write
  // is a mask that reverts when its transition settles; server output
  // represents settled state, so the write's settled value is by definition
  // the authoritative one already held. Landing the write instead (the old
  // aliasing) would serialize the optimistic mask as authoritative state.
  // The updater is not invoked at all — nothing could observe its result.
  // (Broader direction, recorded: server writes may eventually throw under
  // a dev-mode server build; that waits on having one.)
  const [read] =
    typeof first === "function"
      ? ((createSignal as Function)(first, second) as Signal<T | undefined>)
      : ([() => first as T] as unknown as Signal<T | undefined>);
  return [
    read,
    (() => {
      warnServerWrite("optimistic");
      return untrack(read);
    }) as Setter<T | undefined>
  ];
}

// === Store (plain objects, no proxy) ===

function setProperty(state: any, property: PropertyKey, value: any) {
  if (Object.hasOwn(state, property) && state[property] === value) return;
  state[property] = value;
}

export function createStore<T extends object = {}>(
  initialValue: NoFn<T> | Store<NoFn<T>>,
  options?: StoreOptions
): [get: Store<T>, set: StoreSetter<T>];
export function createStore<T extends object = {}>(
  fn: (() => T | Promise<T> | AsyncIterable<T>) & NoArray<T>,
  seed?: null,
  options?: Omit<ServerProjectionOptions, "seedLoadingValue">
): [get: Refreshable<Store<T>>, set: StoreSetter<T>];
export function createStore<T extends object = {}>(
  fn: (draft: T) => void | T | Promise<void | T> | AsyncIterable<void | T>,
  seed: NoFn<T> | Store<NoFn<T>>,
  options?: ServerProjectionOptions
): [get: Refreshable<Store<T>>, set: StoreSetter<T>];
export function createStore<T extends object = {}>(
  first: T | Store<T> | ((store: T) => void | T | Promise<void | T> | AsyncIterable<void | T>),
  second?: T | Store<T> | null,
  third?: ServerProjectionOptions
): [get: Store<T>, set: StoreSetter<T>] {
  if (typeof first === "function") {
    // Forward options: dropping them made ssrSource inert for derived stores —
    // "client" sources ran on the server (#2972) and "server" ones lost their
    // deferStream/serialization hints (#2971).
    // The impl signature stays loose; the public overload above enforces the
    // client/seedLoadingValue pairing, and createProjection re-checks at
    // runtime.
    const store = (createProjection as Function)(first, second, third);
    return [store as Store<T>, storeSetter(store as T)];
  }
  const state = first as T;
  return [(edgeHooks !== null ? edgeHooks.store(state) : state) as Store<T>, storeSetter(state)];
}

/**
 * Parity with the client's `storeSetterNext` as a plain data operation: run
 * the function against the state (draft mutations are literal mutations
 * here), and adopt a returned wrappable replacement into the same root
 * (#3064). No reactivity is implied — server-side writes update data for
 * subsequent reads and serialization only; nothing re-renders.
 */
function storeSetter<T extends object>(state: T): StoreSetter<T> {
  return ((fn: (state: T) => void | T) => {
    warnServerWrite("store");
    const result = fn(state);
    if (result !== undefined && (result as unknown) !== state && isWrappable(result)) {
      replaceState(state, result as T);
    }
  }) as StoreSetter<T>;
}

export function createOptimisticStore<T extends object = {}>(
  initialValue: NoFn<T> | Store<NoFn<T>>,
  options?: StoreOptions
): [get: Store<T>, set: StoreSetter<T>];
export function createOptimisticStore<T extends object = {}>(
  fn: (() => T | Promise<T> | AsyncIterable<T>) & NoArray<T>,
  seed?: null,
  options?: Omit<ServerProjectionOptions, "seedLoadingValue">
): [get: Refreshable<Store<T>>, set: StoreSetter<T>];
export function createOptimisticStore<T extends object = {}>(
  fn: (draft: T) => void | T | Promise<void | T> | AsyncIterable<void | T>,
  seed: NoFn<T> | Store<NoFn<T>>,
  options?: ServerProjectionOptions
): [get: Refreshable<Store<T>>, set: StoreSetter<T>];
export function createOptimisticStore<T extends object = {}>(
  first: T | Store<T> | ((store: T) => void | T | Promise<void | T> | AsyncIterable<void | T>),
  second?: T | Store<T> | null,
  third?: ServerProjectionOptions
): [get: Store<T>, set: StoreSetter<T>] {
  // Same no-op rationale as createOptimistic above: optimistic writes are
  // masks that revert at settle, and server output is settled state. The
  // setter never invokes its function — a draft mutation here would be a
  // literal (permanent) mutation, the opposite of optimistic.
  // An object seed is served as is: not named for dependency edges (the
  // client names no optimistic store; a write to one mounts everything).
  const store =
    typeof first === "function"
      ? ((createStore as Function)(first, second, third) as [Store<T>, StoreSetter<T>])[0]
      : (first as Store<T>);
  return [store, (() => warnServerWrite("optimistic")) as StoreSetter<T>];
}

/**
 * Wraps a store in a Proxy that throws NotReadyError on property and
 * structural reads while the async data is pending. Once markReady() is
 * called, reads pass through to the underlying state.
 */
function createPendingProxy<T extends object>(
  state: T,
  source: PromiseLike<any>
): [proxy: Store<T>, markReady: (frozenState?: T) => void, markError: (error: any) => void] {
  let status: 0 | 1 | 2 = 0;
  let error: any;
  let readTarget: T = state;
  const open = () => {
    if (status > 1) {
      // A derive that landed on a client hole (settleServerAsync's FINAL
      // reclassification, #3659) errors with the tagged NotReady: the same
      // loud-outside-a-boundary rule as the bare client store below.
      if (isClientHole((error as NotReadyError)?.source)) clientHoleRead();
      throw error;
    }
    if (status) return;
    // Bare client store: same loud-outside-a-boundary rule as the memo
    // read path (see clientHoleRead).
    if (source === CLIENT_HOLE) clientHoleRead();
    throw new NotReadyError(source);
  };
  // Every read counts as an async read (see asyncReads), ready or not.
  const gate = () => {
    asyncReads++;
    open();
  };
  const proxy = new Proxy(state, {
    get(obj, key, receiver) {
      gate();
      return Reflect.get(readTarget, key);
    },
    has(obj, key) {
      gate();
      return Reflect.has(obj, key);
    },
    ownKeys(obj) {
      gate();
      return Reflect.ownKeys(obj);
    },
    getOwnPropertyDescriptor(obj, key) {
      gate();
      return Reflect.getOwnPropertyDescriptor(obj, key);
    }
  });
  return [
    proxy as Store<T>,
    (frozen?: T) => {
      if (frozen) readTarget = frozen;
      status = 1;
    },
    (reason: any) => {
      error = reason;
      status = 2;
    }
  ];
}

// === Projection traces (the container tier at the slot border) ===
//
// A projection crossing a serialization boundary ships as its TRACE: an
// async iterable whose first yield is a full state snapshot and whose later
// yields are PatchOp batches — the same continuation protocol hydration
// resume has always used. The registry maps each async projection's
// returned proxy to a subscribe() factory; the serialization layer (the
// projection seroval plugin) tests values against it, which is what lets a
// projection serialize correctly from ANY depth of an argument graph
// instead of crashing seroval's property walk on a pending proxy's reads.
//
// Sync projections never register: with no async source nothing can re-run
// them inside a response (server render is pure — change enters only
// through async), so they are constants and serialize as the plain data
// they hold.
export interface ProjectionTrace {
  /** An independent consumer: snapshot at subscribe, then every batch after. */
  subscribe(): AsyncIterable<any>;
  /** Whether the projection's root is an array — the consumer's seed shape. */
  array: boolean;
}

const projectionTraces = new WeakMap<object, ProjectionTrace>();

/**
 * The trace for a projection proxy, or `undefined` for anything that isn't
 * an async projection (including plain stores and settled sync projections
 * — both are constants within a response and serialize as plain data).
 *
 * @internal — consumed by the serialization layer (@solidjs/web).
 */
export function getProjectionTrace(value: unknown): ProjectionTrace | undefined {
  return typeof value === "object" && value !== null ? projectionTraces.get(value) : undefined;
}

// A detached copy of projection state — the root container alone for a
// shallow store (its leaves are raw references by contract, #3498), the whole
// tree otherwise. Twin of the client's `cloneState` (store/next/projection.ts).
function cloneState<T extends object>(v: T, shallow?: boolean): T {
  return shallow
    ? Array.isArray(v)
      ? (v.slice() as T)
      : { ...v }
    : (cloneValue(v, new Map()) as T);
}

function cloneValue(value: unknown, seen: Map<object, unknown>): unknown {
  if (typeof value !== "object" || value === null) return value;
  if (seen.has(value)) return seen.get(value);
  let source: unknown = value;
  // The hydration codec refuses most class instances, so a class's own
  // `toJSON` form is what crosses; Date and URL it encodes itself.
  if (
    "toJSON" in value &&
    typeof value.toJSON === "function" &&
    !(value instanceof Date || value instanceof URL)
  )
    source = value.toJSON();
  if (typeof source !== "object" || source === null) return source;
  if (Array.isArray(source)) {
    const copy: unknown[] = new Array(source.length);
    seen.set(value, copy);
    for (let i = 0; i < source.length; i++) {
      const child = cloneValue(source[i], seen);
      copy[i] = isCodecData(child) ? child : null;
    }
    return copy;
  }
  if (isWrappable(source as unknown)) {
    const copy: Record<string, unknown> = {};
    seen.set(value, copy);
    for (const key of Object.keys(source)) {
      const child = cloneValue((source as Record<string, unknown>)[key], seen);
      if (!isCodecData(child)) continue;
      // Assigning `__proto__` would set the prototype; defining every key costs 3x.
      if (key !== "__proto__") copy[key] = child;
      else
        Object.defineProperty(copy, key, {
          value: child,
          writable: true,
          enumerable: true,
          configurable: true
        });
    }
    return copy;
  }
  // Mutable built-ins are copied too: a later draft write must not reach this snapshot.
  if (source instanceof Map) {
    const copy = new Map<unknown, unknown>();
    seen.set(value, copy);
    for (const [key, entry] of source) {
      const child = cloneValue(entry, seen);
      if (isCodecData(key) && isCodecData(child)) copy.set(cloneValue(key, seen), child);
    }
    return copy;
  }
  if (source instanceof Set) {
    const copy = new Set<unknown>();
    seen.set(value, copy);
    for (const entry of source) if (isCodecData(entry)) copy.add(cloneValue(entry, seen));
    return copy;
  }
  const copy =
    source instanceof Date ? new Date(source) : source instanceof URL ? new URL(source) : source;
  seen.set(value, copy);
  return copy;
}

// The codec rejects the whole snapshot over one function or symbol.
function isCodecData(value: unknown): boolean {
  return typeof value !== "function" && typeof value !== "symbol";
}

// Settles-once projections (promise-driven retry, thenable derives, hybrid
// iterables): the trace is one snapshot after settlement, then done — the
// border analogue of "reads pass through once markReady runs". A rejection
// propagates through the iterable so the consumer's read errors rather
// than hanging.
function registerSettledTrace(
  pending: object,
  ready: Promise<any>,
  state: object,
  shallow?: boolean
) {
  projectionTraces.set(pending, {
    array: Array.isArray(state),
    subscribe: async function* () {
      await ready;
      yield cloneState(state, shallow);
    }
  });
}

/**
 * A replacement value returned/yielded by a projection derive is an
 * authoritative snapshot, not a merge patch (client parity: the projection
 * commit reconciles with replace semantics): keys absent from the
 * replacement are deleted rather than retained from the seed or a previous
 * yield (#2948). When `target` is the patch-recording draft, the deletes
 * and sets both join the emitted batch.
 */
function replaceState<T extends object>(target: T, next: T): void {
  if (Array.isArray(target) && Array.isArray(next)) {
    // `delete` on an index leaves a hole without shrinking `length`, so
    // arrays need explicit truncation rather than the key-diff below.
    for (let i = 0; i < next.length; i++) target[i] = next[i];
    target.length = next.length;
    return;
  }
  for (const key of Object.keys(target)) {
    if (!(key in (next as object))) delete (target as any)[key];
  }
  Object.assign(target, next);
}

export function createProjection<T extends object = {}>(
  fn: (() => T | Promise<T> | AsyncIterable<T>) & NoArray<T>,
  seed?: null,
  options?: Omit<ServerProjectionOptions, "seedLoadingValue">
): Refreshable<Store<T>>;
export function createProjection<T extends object = {}>(
  fn: (draft: T) => void | T | Promise<void | T> | AsyncIterable<void | T>,
  seed: NoFn<T> | Store<NoFn<T>>,
  options?: ServerProjectionOptions
): Refreshable<Store<T>>;
export function createProjection<T extends object = {}>(
  fn: (draft: T) => void | T | Promise<void | T> | AsyncIterable<void | T>,
  seed?: T | null,
  options?: ServerProjectionOptions
): Store<T> {
  const ctx = sharedConfig.context;
  // Dependency edges: a projection's readers are not tracked (store
  // reads report nothing), so the signals its compute reads are WIDE.
  if (ctx && edgeHooks !== null) fn = edgeHooks.projection(ctx, fn);
  const owner = createOwner();
  // The projection's own owner, read at creation — never a swapped hole scope.
  const id = ownerId(owner);
  // Slot memory (#3068), the projection flavor of the memo slots above
  // (#3003): retry loops converge by re-running creation scopes, and an
  // async projection can NEVER be ready at creation-scope read time (a
  // generator's first yield / a promise's resolution is at least a microtask
  // away). Without memory, a body-time property read of the pending proxy
  // threw NotReady, the retry re-ran the scope, and this function allocated
  // a fresh generator + deferred + serialized promise per pass — the read
  // could never succeed and the flush loop pinned the process (0 bytes,
  // 100% CPU, unbounded blockingPromises growth). Owner ids are stable
  // across re-runs (ssrScope zeroes the hole's child counter per attempt —
  // the hydration id contract), so a re-created projection at a known slot
  // returns the SAME proxy: pending passes join the in-flight instance —
  // one generator, one trace, one serialized channel — and post-settle
  // passes read through it synchronously. Only async shapes record (the
  // four pending-proxy returns below); sync derives re-run like any other
  // sync code in a retried scope.
  const slotId = ctx && id;
  const slots: Record<string, Store<T>> | undefined = slotId
    ? ((ctx as any)[PROJECTION_SLOTS] ||= Object.create(null))
    : undefined;
  let disposed = false;
  let disposalStamp = 0;
  // On the creation context, not `owner` — retry resets `owner` (#2900).
  // A joining pass re-arms disposal (#5602); the stamp keeps a discarded
  // pass's cleanup from retiring an instance a later pass now owns.
  const rearmDisposal = (derive: typeof fn) => {
    const stamp = ++disposalStamp;
    fn = derive;
    disposed = false;
    onCleanup(() => {
      if (stamp === disposalStamp) disposed = true;
    });
  };
  if (slots && slots[slotId!]) {
    rejoinProjection.get(slots[slotId!])?.(fn);
    return slots[slotId!];
  }
  const recordSlot = (proxy: Store<T>) => {
    if (slots) {
      slots[slotId!] = proxy;
      rejoinProjection.set(proxy, rearmDisposal);
    }
    return proxy;
  };
  // Seedless: the root starts as an empty record (the client's base too).
  // The seed itself, not a `createStore` over it: a projection's state is
  // not a plain store (no dependency-edge name; the client names none).
  const state = (seed || {}) as T;

  if (options?.ssrSource === "client") {
    // seedLoadingValue = declared commit #0: the seed renders. Bare = the
    // structural form: reads suspend as a FINAL hole (see CLIENT_HOLE) and
    // the nearest <Loading> boundary hands the position to the client.
    if (options.seedLoadingValue === true) return state;
    return createPendingProxy(state, CLIENT_HOLE)[0];
  }

  rearmDisposal(fn);

  const ssrSource = options?.ssrSource;
  const useProxy = ssrSource !== "hybrid";
  // The render scope this projection reads in, judged from its own owner
  // (a stream arriving through a promise is classified in a continuation
  // with no owner current) — the same rule `processResult` applies to memos.
  const scopeOwner = owner as unknown as SSROwner;
  const serializes = !!(ctx?.async && !getContext(NoHydrateContext) && id);
  // The frame-scope pump (Stage 8 B5): in a server-owned frame render with a
  // binding ledger listening (`ctx.commit`), an async-iterable projection
  // pumps like a memo — every yield lands in `state`, commits, and holds the
  // response — so bindings reading the store stay live. Not on a LIVE
  // component's document render (first value there; the standing render is
  // the client's connection), and not where the trace serializes (the
  // hydration channel is that face's continuation).
  const pumps = !serializes && pumpsInScope(ctx, scopeOwner);
  // Effective mode for a standing source, the memo's rule: declared hybrid,
  // or any source under a live component's document render, or a branded
  // live source wherever the server is the consumer — EXCEPT the frame pump,
  // where staying connected is the stream face working as intended.
  const usesHybrid = (source: AsyncIterable<unknown>) =>
    ssrSource === "hybrid" ||
    inLiveServerComponentScope(scopeOwner) ||
    (!!(source as any)[LIVE_SOURCE] && !pumps);
  const patches: PatchOp[] = [];
  const draft = useProxy
    ? createDeepProxy(state as any, patches, [], options?.shallow)
    : (state as any as T);
  // The pump's stop — armed while a frame pump runs; disposal (the response
  // teardown reaching this owner) closes the source FROM the disposal, not
  // at its next pull: a standing source parks `next()` until the world
  // moves (see pumpIterator).
  let stopPump: (() => void) | undefined;
  onCleanup(() => stopPump?.());
  // Runs a frame pump over `step` (resolves `true` when the source is done)
  // under a response hold; `close` ends the source on disposal.
  const framePump = (step: () => Promise<boolean>, close: () => void) => {
    const releaseHold = openPumpHold(ctx, owner, () => !disposed);
    const release = () => {
      stopPump = undefined;
      releaseHold();
    };
    stopPump = () => {
      close();
      release();
    };
    const loop = () => {
      if (disposed) return stopPump?.();
      step().then(done => {
        if (disposed) return stopPump?.();
        if (done) return release();
        (ctx as any).commit();
        loop();
      }, release);
    };
    loop();
  };
  // A pump over an iterable that arrived through a promise (an async
  // function returning a generator, or the NotReady retry re-running the
  // derive): its first value settles the read like a resolution, and the
  // rest pumps once that value has landed (`pendingPump`, fired by the
  // settle below — the pump must not race the first value's apply).
  let pendingPump: (() => void) | undefined;
  const takeFirst = (source: AsyncIterable<void | T>, pumpRest: boolean) => {
    // Before the first value lands: holes minted from here on may read
    // what this pump keeps moving.
    if (pumpRest) ctx?.unsettled?.();
    return Promise.resolve().then(() => {
      const iter = source[Symbol.asyncIterator]();
      return Promise.resolve(iter.next()).then((first: IteratorResult<void | T>) => {
        if (first.done) return undefined;
        if (pumpRest) {
          pendingPump = () =>
            framePump(
              () =>
                iter.next().then((r: IteratorResult<void | T>) => {
                  if (r.done) return true;
                  if (r.value !== undefined && r.value !== draft) {
                    replaceState(draft, r.value as T);
                  }
                  patches.length = 0;
                  return false;
                }),
              () => closeAsyncIterator(iter)
            );
        } else closeAsyncIterator(iter);
        return first.value;
      });
    });
  };
  const normalizeAsync = (value: any) =>
    Promise.resolve(value).then(value =>
      // A bounded Promise→AsyncIterable on the document face needs the
      // projection patch-trace protocol; one-shot hybrid/live sources take
      // their first value here, and the frame pump takes the first value
      // and pumps the rest.
      typeof value?.[Symbol.asyncIterator] !== "function"
        ? value
        : usesHybrid(value)
          ? takeFirst(value, false)
          : pumps
            ? takeFirst(value, true)
            : value
    );
  // A resolution landing: adopt a returned replacement, open the reads —
  // at the LIVE state under the frame pump (every yield after this one
  // advances what bindings read; no hydration claim exists there) — and
  // start the pump the first value left pending.
  const settleWith =
    (markReady: (frozen?: T) => void) =>
    (value: void | T): T => {
      if (value !== undefined && value !== state && value !== draft) {
        replaceState(state, value as T);
      }
      markReady(pumps ? state : undefined);
      if (pendingPump) {
        const start = pendingPump;
        pendingPump = undefined;
        start();
      }
      return state as T;
    };
  // seedLoadingValue = commit #0: reads never throw, they serve a frozen copy
  // of the seed for the whole response (first-value lock — `state` still
  // advances underneath for patch/serialization correctness, the landing is
  // the client's to apply). Applied by immediately marking each pending
  // proxy ready, retargeted at the frozen seed. The copy is taken NOW, before
  // the derive runs: commit #0 is the seed alone — pre-await draft writes are
  // uncommitted work like every other mid-flight state, not part of the
  // declared first paint (#2988 ruling; the client's shadow draft enforces
  // the same line, and hydration claims against the plain seed).
  const seedLoading = !!options?.seedLoadingValue;
  const frozenSeed = seedLoading ? cloneState(state, options?.shallow) : undefined;
  // Under the frame pump a seeded read follows the live state once the
  // landing applies, so the seed served until then is a value a later
  // commit replaces.
  if (seedLoading && pumps) ctx?.unsettled?.();

  // Under the creating render's context: a re-derive after a pending source
  // settles runs after another request may have set its own (#3972, as the
  // memo's `run`).
  const runProjection = () => {
    resetOwnerForRerun(owner);
    const prev = sharedConfig.context;
    sharedConfig.context = ctx;
    try {
      return runWithOwner(owner, () => fn(draft));
    } finally {
      sharedConfig.context = prev;
    }
  };
  let result: void | T | Promise<void | T> | AsyncIterable<void | T>;
  try {
    result = runProjection();
    // Synchronous: fn either mutated state directly (void) or returned a new
    // value. Adopted here, a pending store it returns (`() => rows`) takes
    // the NotReady retry below like a derive that read it (#5097).
    if (
      result !== undefined &&
      result !== state &&
      result !== draft &&
      !isThenable(result) &&
      typeof (result as any)[Symbol.asyncIterator] !== "function"
    )
      replaceState(state, result as T);
  } catch (error) {
    if (!(error instanceof NotReadyError)) throw error;
    // The derive read a client hole synchronously: FINAL at discovery, the
    // structural form of a bare client projection (#3659) — no deferred to
    // retry, no channel to serialize; the nearest <Loading> boundary hands
    // the position to the client at once. (A hole reached asynchronously —
    // after an await, or on a retry — lands in settleServerAsync's FINAL
    // reclassification instead.)
    if ((error.source as any)?.$clientHole === true) {
      return createPendingProxy(state, CLIENT_HOLE)[0];
    }

    const deferred = createDeferredPromise<T>();
    const [pending, markReady, markError] = createPendingProxy(state, deferred.promise);
    if (seedLoading) markReady(frozenSeed);
    // Sync derives that only waited on a pending source must not serialize:
    // on the client they run live against their hydrated source (#5146).
    // Serialize only when commit #0 was served as seed, or when retry yields
    // its own async result (Promise / AsyncIterable).
    let serialized = false;
    const serializeOnce = () => {
      if (serializes && !serialized) {
        serialized = true;
        ctx.serialize(id, deferred.promise, options?.deferStream);
      }
    };
    if (seedLoading) serializeOnce();
    settleServerAsync<void | T, T>(
      Promise.reject(error),
      () => {
        const res = runProjection();
        if (isThenable(res) || typeof (res as any)?.[Symbol.asyncIterator] === "function") {
          serializeOnce();
        }
        return normalizeAsync(res);
      },
      deferred,
      settleWith(markReady),
      markError,
      () => disposed
    );
    registerSettledTrace(pending, deferred.promise, state, options?.shallow);
    return recordSlot(pending);
  }

  // Async iterable (generator)
  const iteratorFn = (result as any)?.[Symbol.asyncIterator];
  if (typeof iteratorFn === "function") {
    if (usesHybrid(result as AsyncIterable<void | T>)) {
      let currentResult = result;
      const deferred = createDeferredPromise<T>();
      const [pending, markReady, markError] = createPendingProxy(state, deferred.promise);
      if (seedLoading) markReady(frozenSeed);
      const runFirst = () => {
        const source = currentResult ?? runProjection();
        currentResult = undefined;
        return takeFirst(source as AsyncIterable<void | T>, false);
      };
      settleServerAsync(
        runFirst(),
        runFirst,
        deferred,
        settleWith(markReady),
        markError,
        () => disposed
      );
      registerSettledTrace(pending, deferred.promise, state, options?.shallow);
      if (serializes) ctx.serialize(id, deferred.promise, options?.deferStream);
      return recordSlot(pending);
    } else {
      // Full streaming: eagerly start first iteration. Tapped wrapper replays
      // first value as full state snapshot, then yields patch batches.
      let currentResult = result;
      let iter: AsyncIterator<void | T>;
      let firstResult: IteratorResult<void | T> | undefined;
      const deferred = createDeferredPromise<void>();
      const [pending, markReady, markError] = createPendingProxy(state, deferred.promise);
      if (seedLoading) markReady(frozenSeed);
      const runFirst = () => {
        const source = currentResult ?? runProjection();
        currentResult = undefined;
        const nextIterator = (source as any)?.[Symbol.asyncIterator];
        if (typeof nextIterator !== "function") {
          throw new Error("Expected async iterator while retrying server createProjection");
        }
        iter = nextIterator.call(source);
        return iter.next().then((value: IteratorResult<void | T>) => {
          firstResult = value;
          return Promise.resolve();
        });
      };

      settleServerAsync(
        runFirst(),
        runFirst,
        deferred,
        () => {
          patches.length = 0;
          const resolved = firstResult;
          if (
            resolved &&
            !resolved.done &&
            resolved.value !== undefined &&
            resolved.value !== draft
          ) {
            replaceState(state, resolved.value as T);
          }
          // Lock SSR-visible state at V1: subsequent generator mutations update
          // `state` (for draft/patch correctness) but reads go through the frozen
          // copy. With seedLoadingValue the lock already sits at commit #0 — the
          // seed — so V1 must NOT retarget it (undefined keeps the read target).
          // Under the frame pump there is no hydration claim to lock for:
          // reads follow the LIVE state, which every pumped yield advances.
          markReady(pumps ? state : seedLoading ? undefined : cloneState(state, options?.shallow));
          return undefined;
        },
        markError,
        () => disposed
      );

      // The trace: snapshot-then-patch-batches, MULTI-consumer. The source
      // iterator is single-pull, but two independent consumers legitimately
      // want the same trace — the hydration resume channel (below) and any
      // slot-border crossing (a projection passed to a server component's
      // slot serializes as its trace; see getProjectionTrace). So one shared
      // pump drives `iter`, appending each drained batch to a log, and every
      // subscriber replays the log from its own cursor. A subscriber's first
      // yield is a snapshot of `state` captured at a STABLE point (no next()
      // in flight — an async generator can mutate the draft across interior
      // awaits, and a snapshot taken mid-execution would double-apply the
      // undrained writes when their batch lands, duplicating array inserts),
      // with its cursor at the log's end: state already contains every
      // logged batch, so replay starts strictly after the snapshot.
      const log: PatchOp[][] = [];
      let logDone = false;
      let logError: any;
      let pumping: Promise<void> | null = null;
      let consumers = 0;
      const pump = () =>
        (pumping ??= iter.next().then(
          (r: IteratorResult<void | T>) => {
            pumping = null;
            if (disposed || r.done) {
              logDone = true;
              if (!r.done) closeAsyncIterator(iter);
              return;
            }
            // Apply the replacement through the patch-recording draft BEFORE
            // draining: its sets/deletes must ride in THIS batch, not sit
            // unsent behind an already-emitted empty one (#2948).
            if (r.value !== undefined && r.value !== draft) {
              replaceState(draft, r.value as T);
            }
            log.push(patches.splice(0));
          },
          (error: any) => {
            pumping = null;
            logDone = true;
            logError = error;
          }
        ));
      const subscribe = async function* (): AsyncGenerator<T | PatchOp[]> {
        await deferred.promise;
        if (firstResult?.done) return;
        // A stable point is one with no UNDRAINED writes: `state` then equals
        // the log applied in full, and a snapshot taken here cannot double-
        // apply anything a later batch carries. An in-flight next() whose
        // generator has not written yet is stable too — under the frame
        // pump (below) a pull is always in flight, parked on a standing
        // source, and waiting for it would hold the snapshot until the
        // world moved.
        while (pumping && patches.length) await pumping;
        // Stable point (sync block): `patches` is drained and `state` equals
        // the log applied in full.
        let cursor = log.length;
        consumers++;
        try {
          yield cloneState(state, options?.shallow);
          while (true) {
            if (cursor < log.length) {
              yield log[cursor++];
              continue;
            }
            if (logDone) {
              if (logError) throw logError;
              return;
            }
            await pump();
          }
        } finally {
          // A consumer cancelling early (response teardown) releases its
          // hold; the LAST cancellation closes the source so generator
          // finally-blocks run. Traces are response-scoped, so nobody can
          // subscribe meaningfully after every consumer is gone.
          if (--consumers === 0 && !logDone) closeAsyncIterator(iter);
        }
      };
      projectionTraces.set(pending, { subscribe, array: Array.isArray(state) });

      if (serializes) {
        ctx.serialize(id, subscribe(), options?.deferStream);
      } else if (pumps) {
        ctx?.unsettled?.();
        // The frame pump (see `pumps`): drive the SHARED pump — a slot-border
        // trace subscriber may be pulling the same iterator — so the source
        // has one consumer; each batch applied is a commit. With no
        // subscriber the log has no reader (a subscriber starts at the
        // log's end), so it is kept empty rather than growing for the life
        // of a standing render.
        deferred.promise.then(
          () => {
            if (disposed || firstResult?.done) return;
            framePump(
              () =>
                pump().then(() => {
                  if (consumers === 0) log.length = 0;
                  return logDone;
                }),
              () => {
                if (!logDone) closeAsyncIterator(iter);
              }
            );
          },
          () => {}
        );
      }
      return recordSlot(pending);
    }
  }

  if (isThenable<T>(result)) {
    const deferred = createDeferredPromise<T>();
    const [pending, markReady, markError] = createPendingProxy(state, deferred.promise);
    if (seedLoading) markReady(frozenSeed);
    settleServerAsync(
      normalizeAsync(result),
      () => normalizeAsync(runProjection()),
      deferred,
      settleWith(markReady),
      markError,
      () => disposed
    );
    registerSettledTrace(pending, deferred.promise, state, options?.shallow);
    if (serializes) ctx.serialize(id, deferred.promise, options?.deferStream);
    return recordSlot(pending);
  }

  return state;
}

/**
 * Server `reconcile`: writes `value`'s keys into the given state in place and
 * returns nothing, like the client transform (#5379).
 */
export function reconcile<T extends U, U extends object>(value: T): (state: U) => void {
  return state => {
    if (!isWrappable(state) || !isWrappable(value)) return;
    const targetKeys = Object.keys(value) as (keyof T)[];
    const previousKeys = Object.keys(state) as (keyof T)[];
    for (let i = 0, len = targetKeys.length; i < len; i++) {
      const key = targetKeys[i];
      setProperty(state, key, value[key]);
    }
    for (let i = 0, len = previousKeys.length; i < len; i++) {
      const key = previousKeys[i];
      if (!Object.hasOwn(value, key)) delete (state as any)[key];
    }
    if (Array.isArray(state) && Array.isArray(value)) setProperty(state, "length", value.length);
  };
}

export function deep<T extends object>(store: Store<T>): Store<T> {
  return store;
}

function proxySource(read: Accessor<any>) {
  return new Proxy({} as any, {
    get(_, property, receiver) {
      if (property === $PROXY) return receiver;
      const source = read() || {};
      return source[property];
    },
    has(_, property) {
      if (property === $PROXY) return true;
      return property in (read() || {});
    },
    ownKeys() {
      return Object.keys(read() || {});
    },
    getOwnPropertyDescriptor(_, property) {
      const source = Object(read() || {});
      if (!Object.hasOwn(source, property) && !(property in source)) return undefined;
      return {
        configurable: true,
        enumerable: true,
        get() {
          return (read() || {})[property];
        }
      };
    }
  });
}

export function merge<T extends unknown[]>(...sources: T): Merge<T> {
  for (let i = 0; i < sources.length; i++) {
    if (typeof sources[i] === "function") {
      sources[i] = proxySource(createMemo(sources[i] as () => any)) as T[number];
    }
  }
  return signalMerge(...sources) as Merge<T>;
}

// === Array mapping ===

export function mapArray<T, U>(
  list: Accessor<readonly T[] | undefined | null | false>,
  mapFn: (v: T, i: Accessor<number>) => U,
  options?: { keyed?: true; fallback?: Accessor<any> }
): () => U[];
export function mapArray<T, U>(
  list: Accessor<readonly T[] | undefined | null | false>,
  mapFn: (v: Accessor<T>, i: number) => U,
  options: { keyed: false; fallback?: Accessor<any> }
): () => U[];
export function mapArray<T, U>(
  list: Accessor<readonly T[] | undefined | null | false>,
  mapFn: (v: Accessor<T>, i: Accessor<number>) => U,
  options: { keyed: (item: T) => any; fallback?: Accessor<any> }
): () => U[];
export function mapArray<T, U>(
  list: Accessor<readonly T[] | undefined | null | false>,
  mapFn:
    | ((v: T, i: Accessor<number>) => U)
    | ((v: Accessor<T>, i: number) => U)
    | ((v: Accessor<T>, i: Accessor<number>) => U),
  options: { keyed?: boolean | ((item: T) => any); fallback?: Accessor<any> } = {}
): () => U[] {
  const indexes = mapFn.length > 1;
  // SSR-only optimization: rows reuse the memo owner — no per-row owner
  // allocation, no per-row linked-list link, no per-row dispose walk.
  //
  // Per-row id parity with the client is preserved by *mutating* the memo
  // owner's `id` and resetting `_childCount` for each iteration. Any nested
  // `createOwner` (compiler-emitted memos, providers, boundaries) under the
  // row sees the synthetic row id as its parent prefix — the exact id the
  // client produces from its real per-row owner. After the loop, the memo
  // owner is restored and `_childCount` is advanced so siblings after `<For>`
  // pick up the right next id.
  //
  // Safe because:
  //  * `mapFn` runs once per render — never re-runs in isolation. Any sync
  //    `NotReadyError` propagates up through this `sync: true` createMemo
  //    (which doesn't latch) and the engine reruns the whole `mapArray` with
  //    fresh state.
  //  * Async retries always live in their own nested owners (compiler-emitted
  //    sync memos, `_$memo()`, boundaries). Their ids and captured state are
  //    snapshotted at owner-creation time, so restoring `parent.id` afterwards
  //    doesn't disturb them.
  // Slot layout mirrors the client exactly: the row id space is a real owner
  // at child slot 0 (the client's internal row owner) and the memo sits at
  // slot 1 (the client's computed node). The `list` getter is evaluated
  // inside the memo — where the client evaluates it — because getters are
  // allocation-capable: a compiled conditional prop creates a condition memo
  // per evaluation (#2976). Evaluating it in the row id space would both
  // misplace that allocation and shift the row base by one.
  const rowOwner = createOwner() as unknown as SSROwner;
  // Rows kept across live-hole sweeps (#4056). A markup hole that re-emits
  // (a live response, a standing source) re-evaluates its whole value on
  // every commit, and without this every row re-ran `mapFn` each time — a
  // list's render cost paid per write. During a sweep a row whose item at
  // the same index is unchanged reuses the row it rendered on the previous
  // sweep. Unchanged is deep equality with a copy of the item taken when the
  // row rendered — a live source usually hands back a fresh snapshot, and a
  // server store may edit the same object in place. A row reused must also
  // have read no async source while rendering (an async memo or projection,
  // or a memo derived from one: see asyncReads), since only those change
  // between sweeps; such a row renders again every sweep. This is the
  // client's rule at row grain: a row is kept while its item is, and what
  // else it read re-runs it. Sweeps
  // only: a sweep's evaluation is mint-suppressed and owner-free (the engine's
  // impurity gate closes any hole that creates owners), so a row from one
  // sweep carries no markers or bindings that another could duplicate. The
  // first render and its retries never read or fill the cache, so their
  // ids and minting are exactly as before.
  let kept: { items: unknown[]; rows: U[]; pure: boolean[] } | null = null;
  const read = createMemo(
    () => {
      const items = list();
      const s: U[] = [];
      const live = (sharedConfig.context as any)?.liveHoles;
      const sweeping = !!(live && live.sweeping);
      const prev = sweeping ? kept : null;
      const snaps: unknown[] = [];
      const pure: boolean[] = [];
      // Reset per pass so retries re-synthesize row/fallback ids from 0,
      // like the client's fresh row owners on its first successful pass.
      rowOwner._childCount = 0;
      // Edges: the rows' plain-signal counts restart with each pass (a row's
      // id moving on restarts its own; nothing in the row loop itself).
      if (edgeHooks !== null) edgeHooks.reset(rowOwner);
      if (items && items.length) {
        runWithOwner(rowOwner as unknown as Owner, () => {
          // Own owner, not a swapped hole scope: a row's holes swap it only
          // inside `mapFn`, and restore before the next iteration.
          const origId = ownerId(rowOwner);
          try {
            for (let i = 0, len = items.length; i < len; i++) {
              if (
                prev &&
                i < prev.items.length &&
                prev.pure[i] &&
                sameItem(prev.items[i], items[i])
              ) {
                s.push(prev.rows[i]);
                snaps.push(prev.items[i]);
                pure.push(true);
                continue;
              }
              const reads = asyncReads;
              if (origId !== undefined) {
                rowOwner.id = formatChildId(origId, i);
              }
              rowOwner._childCount = 0;
              s.push(
                options.keyed === false
                  ? (mapFn as (v: Accessor<T>, i: number) => U)(() => items[i], i)
                  : typeof options.keyed === "function"
                    ? indexes
                      ? (mapFn as (v: Accessor<T>, i: Accessor<number>) => U)(
                          () => items[i],
                          () => i
                        )
                      : (mapFn as (v: Accessor<T>) => U)(() => items[i])
                    : indexes
                      ? (mapFn as (v: T, i: Accessor<number>) => U)(items[i], () => i)
                      : (mapFn as (v: T) => U)(items[i])
              );
              if (sweeping) {
                snaps.push(copyItem(items[i], 0));
                pure.push(asyncReads === reads);
              }
            }
          } finally {
            rowOwner.id = origId;
            rowOwner._childCount = items.length;
          }
        });
      } else if (options.fallback) {
        const fo = runWithOwner(rowOwner as unknown as Owner, () => createOwner());
        s.push(runWithOwner(fo, () => options.fallback!()) as U);
      }
      kept = sweeping && items && items.length ? { items: snaps, rows: s, pure } : null;
      // In a live render the rows are tagged as rows: a live hole whose
      // value this is marks each row, so a sweep can send only the rows
      // that changed (#4064).
      if (live && items && items.length) (s as any).$rows = true;
      return s;
    },
    { sync: true }
  );
  return read;
}

// A sweep's row reuse test (see mapArray): `a` is the copy `copyItem` took
// when the row rendered, `b` the item now; deep equality over plain objects
// and arrays. Past the depth limit (or a cycle) the copy holds NOT_COPIED,
// which equals nothing, so the row renders again.
const NOT_COPIED = {};
const COPY_DEPTH = 8;
function copyItem(v: any, depth: number): unknown {
  if (!v || typeof v !== "object") return v;
  if (depth > COPY_DEPTH) return NOT_COPIED;
  if (Array.isArray(v)) return v.map(x => copyItem(x, depth + 1));
  const proto = Object.getPrototypeOf(v);
  // Class instances (a Date, a Map) are not copied: the row renders again.
  if (proto !== Object.prototype && proto !== null) return NOT_COPIED;
  const out: Record<string, unknown> = {};
  for (const k in v) out[k] = copyItem(v[k], depth + 1);
  return out;
}
function sameItem(a: any, b: any): boolean {
  if (a === b) return a !== NOT_COPIED;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  if (a === NOT_COPIED || Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a);
  if (ka.length !== Object.keys(b).length) return false;
  for (const k of ka) if (!(k in b) || !sameItem(a[k], b[k])) return false;
  return true;
}

export function repeat<T>(
  count: Accessor<number>,
  mapFn: (i: number) => T,
  options: { fallback?: Accessor<any>; from?: Accessor<number | undefined> } = {}
): () => T[] {
  // See mapArray — same row-owner-at-slot-0 / memo-at-slot-1 layout so the
  // `count`/`from` getters evaluate where the client's computed node
  // evaluates them (#2976).
  const rowOwner = createOwner() as unknown as SSROwner;
  const read = createMemo(
    () => {
      const len = count();
      const offset = options.from?.() || 0;
      rowOwner._childCount = 0;
      if (edgeHooks !== null) edgeHooks.reset(rowOwner);
      if (!(len > 0)) {
        if (!options.fallback) return [];
        const fo = runWithOwner(rowOwner as unknown as Owner, () => createOwner());
        return [runWithOwner(fo, () => options.fallback!()) as T];
      }
      const out: T[] = new Array(len);
      runWithOwner(rowOwner as unknown as Owner, () => {
        const origId = ownerId(rowOwner);
        try {
          for (let i = 0; i < len; i++) {
            if (origId !== undefined) {
              rowOwner.id = formatChildId(origId, i);
            }
            rowOwner._childCount = 0;
            out[i] = mapFn(i + offset);
          }
        } finally {
          rowOwner.id = origId;
          rowOwner._childCount = len;
        }
      });
      // Rows in a live render, as mapArray tags them (#4064): a sweep sends
      // only the rows that changed, by index.
      if ((sharedConfig.context as any)?.liveHoles) (out as any).$rows = true;
      return out;
    },
    { sync: true }
  );
  return read;
}

// === Boundary primitives ===

/**
 * The error handler a boundary installs for its subtree. Called with the
 * error alone it routes it (an `<Errored>` renders its fallback and throws;
 * a `<Loading>` channels it). Called with `outcome: true` it is asked for
 * the SERVER's rendered outcome for a post-flush failure inside a server
 * component (frames-rulings 3.3 — the position shows what the server
 * rendered, never a blank): the nearest server `<Errored>` answers with
 * its fallback as markup; a `<Loading>` passes the question up; a handler
 * that belongs to no server `<Errored>` answers `undefined` — the error
 * escapes the component. Outside a server component `outcome` is the
 * asking `<Loading>`'s id, and an `<Errored>` answers only when that
 * Loading is all of its content (#4287).
 * Called with `ESCALATE` it is handed a failure that surfaced after the
 * render passed this boundary (no pull of it on the stack), to meet if it
 * still can: it answers `true` once the failure is met (see `ESCALATE`).
 */
export type BoundaryErrorHandler = (
  err: any,
  outcome?: true | string | typeof ESCALATE
) => BoundaryOutcome;
/**
 * A rendered outcome; a function where it is still resolving (see
 * renderOutcome); `true` where an escalated failure was met.
 */
export type BoundaryOutcome =
  | string
  | (() => Promise<string | undefined>)
  | true
  | undefined
  | void;

/**
 * The escalation mode of a boundary error handler (#4316): a failure that
 * surfaced after the render passed the boundaries above it — a `<Loading>`
 * fragment failing while parked in an enclosing pending fragment, or an
 * `<Errored>` fallback failing while the server waits for it. Each handler
 * meets it if its region can still change, else passes it up: a `<Loading>`
 * whose fragment is still pending fails it (as a failure in its own pass
 * does); an `<Errored>` whose markup sits raw in such a fragment, or in the
 * shell the renderer still holds (a fallback finished as it renders only),
 * draws its fallback there
 * (`FragmentContainer.region`, `ShellContainer.region`), or, still pending
 * itself, on its next pull. A boundary whose subtree is already discarded
 * absorbs it. Answered `undefined` from the root: nothing could meet it. Not part
 * of the public API (the server entry does not export it).
 */
export const ESCALATE: unique symbol = Symbol("escalate") as any;

/**
 * A pending `<Loading>` fragment, as the `<Errored>` boundaries rendered
 * raw into it see it: still `open` until it settles, and taking a
 * descendant `<Errored>`'s fallback (`to`, possibly still resolving) in
 * place of its markup (`from`) when it does. Failing that — the markup is
 * not found, or the fallback never finishes — the fragment fails with `err`.
 * @internal
 */
export type FragmentContainer = {
  id: string;
  open: boolean;
  region(from: string, to: string | (() => Promise<string | undefined>), err: any): void;
};
/**
 * The shell as the `<Errored>` boundaries rendered into it see it, while the
 * renderer still holds it (`open`, until it is handed to the sink): an
 * `<Errored>` whose finished markup it `has` takes its finished fallback in
 * place of that markup (`region`), as in a pending `<Loading>` fragment.
 * It `has` only markup with a place of its own: carrying a hydration key or
 * a `<Loading>` placeholder, and found once.
 * `drop` releases what the subtree under an owner id left pending — its
 * fragments, its serialized values, its head registrations — once its
 * markup is out of the page (`region` drops the replaced content's) or was
 * never put in it (a fallback rendered and not drawn); with `rerun`, only
 * the head registrations, for a subtree about to render again at the same
 * ids. Never waits: a fallback not finished when it renders is not drawn
 * here.
 * @internal
 */
export type ShellContainer = {
  open: boolean;
  /** How many failures the render's `<Errored>` boundaries have contained. */
  readonly contained: number;
  has(from: string): boolean;
  region(from: string, to: string, scope: string | undefined): void;
  drop(scope: string, rerun?: boolean): void;
};
const containers = /* @__PURE__ */ new WeakMap<object, FragmentContainer>();
/** @internal A registered `<Loading>`'s content owner and its fragment. */
export function setFragmentContainer(owner: Owner, container: FragmentContainer | null): void {
  container ? containers.set(owner, container) : containers.delete(owner);
}
/**
 * @internal The fragment `owner`'s markup is rendered into: the nearest
 * registered `<Loading>` above it, while still open (`null` once settled —
 * the markup is out). With `any`, any open one above it: a fragment
 * settling there is parked in it.
 */
export function fragmentContainer(owner: Owner | null, any?: boolean): FragmentContainer | null {
  for (let n = owner as unknown as SSROwner | null; n; n = n._parent) {
    const c = containers.get(n);
    if (c && (c.open || !any)) return c.open ? c : null;
  }
  return null;
}

/**
 * Convergence budget of a boundary's resume loop: each pass should retire at
 * least one async slot, so passes are bounded by the slot count in any
 * converging render — real trees sit far below this. Shared by the
 * `<Loading>` resume loop (hydration.ts) and an `<Errored>` outcome's wait
 * for its fallback (renderOutcome).
 * @internal
 */
export const MAX_RESUME_PASSES = 10000;

const ErrorContext: Context<BoundaryErrorHandler | null> = {
  id: Symbol("ErrorContext"),
  defaultValue: null
};

export { ErrorContext };

// --- Reveal SSR coordination ---
// Lives here (not flow.ts, where the Reveal plumbing consumes it) so both
// boundary implementations can sever it without circular imports.

export type ServerRevealGroup = {
  id: string;
  /**
   * Register a child fragment (Loading) or composite child (inner Reveal).
   * Returns `collapseFallback` (hide fallback visually, used for collapsed-sequential
   * tail) and `held` (stash `revealFragments` swaps until the parent releases us).
   * `held` only applies when the caller is a nested Reveal — Loadings ignore it.
   *
   * `onReveal` (a Loading's, observe tier): called when the group issues the
   * swap for `key` — its `revealFragments` — so the boundary record can say
   * how long the finished content was held. Synchronous from `onResolved`
   * when the order lets the child reveal live; later otherwise.
   */
  register(
    key: string,
    options?: { onActivate?: () => void; onReveal?: () => void }
  ): { collapseFallback: boolean; held: boolean };
  /** Called by a child when its subtree is fully resolved, which also implies minimal readiness. */
  onResolved(key: string): void;
  /**
   * Called by a nested Reveal when it becomes "minimally resolved" under its own
   * order (together: fully resolved; sequential: first registered fragment resolved;
   * natural: any fragment resolved). Loadings don't fire this — their `onResolved`
   * implies minimal readiness at the same time.
   */
  onMinimallyResolved?(key: string): void;
};

export const RevealGroupContext: Context<ServerRevealGroup | null> = {
  id: Symbol("RevealGroupContext"),
  defaultValue: null
};

export function runWithBoundaryErrorContext<T>(
  owner: Owner,
  render: () => T,
  onError: (
    err: any,
    parentHandler: BoundaryErrorHandler | null,
    outcome?: true | string | typeof ESCALATE
  ) => BoundaryOutcome,
  context?: NonNullable<typeof sharedConfig.context>,
  boundaryId?: string
): T {
  const prevCtx = sharedConfig.context;
  const prevBoundary = context?._currentBoundaryId;
  const prevLoadingPhase = context?._loadingPhase;
  if (context) {
    sharedConfig.context = context;
    if (boundaryId !== undefined) {
      context._currentBoundaryId = boundaryId;
      // Marks a Loading discovery pass — the only render phase with a
      // retryable NotReady catch. Only this call sets it (regions and lazy
      // module attribution assign `_currentBoundaryId` directly, without any
      // catch), so consumers that need to escalate a NotReady into a
      // suspension (the head registry's readiness probe) gate on this flag
      // via `sharedConfig.context` rather than on `_currentBoundaryId`.
      // Unlike `_currentBoundaryId` (an accessor on the base context over a
      // shared tracking slot), this is an own property on the boundary's
      // buffered context, so it scopes to this subtree automatically.
      context._loadingPhase = true;
    }
  }
  // The owner swap `runWithOwner` would do, inlined: one handler frame for
  // the owner, the context and the boundary slot together (see
  // `runWithOwner` on why a `finally` is one raise too many on the NotReady
  // unwind), and no closure for the render.
  const prevOwner = currentOwner;
  currentOwner = owner as unknown as SSROwner;
  const parentHandler = getContext(ErrorContext);
  setContext(ErrorContext, (err, outcome) => onError(err, parentHandler, outcome));
  let result: T;
  try {
    result = render();
  } catch (error) {
    currentOwner = prevOwner;
    if (context) {
      if (boundaryId !== undefined) {
        context._currentBoundaryId = prevBoundary;
        context._loadingPhase = prevLoadingPhase;
      }
      sharedConfig.context = prevCtx;
    }
    stampThrower(error, owner);
    throw error;
  }
  currentOwner = prevOwner;
  if (context) {
    if (boundaryId !== undefined) {
      context._currentBoundaryId = prevBoundary;
      context._loadingPhase = prevLoadingPhase;
    }
    sharedConfig.context = prevCtx;
  }
  return result;
}

export { NoHydrateContext };

// --- What a render failure looks like from the client ------------------------
//
// A plain thrown value reaching the client verbatim ships its `message`,
// `cause` and every own property — a driver error's failing query,
// connection string, bound params — to anyone who can trigger the throw.
// The server-function wire has sanitized that since #3113/#3116
// (`sanitizeServerError`); the SSR roads did not (#3468): an <Errored>
// serializing the error it caught so the client hydrates the same fallback,
// a rejected async source serialized into the stream, a <Loading> fragment
// rejecting its `_fr` promise, a frame stream's error chunk. A `"use server"`
// function called in-process during SSR never touches dispatch, so the
// production page load leaked exactly what its RPC wire withholds.
//
// One policy for every road, applied where the value is about to be
// rendered or serialized FOR the client — never to what the server keeps:
// the observe tier's findings and records carry the original beside it.
//
//  - The dev/prod line is the build variant, `IS_DEV` — `server.dev.js`
//    behind the `development` condition keeps fidelity; the prod and observe
//    artifacts sanitize — the same gate every dev check in this entry uses,
//    so a harness that runs the entry from source is uniformly the dev tier
//    (the server-function wire's `sanitizeServerError` reads its literal
//    strictly instead, because that entry's raw source is a plausible
//    runtime; this one's is not, and the artifact specs pin the replace).
//  - A value branded with `markSafeError` (`Symbol.for("solid.SafeError")`,
//    registered so this needs nothing from `@solidjs/web`) is intentional
//    client-facing content and passes through.
//  - One verdict per original PER SCOPE: the same error reaches this through
//    several roads (the boundary's catch, the channel it rejected, a Loading
//    re-pull recurring the throw), and every road hands the client the same
//    value. The scope is the request (#4125): an error object outlives the
//    request it was first met in (a module-level constant, a cached
//    rejection), and another request meeting it is another failure to hear
//    and another wire to decide — never the first request's answer. Within
//    the verdict the hook hears each `kind` once: a direct server-function
//    call's throw that a boundary then contains is the function failing AND
//    the render falling back, two things a monitor counts, while the wire
//    stays the first answer given.
//
// THE SERVER ERROR HOOK (sentry-integration-plan C6, #3468 part 3). The
// prod tier has no `OBSERVE`, so everything the runtime HANDLES — a
// fallback rendered, a fragment rejected and re-rendered by the client, a
// server-function throw sanitized — was invisible to a production error
// monitor; only the failure that fails the request reached `onError`. The
// hook is the prod-tier seam for both reporting and mapping: called ONCE
// per error object per kind per request (per render outside any request —
// see `verdictOf`), at first sight, with where the failure was met; its
// return, when not `undefined`, is the wire value — the author's intent,
// like a `wrapInvocation` mapping, not second-guessed. Two tiers, as
// `wrapInvocation` has: ambient (`configureServerErrors` in `@solidjs/web`,
// parked on `globalThis` under a registered symbol so a bundled build and an
// instrumented `--import`ed copy share it) and per request
// (`renderToStream(code, { onError })`, the server-function handler's
// option). The per-request hook is always passed by the caller, from the
// render or request the failure belongs to — a boundary's `errorPolicy` off
// the context it was created under, the renderer's own option — never read
// off the module-global `sharedConfig.context`: that is whichever render
// touched it last, so an async failure would reach another request's hook.
// Prod-tier code throughout: no `OBSERVE`, no finding text.
const SAFE_ERROR = Symbol.for("solid.SafeError");
const SERVER_ERRORS = Symbol.for("solid-js/server/errors");
const REQUEST_CONTEXT = Symbol.for("solid.RequestContext");
const GENERIC_SERVER_ERROR_MESSAGE = "Internal Server Error";

/** Where a failure was met, as the hook hears it (the `event` is added at the call). */
export interface ServerErrorSite {
  kind: "render" | "server-function" | "request";
  handling: "fallback" | "client" | "failed" | "serialize" | "thrown" | "channel";
  boundary?: string;
  /**
   * Where the error was THROWN: component labels root-first up the owner
   * chain it escaped (the observe and dev builds label owners). The
   * boundary's chain when the thrower is unknown.
   */
  ownerPath?: string[];
  /** Where it was MET: the labels up the chain of the boundary named by `boundary`. */
  boundaryPath?: string[];
  functionId?: string;
  direct?: boolean;
  /** The request event, when the caller has it in hand; else read from the request scope. */
  event?: unknown;
}
export type ServerErrorHook = (error: unknown, context: ServerErrorSite) => unknown | void;

/**
 * The verdict on one error object in one scope: the kinds the hook has heard
 * it as, the wire value once decided, and the owner it was thrown under.
 */
interface Verdict {
  heard?: { [kind: string]: true };
  decided?: boolean;
  /** The wire is a hook's answer (not the default policy's), which a later kind keeps. */
  mapped?: boolean;
  wire?: unknown;
  recorded?: boolean;
  thrower?: Owner;
}
/** Scope → error object → verdict. */
const verdicts = new WeakMap<object, WeakMap<object, Verdict>>();
const isObject = (value: unknown): value is object =>
  value !== null && (typeof value === "object" || typeof value === "function");
/**
 * The verdict on `value` within `scope`, the scope the failure belongs to —
 * never process-wide, which would silence every later request that meets
 * the same object. The callers pass the render's `_errorScope` when they
 * have it in hand (the request event the render started under, else an
 * object of its own), else the request event the site names or the request
 * scope holds, else nothing: no request, no render — nothing to dedupe
 * within, so every sight is heard (a fresh verdict, kept by nobody; so is a
 * non-object's). An event counts by its `request`, which the derived event
 * a direct SSR-time server-function call runs under shares with the render
 * that made it.
 */
const verdictOf = (value: unknown, scope: any): Verdict => {
  if (!isObject(value) || !scope) return {};
  let inScope = verdicts.get((scope = scope.request || scope));
  if (!inScope) verdicts.set(scope, (inScope = new WeakMap()));
  let verdict = inScope.get(value);
  if (!verdict) inScope.set(value, (verdict = {}));
  return verdict;
};

/** The ambient hook (`configureServerErrors`), read off the registered slot. */
function ambientServerErrorHook(): ServerErrorHook | undefined {
  return (globalThis as { [SERVER_ERRORS]?: { hook?: ServerErrorHook } })[SERVER_ERRORS]?.hook;
}
/** The request in scope, read the way `getRequestEvent()` reads it — the registered request store. */
function currentRequestEvent(): unknown {
  return (globalThis as { [REQUEST_CONTEXT]?: { getStore?(): unknown } })[
    REQUEST_CONTEXT
  ]?.getStore?.();
}

/**
 * Tells the server error hook about `value` — once per error object per
 * `site.kind` per scope (`verdictOf`), at first sight — and returns
 * `{ mapped: true, value }` when the hook (now or on an earlier sight in
 * that scope) gave a wire value, `{ mapped: false }` otherwise. The first
 * value given stays the wire: a later kind is heard, not re-decided. A
 * `kind: "request"` failure is the catch-all, heard only when no other kind
 * was (`reportRequestFailure` on a render's own throw adds nothing).
 * `hook` is the hook of the render or request the failure belongs to (a
 * render's `onError`, the server-function handler's), `undefined` when it
 * has none or the failure belongs to none — the ambient registration then
 * answers alone. A throwing hook is reported on the console and treated as
 * having said nothing. `ownerPath` is filled from `subject` when the site
 * did not name it. `scope` is the render's (`_errorScope`), when the caller
 * has one.
 * @internal
 */
export function reportServerError(
  value: unknown,
  site: ServerErrorSite,
  subject?: DiagnosticSubject | null,
  hook?: ServerErrorHook,
  scope?: object
): { mapped: boolean; value?: unknown } {
  const event = site.event || currentRequestEvent();
  const verdict = verdictOf(value, scope || event);
  const heard = verdict.heard || (verdict.heard = {});
  if (site.kind === "request" ? Object.keys(heard).length : heard[site.kind]) {
    return verdict.decided ? { mapped: true, value: verdict.wire } : { mapped: false };
  }
  heard[site.kind] = true;
  // A new kind's sight: the wire is a hook's earlier answer, when it gave one.
  const answer = () => (verdict.mapped ? { mapped: true, value: verdict.wire } : { mapped: false });
  const target = hook ?? ambientServerErrorHook();
  if (target === undefined) return answer();
  const context: ServerErrorSite = { ...site };
  const boundary = subject ? ownerLabels(subject) : undefined;
  if (context.ownerPath === undefined) {
    const thrower = verdict.thrower;
    const path = (thrower !== undefined ? ownerLabels(thrower) : undefined) ?? boundary;
    if (path !== undefined) context.ownerPath = path;
  }
  if (context.boundaryPath === undefined && boundary !== undefined) context.boundaryPath = boundary;
  if (event) context.event = event;
  let mapped: unknown;
  try {
    mapped = target(value, context);
  } catch (hookError) {
    console.error(hookError);
    return answer();
  }
  // A request that fails has no wire: the hook's return is ignored there,
  // and does not bind the roads a later sight of the same error may take.
  if (mapped === undefined || site.handling === "failed" || verdict.mapped) return answer();
  verdict.decided = verdict.mapped = true;
  verdict.wire = mapped;
  return { mapped: true, value: mapped };
}

/**
 * Component labels up an owner chain, root first — the server owner's own
 * fields (`_parent` + `_name`), the same walk the core's `OBSERVE.ownerPath`
 * makes over these owners. Server signals do not register an owner, so a
 * signal subject answers `undefined` here where the client hops to its
 * registering owner.
 */
function ownerLabels(subject: DiagnosticSubject): string[] | undefined {
  if (!("_parent" in subject)) return undefined;
  const path: string[] = [];
  for (let owner: any = subject; owner; owner = owner._parent) {
    const name = owner._name;
    if (typeof name === "string" && name.length) path.push(name);
  }
  return path.length ? path.reverse() : undefined;
}

/**
 * The value the client may see in place of `value`, a render failure about
 * to be rendered into a fallback or serialized. With a `site` this is the
 * failure's containment point: the hook hears of it first (see
 * `reportServerError`) and its mapping, if any, is the answer. Otherwise —
 * and for the roads that carry the value without meeting it (a channel's
 * rejection, a live hole's message) — the default: `value` itself in the dev
 * build or when branded safe, else one generic `Error` per original. The
 * verdict is cached per original per scope (`verdictOf`), so every road
 * hands the client the same value. Outside dev a replacement is recorded
 * once as `SERVER_ERROR_SANITIZED` (observe/dev) with `data.source: "ssr"`, the
 * original in `data.error` — advisory (`info`): the failure itself is the
 * `SSR_RENDER_ERROR_CONTAINED` finding's, and this is the record of what
 * the wire carried instead.
 * `subject` locates it (the boundary's owner; `null` from a funnel); `hook`
 * and `scope` are the owning render's, as `reportServerError` takes them.
 * @internal
 */
export function ssrSanitizeError(
  value: unknown,
  subject?: DiagnosticSubject | null,
  site?: ServerErrorSite,
  hook?: ServerErrorHook,
  scope?: object
): unknown {
  const verdict = verdictOf(value, scope || (site && site.event) || currentRequestEvent());
  if (site !== undefined) {
    const report = reportServerError(value, site, subject, hook, scope);
    if (report.mapped) return record(value, report.value, verdict, subject);
  }
  if (verdict.decided) return verdict.wire;
  const wire =
    IS_DEV || (isObject(value) && (value as any)[SAFE_ERROR])
      ? value
      : new Error(GENERIC_SERVER_ERROR_MESSAGE);
  verdict.decided = true;
  verdict.wire = wire;
  return record(value, wire, verdict, subject);
}

/** The advisory record of a replacement, once per original. */
function record(
  value: unknown,
  wire: unknown,
  verdict: Verdict,
  subject: DiagnosticSubject | null | undefined
): unknown {
  if (wire === value || verdict.recorded) return wire;
  verdict.recorded = true;
  if (IS_OBSERVE)
    emitFinding(
      {
        code: "SERVER_ERROR_SANITIZED",
        kind: "ssr",
        severity: "info",
        message: `[SERVER_ERROR_SANITIZED] Render error replaced before reaching the client: ${errorText(value)}`,
        data: { source: "ssr", error: value, wire }
      },
      subject === undefined ? getOwner() : subject
    );
  return wire;
}

export function createErrorBoundary<T, U>(
  fn: () => T,
  fallback: (error: Accessor<unknown>, reset: () => void) => U
): Accessor<T | U> {
  const ctx = sharedConfig.context;
  const parent = getOwner();
  const owner = createOwner();
  // Boundaries sever reveal-group coordination for their subtree (see
  // ssrLoadingBoundary): an Errored-wrapped Loading must not delay the
  // ancestor group's release (#2872).
  setContext(RevealGroupContext, null, owner);
  const outputOwner = ctx ? createOwner() : undefined;
  // Partial template from a pass that went async. A retry pull must resume
  // these surviving holes (their owners and any async computations created
  // inside the boundary stay alive) rather than dispose and re-run the
  // children — re-running would recreate the async work from scratch, which
  // is pending again on every pass and can never settle (#2809 SSR loop).
  let pending: { t: string[]; h: Function[]; p: Promise<any>[] } | undefined;
  // The content's last resolved markup (see renderOutcome).
  let shown: any;
  // The client boundary is two computeds under `owner`: one runs `fn`, the
  // next flattens its result. A zero-arg function `fn` hands back — a nested
  // boundary's accessor, a function child — is unwrapped inside that second
  // computed, so what it renders takes ids under `owner`'s second child.
  // (A nested <Errored>'s `fallback={() => ...}` thunk used to be one such
  // function; Errored now calls it inside its own output scope.) Resolving
  // inline under `owner` gave that content `owner`'s next child id instead,
  // one level up from the client's, and a server-rendered fallback hydrated
  // dead (#3414). Mirror the second computed as a virtual scope (ssrScope's
  // technique): `owner` keeps its identity — retry wraps capture the owner
  // and read this pull's error handler off it — and only its id counter is
  // rewritten for the duration of the resolve. A retry pull resumes the
  // surviving holes in the same scope, the counter continuing where the
  // discovery pass left it.
  const idOwner = owner as unknown as SSROwner;
  let resolveId: string | undefined;
  let resolveCount = 0;
  const resolveIn = <R>(run: () => R): R => {
    if (resolveId === undefined) return run();
    const prevId = ownerId(idOwner);
    const prevCount = idOwner._childCount;
    idOwner.id = resolveId;
    idOwner._childCount = resolveCount;
    try {
      return run();
    } finally {
      resolveCount = idOwner._childCount;
      idOwner.id = prevId;
      idOwner._childCount = prevCount;
    }
  };
  const resolve = () => {
    let resolved: any;
    if (pending) resolved = resolveIn(() => ctx!.ssr(pending!.t, ...pending!.h));
    else {
      const value = runWithOwner(createOwner(), fn);
      resolveId = idOwner.id != null ? nextChildIdFor(idOwner, true) : undefined;
      resolveCount = 0;
      // The boundary is an insertion root: its content never passes a
      // compiled `escape` hole, so escape here, as the Loading boundary does
      // (#4116).
      resolved = resolveIn(() => ctx!.resolve(ctx!.escape(value)));
    }
    pending = resolved?.p?.length ? resolved : undefined;
    shown = resolved;
    if (pending) {
      // Propagate the FINAL classification through the aggregate: with a
      // client hole in the set, the combined promise can never settle, and
      // the outer Loading boundary must see the tag to hand off instead of
      // awaiting it (see CLIENT_HOLE).
      const all: any = Promise.all(pending.p);
      // A slot retry can drop this aggregate; the boundary still handles the rejection.
      all.catch(() => {});
      if (pending.p.some(p => (p as any).$clientHole)) all.$clientHole = true;
      if (IS_DEV) {
        // #5428: preserve the latest input start through the aggregate.
        const origins = pending.p.map(p => flightOrigin(p));
        if (origins.every((origin): origin is number => origin !== undefined)) {
          markFlight(all, Math.max(...origins));
        }
      }
      throw new NotReadyError(all);
    }
    return resolved;
  };
  const renderFallback = (err: any, read?: () => void) =>
    ctx
      ? runWithOwner(parent!, () => {
          return runWithOwner(outputOwner!, () =>
            fallback(read ? () => (read(), err) : () => err, () => {})
          );
        })
      : fallback(
          () => err,
          () => {}
        );
  // A children-slot retry re-invokes this accessor after the boundary has
  // already rendered its fallback: a sibling in the same `{props.children}`
  // hole suspended, or the fallback's own async hole did. `disposeOwner`
  // resets `owner` but not `outputOwner`, so a second `renderFallback`
  // continues that owner's child ids while the client renders the fallback
  // once — the server markup's keys never match (#3920). Keep the fallback
  // produced for this request (its ids, its still-pending holes, and the
  // one serialized error) and hand that same value back.
  let fallbackResult: any;
  let fallbackSettled = false;
  // The boundary's own id, read once: an error lands mid-resolve, while
  // `owner.id` is rewritten to the resolve scope's (see `resolveIn`), and the
  // client looks the record up at the boundary id.
  const boundaryId = ownerId(idOwner);
  const serializeError = (err: any) => {
    if (ctx && boundaryId && !runWithOwner(owner, () => getContext(NoHydrateContext))) {
      ctx.serialize(boundaryId, err, undefined, true);
    }
  };
  // The finding (observe/dev): a render error this boundary contained by
  // rendering its fallback — the response completes, the failure is real,
  // and nothing else records it (renderToStream never rejects for it and
  // `onError` never hears it). Once per boundary per failure text: the
  // enclosing Loading re-pulls this accessor on every discovery pass and the
  // same throw recurs each time.
  let reportedFailure: string | undefined;
  const reportContained = (err: any) => {
    if (!IS_OBSERVE) return;
    const text = errorText(err);
    if (reportedFailure === text) return;
    reportedFailure = text;
    emitFinding(
      {
        code: "SSR_RENDER_ERROR_CONTAINED",
        kind: "ssr",
        severity: "error",
        message: `[SSR_RENDER_ERROR_CONTAINED] Render error caught by <Errored>: ${text}`,
        data: {
          handling: "fallback",
          boundary: owner.id,
          boundaryPath: ownerLabels(owner),
          error: err
        }
      },
      // Located where it was THROWN, the boundary that met it in `data`.
      throwerOf(err, ctx && ctx._errorScope) ?? owner
    );
  };
  // The finding first, with the original; then the one value the client may
  // see — rendered into the fallback AND serialized, since the fallback is
  // rendered here with the error and hydrates against the record (a
  // sanitized record under a fallback rendered from the original would
  // mismatch). See `ssrSanitizeError`.
  // `defer`: the outcome path serializes only once it has finished markup to
  // send (`deferredWire`) — a record with no fallback behind it would have
  // the client claim nodes that are not there.
  let deferredWire: { wire: any } | undefined;
  const handleError = (err: any, defer?: boolean) => {
    if (fallbackSettled) return fallbackResult;
    reportContained(err);
    const wire = ssrSanitizeError(
      err,
      owner,
      { kind: "render", handling: "fallback", boundary: boundaryId },
      ctx && ctx.errorPolicy,
      ctx && ctx._errorScope
    );
    if (ctx && ctx.contained) ctx.contained(err, wire);
    if (defer) deferredWire = { wire };
    else serializeError(wire);
    fallbackResult = renderFallback(wire);
    fallbackSettled = true;
    return fallbackResult;
  };
  // The server's rendered OUTCOME for a post-flush failure inside a server
  // component (frames-rulings 3.3, A0 corollary 4 inward; asked through the
  // handler's `outcome` mode by the `<Loading>` whose fragment failed): this
  // boundary's fallback for the error, as finished markup, rendered at the
  // asking boundary's position — this boundary's own subtree is already in
  // the shell, so its fallback replacing the placeholder is the one layout
  // the fragment can express. Only a SERVER `<Errored>` answers — one inside
  // the component's scope, whose ids the client never claims (the scope is
  // hydration-free) and whose record nothing adopts; an `<Errored>` outside
  // the component (the app's, at t = 0 — a client twin) answers nothing, and
  // the error escapes the component as the frame's own error (the outward
  // face). A fallback still resolving (an async hole in it) has no finished
  // markup to answer with and escapes the same way, serializing nothing.
  // Outside a server component (`outcome` is the asking `<Loading>`'s id,
  // #4287) this boundary answers only when that Loading's placeholder is
  // all of its content: the fallback then lands where the client twin draws
  // it, and the error serialized here lets it adopt that markup. Deeper in
  // the content it answers nothing: before the shell is handed to the sink
  // the failure is then handed up (`ESCALATE`) and, the fallback finished as
  // it renders, drawn in the shell in place of this boundary's markup
  // (`drawInShell`); otherwise the client renders the failure fresh.
  // Asked by a `<Loading>` (outside a server component), a fallback still
  // resolving answers with a function instead: called, it waits out the
  // fallback's holes and answers with the finished markup (or `undefined`,
  // a client hole or a failure in it), serializing the error only then
  // (#4306). The wait shares the resume loop's convergence budget: past it
  // the outcome is what is available, the unfinished fallback none. It stops
  // as soon as the render is torn down (#4317).
  // A failure of the fallback itself — a hole that throws while it renders,
  // or rejects while it is waited out — is the next boundary up's, as a
  // fallback's failure is when it renders in the boundary's own pull
  // (#4316): an enclosing `<Errored>` that can draw at the asking position
  // answers for it; otherwise it is a failure of the enclosing content (a
  // pending `<Loading>` around this one fails its fragment), and this
  // boundary answers nothing.
  let answering = false;
  let interceptor = false;
  let pulling = false;
  let torn = false;
  let fallbackFailed = false;
  let disposed: Promise<void> | undefined;
  // This boundary's markup as it went into the enclosing output, where it
  // is finished markup (no hole of it still resolving).
  const markup = (): string | undefined => {
    if (!shown || (shown.h && shown.h.length)) return;
    const t = Array.isArray(shown.t) ? (shown.t.length === 1 ? shown.t[0] : undefined) : shown.t;
    return typeof t === "string" ? t : undefined;
  };
  const renderOutcome = (
    err: any,
    outcome: true | string,
    parentHandler: BoundaryErrorHandler | null
  ): BoundaryOutcome => {
    let t = shown && shown.t;
    if (Array.isArray(t)) t = t[0];
    if (
      !ctx ||
      fallbackFailed ||
      (outcome === true
        ? !inServerComponentScope(owner as unknown as SSROwner)
        : typeof t !== "string" ||
          !t.startsWith(`<template id="pl-${outcome}"`) ||
          !t.endsWith(`<!--pl-${outcome}-->`))
    )
      return undefined;
    return drawFallback(err, outcome, parentHandler);
  };
  // A failure handed up after the render passed this boundary (`ESCALATE`,
  // #4316), met as the boundary's own pull would meet it: the fallback in
  // place of this boundary's markup. Still pending itself, the boundary is
  // pulled again and shows it then; finished, rendered raw into a fragment
  // still pending, the fallback takes its markup's place there (drawn as an
  // outcome is: waited for, its error serialized once it is finished, its
  // own failure the next boundary's); in the shell the renderer still holds
  // (#4287), see `drawInShell`. Already showing the fallback, it absorbs the
  // failure. Otherwise — the markup is out, or its fallback failed — the
  // next boundary up meets it.
  const escalated = (err: any, up: BoundaryErrorHandler | null): BoundaryOutcome => {
    if (ctx && !fallbackFailed) {
      if (fallbackSettled) return true;
      if (pending || pulling) return (handleError(err), true);
      const from = markup();
      if (from !== undefined) {
        const fragment = fragmentContainer(parent);
        if (fragment) {
          const to = drawFallback(err, undefined, up) as
            | string
            | (() => Promise<string | undefined>);
          if (fallbackFailed) return to;
          fragment.region(from, to, err);
          return true;
        }
        const shell = ctx.shell;
        // The shell held and no fragment pending above: not drawn here (its
        // fallback unfinished, its markup not found — not inserted, or with
        // no place of its own), the failure is not an outer boundary's
        // either: this one meets it on the client.
        if (shell && shell.open && !fragmentContainer(parent, true))
          return shellDrawable && shell.has(from) ? drawInShell(err, up, shell, from) : undefined;
      }
    }
    return up ? up(err, ESCALATE) : undefined;
  };
  // A hole of the fallback that throws while it renders reaches the
  // fallback owner's handler first: hold it for `escalate` instead of
  // letting the parent handler route it from here.
  const intercept = (parentHandler: BoundaryErrorHandler | null) => {
    if (parentHandler && !interceptor) {
      interceptor = true;
      setContext(
        ErrorContext,
        (e: any, o?: true | string | typeof ESCALATE) => {
          if (o === undefined && answering) throw e;
          return parentHandler(e, o);
        },
        outputOwner
      );
    }
  };
  // Rendered from a resume loop, where the render context the compiled
  // template reads has long moved past this boundary's: restore it.
  const inCtx = (run: () => any, fail: (e: any) => void) => {
    const prevCtx = sharedConfig.context;
    sharedConfig.context = ctx;
    answering = true;
    try {
      return run();
    } catch (e) {
      if (!(e instanceof NotReadyError)) fail(e);
    } finally {
      answering = false;
      sharedConfig.context = prevCtx;
    }
  };
  // Whether this boundary may still draw in the held shell: not once its
  // fallback rendered unfinished there.
  let shellDrawable = true;
  // The fallback in place of this boundary's finished markup in the shell
  // the renderer still holds (#4287), only when it is finished as it
  // renders: the shell never waits for it. Rendered first with the error's
  // default wire value, the hook not yet told: it hears `fallback` once the
  // fallback is drawn (re-rendered when its mapping changes a value the
  // fallback read), and nothing from here otherwise — the failing
  // `<Loading>` then reports `client`, and what the unfinished fallback
  // started is dropped (`ShellContainer.drop`), never retried. Its own
  // failure is the next boundary's (#4316); met there, so is the content's.
  const drawInShell = (
    err: any,
    up: BoundaryErrorHandler | null,
    shell: ShellContainer,
    from: string
  ): BoundaryOutcome => {
    intercept(up);
    const scope = ownerId(outputOwner!);
    let failed: { e: any } | undefined;
    let read = false;
    let result: any;
    let wire: any;
    let reported = false;
    const render = (value: any): string | undefined => {
      read = false;
      // Its registrations (head tags, assets) are the shell's, not the
      // failing fragment's this runs under.
      const boundary = ctx!._currentBoundaryId;
      ctx!._currentBoundaryId = null;
      let resolved: any;
      try {
        resolved = inCtx(
          () => ctx!.resolve(ctx!.escape((result = renderFallback(value, () => (read = true))))),
          e => (failed = { e })
        );
      } finally {
        ctx!._currentBoundaryId = boundary;
      }
      if (failed || !resolved || (resolved.h && resolved.h.length)) return;
      return Array.isArray(resolved.t) ? resolved.t[0] : resolved.t;
    };
    // `rerun`: rendered again at the same ids, where what the first render
    // started (a `<Loading>` of the fallback's, a serialized value) is
    // joined, not made again: only its head registrations go.
    const undo = (rerun?: boolean) => {
      resetOwnerForRerun(outputOwner!);
      if (scope !== undefined) shell.drop(scope, rerun);
    };
    const report = () => {
      reported = true;
      reportContained(err);
      wire = ssrSanitizeError(
        err,
        owner,
        { kind: "render", handling: "fallback", boundary: boundaryId },
        ctx!.errorPolicy,
        ctx!._errorScope
      );
      if (ctx!.contained) ctx!.contained(err, wire);
    };
    const provisional = ssrSanitizeError(err, owner, undefined, undefined, ctx!._errorScope);
    let to = render(provisional);
    if (to !== undefined) {
      report();
      if (read && wire !== provisional) {
        undo(true);
        to = render(wire);
      }
      if (to !== undefined) {
        shell.region(from, to, boundaryId);
        serializeError(wire);
        fallbackResult = result;
        fallbackSettled = true;
        return true;
      }
    }
    undo();
    if (failed) {
      fallbackFailed = true;
      const met = up ? up(failed.e, ESCALATE) : undefined;
      if (met === true && !reported) report();
      return met;
    }
    shellDrawable = false;
    return undefined;
  };
  // Renders the fallback for `err` as an outcome (`outcome`: the asking
  // position) or in place of this boundary's markup (`undefined`).
  const drawFallback = (
    err: any,
    outcome: true | string | undefined,
    parentHandler: BoundaryErrorHandler | null
  ): BoundaryOutcome => {
    intercept(parentHandler);
    let failed: { e: any } | undefined;
    const inCtxHere = (run: () => any) => inCtx(run, e => (failed = { e }));
    const finish = (resolved: any) => {
      if (!resolved || (resolved.h && resolved.h.length)) return;
      if (deferredWire) (serializeError(deferredWire.wire), (deferredWire = undefined));
      const t = resolved.t;
      return Array.isArray(t) ? t[0] : t;
    };
    // The fallback's failure, the next boundary's: asked to draw at the same
    // position first (an outcome), then handed it as a failure of its
    // content (`ESCALATE`, whose answer is this one's in place of a
    // position's: met or not).
    const escalate = (): BoundaryOutcome => {
      const e = failed!.e;
      fallbackFailed = true;
      deferredWire = undefined;
      if (!parentHandler) return;
      if (outcome !== undefined) {
        const answer = parentHandler(e, outcome);
        if (answer !== undefined) return answer;
      }
      const met = parentHandler(e, ESCALATE);
      if (outcome === undefined) return met;
    };
    let resolved: any = inCtxHere(() => ctx!.resolve(ctx!.escape(handleError(err, true))));
    if (failed) return escalate();
    if (outcome === true || !resolved || !resolved.h || !resolved.h.length) return finish(resolved);
    disposed ||= new Promise<void>(r =>
      runWithOwner(outputOwner!, () => onCleanup(() => ((torn = true), r())))
    );
    return async () => {
      for (let passes = 0; resolved && resolved.p && resolved.p.length; passes++) {
        if (torn || passes >= MAX_RESUME_PASSES || resolved.p.some((p: any) => p.$clientHole))
          return;
        await Promise.race([Promise.all(resolved.p).catch(() => {}), disposed]);
        if (torn) return;
        // Under the fallback's owner, as it rendered: a hole failing now
        // meets the handler a sync throw did.
        resolved = inCtxHere(() =>
          runWithOwner(outputOwner!, () => ctx!.ssr(resolved.t, ...resolved.h))
        );
        if (failed) {
          const answer = escalate();
          return typeof answer === "function"
            ? answer()
            : typeof answer === "string"
              ? answer
              : undefined;
        }
      }
      return finish(resolved);
    };
  };
  // `$lhSkip`: boundary machinery owns this position (see ssrLoadingBoundary)
  // — a live binding over the boundary's output would re-run resolve(),
  // which re-creates owners and re-enters retry plumbing per sweep.
  return Object.assign(
    () => {
      let result: any;
      let handled = false;
      let fallbackThrew: { e: any } | undefined;
      // Already showing the fallback for this request. Re-running would
      // allocate new fallback ids and serialize the error again (#3920).
      if (fallbackSettled) return fallbackResult;
      // Disposing while resuming would tear down the very computations the
      // stashed holes read from (marking them disposed drops their settlement).
      if (ctx && !pending) disposeOwner(owner, false);
      try {
        pulling = true;
        result = ctx
          ? runWithBoundaryErrorContext(owner, resolve, (err, _parent, outcome) => {
              if (err instanceof NotReadyError) throw err;
              if (outcome === ESCALATE) return escalated(err, _parent);
              if (outcome !== undefined) return renderOutcome(err, outcome, _parent);
              handled = true;
              // Kept apart: a failure rendering the fallback is not this
              // boundary's to handle (see the catch).
              try {
                result = handleError(err);
              } catch (e) {
                fallbackThrew = { e };
                throw e;
              }
              throw err;
            })
          : runWithOwner(owner, fn);
        pulling = false;
      } catch (err) {
        pulling = false;
        if (err instanceof NotReadyError) throw err;
        pending = undefined;
        // The fallback failed rendering for the content's error: that
        // failure is the enclosing boundary's, met in its own pull (an outer
        // `<Errored>` draws its fallback; none, and the request fails), as
        // when the fallback below throws. Never a blank in this boundary's
        // place with the failure dropped.
        if (fallbackThrew) throw fallbackThrew.e;
        result = handled ? result : handleError(err);
      }
      return result;
    },
    { $lhSkip: true }
  );
}

export function createLoadingBoundary<T, U>(
  fn: () => T,
  fallback: () => U,
  options?: { on?: () => any }
): Accessor<T | U> {
  // On server, try to run fn. If NotReadyError is thrown, return fallback.
  // Full HydrationContext integration happens in the Loading component wrapper.
  try {
    const result = fn();
    return () => result;
  } catch (err) {
    if (err instanceof NotReadyError) {
      return () => fallback();
    }
    throw err;
  }
}

// === Server Component Scope (context barrier) ===

/**
 * Marker entry present in every context record descended from a
 * server-component render root. Lets `useContext` explain a blocked read
 * instead of surfacing a misleading "no provider" error.
 *
 * @internal
 */
const ServerComponentContext: Context<boolean> = {
  id: Symbol("ServerComponentContext"),
  defaultValue: false
};

/**
 * Marker entry for a LIVE server component's render scope on the document
 * face (RFC 11 §9.5, Server face 3). A `live`-declared component reaches the
 * document render with the brand on its component function; the frame
 * render turns it into this flag, and every async source read in the scope
 * takes the hybrid path — first value into markup, iterator closed, no pump,
 * no hold. The standing render is the CLIENT's: the document completes, and
 * the loop reconnects the frame after hydration. Inherited by nested scopes
 * (a component rendered inside a live one rides its connection).
 *
 * @internal
 */
const LiveServerComponentContext: Context<boolean> = {
  id: Symbol("LiveServerComponentContext"),
  defaultValue: false
};

/**
 * Runs `fn` under a context barrier — the render root of a server
 * component.
 *
 * A server component renders standalone on every response after the first
 * (refetches, mutation regions): there is no surrounding app tree, so app
 * context can never reach it there. At t=0 it renders INLINE in the
 * document tree, where an app-level provider WOULD resolve — a silent
 * divergence where context "works" once and breaks on the next response.
 * The barrier makes t=0 behave like every later render by construction:
 * the scope owner gets a rebuilt context record carrying only the boundary
 * plumbing, so
 *
 *   - `Loading` / `Errored` / reveal-group coordination still crosses (the
 *     back-and-forth between a server component's async content and the
 *     enclosing boundaries at t=0 is intentional — `ErrorContext`,
 *     `RevealGroupContext`, and `NoHydrateContext` are copied through);
 *   - providers rendered INSIDE the server component work normally;
 *   - defaulted contexts read their default (both paths agree);
 *   - default-less contexts throw — `useContext` upgrades the miss to an
 *     error that explains the boundary.
 *
 * The owner is transparent, so hydration-id chains are untouched.
 *
 * @internal
 */
export function runInServerComponentScope<T>(fn: () => T, options?: { live?: boolean }): T {
  const owner = createOwner({ transparent: true }) as unknown as SSROwner;
  const inherited = owner._context;
  const scoped: Record<symbol | string, unknown> = {
    [ServerComponentContext.id]: true
  };
  if (options?.live || inherited[LiveServerComponentContext.id] === true) {
    scoped[LiveServerComponentContext.id] = true;
  }
  if (inherited[ErrorContext.id] !== undefined) {
    scoped[ErrorContext.id] = inherited[ErrorContext.id];
  }
  if (inherited[RevealGroupContext.id] !== undefined) {
    scoped[RevealGroupContext.id] = inherited[RevealGroupContext.id];
  }
  if (inherited[NoHydrateContext.id] !== undefined) {
    scoped[NoHydrateContext.id] = inherited[NoHydrateContext.id];
  }
  owner._context = scoped;
  return runWithOwner(owner as unknown as Owner, fn);
}

/**
 * Whether the current owner is inside a server-component render scope.
 * The live-hole engine's arming gate on the document face: a document
 * render arms `ctx.liveHoles` once (any server component present), but
 * only holes minted INSIDE a component's barrier may mark and bind —
 * plain app content keeps its t=0 latch and its exact bytes. O(1): the
 * barrier writes `ServerComponentContext` into the scope owner's context
 * record and records inherit by spread at owner creation.
 * @internal
 */
export function inServerComponentScope(o: SSROwner | null = currentOwner): boolean {
  return !!o && o._context[ServerComponentContext.id] === true;
}

/**
 * Whether the current owner is inside a LIVE server component's document
 * render (see `LiveServerComponentContext`): async sources take first
 * values here instead of pumping.
 *
 * @internal
 */
export function inLiveServerComponentScope(o: SSROwner | null = currentOwner): boolean {
  return !!o && o._context[LiveServerComponentContext.id] === true;
}

/**
 * Whether an async source read by the memo owning `o` feeds a server-owned
 * frame render's binding ledger — the pump that keeps a standing answer
 * connected and holds the response for it. True in a server component's
 * scope when a ledger is listening (`ctx.commit`), EXCEPT a live
 * component's document render: there the first value is the document's and
 * the rest is the client connection's, so the source takes the hybrid path
 * instead. Judged from the memo's OWNER, not `currentOwner`: a stream that
 * arrives through a promise (an async function returning a generator) is
 * classified in a continuation, where no owner is current.
 */
function pumpsInScope(ctx: any, o: SSROwner | null): boolean {
  return !!ctx?.commit && inServerComponentScope(o) && !inLiveServerComponentScope(o);
}

/**
 * Builds the explanatory error for a context read that missed INSIDE a
 * server-component scope, or returns `null` when the current owner isn't
 * inside one (the caller rethrows its original error). Called by
 * `useContext` only on the failure path — the success path stays a plain
 * record read.
 *
 * @internal
 */
export function serverComponentContextError(context: Context<any>): Error | null {
  const o = currentOwner;
  if (!o || o._context[ServerComponentContext.id] !== true) return null;
  const name = context.id.description;
  return new Error(
    `Context${name ? ` "${name}"` : ""} cannot be read inside a server component. ` +
      "Server components render standalone on refetches and mutations, so app-level " +
      "providers do not cross the boundary. Pass the value as an argument, render the " +
      "provider inside the server component, or read per-request state via getRequestEvent()."
  );
}

export type RevealOrder = "sequential" | "together" | "natural";

export function createRevealOrder<T>(
  fn: () => T,
  _options?: {
    order?: () => RevealOrder;
    collapsed?: () => boolean;
  }
): T {
  const o = createOwner();
  return runWithOwner(o, fn);
}

// === Utilities ===

export function untrack<T>(fn: () => T): T {
  return fn();
}

export function flush() {}

// SSR is pull-based with no scheduler, so there is no halt state to reset.
export function resetErrorHalt() {}

// The client error hook has no server half: a server render's failures
// reach `configureServerErrors` (see @solidjs/web). Stubs so isomorphic
// setup code can call the client registration unguarded.
export interface ClientErrorContext {
  ownerPath?: string[];
}
export type ClientErrorHook = (error: unknown, context: ClientErrorContext) => void;
export interface ClientErrorsConfig {
  onError?: ClientErrorHook;
}
export function configureClientErrors(_config: ClientErrorsConfig): void {}
/** @internal */
export const ROOT_ERROR_HOOK: unique symbol = Symbol.for("solid-js/root-error-hook") as any;

export function resolve<T>(fn: () => T): Promise<T> {
  throw new Error("resolve is not implemented on the server");
}

export function until<T>(fn: () => T, options?: UntilOptions): Promise<T> {
  throw new Error("until is not implemented on the server");
}

export function isPending(fn: () => any): boolean {
  try {
    fn();
    return false;
  } catch (err) {
    if (err instanceof NotReadyError) throw err;
    return false;
  }
}

export function latest<T>(fn: () => T): T {
  return fn();
}

export function refresh<T>(
  target: Refreshable<T>
): Promise<T extends (...args: any) => infer V ? V : T> {
  // No re-ask happens on the server — the target is already quiescent, so
  // the promise resolves immediately with the current state (the accessor's
  // value, or the store node itself), matching the client's early-return
  // paths. An unready read resolves undefined rather than throwing from a
  // write-like call.
  if (typeof target !== "function") return Promise.resolve(target as any);
  try {
    return Promise.resolve((target as any)());
  } catch {
    return Promise.resolve(undefined as any);
  }
}

/** On the server everything is a first load and the server always waits:
 * `createDeferred` is `createMemo` (D-40). */
export const createDeferred: typeof createMemo = createMemo;

export function affects(_target: unknown, _key?: PropertyKey): void {
  return undefined;
}

export function action<T extends (...args: any[]) => any>(fn: T): T {
  return fn;
}

export function onSettled(_callback: () => void | (() => void)): void {
  // No-op on the server, and no id: on the client it is a transparent
  // tracked effect, which takes none.
}

/** No-op on the server: there is no client flush to run after. */
export function onFlush(_callback: () => void): void {}

/** @internal Refs never run on the server; parity with the client entry (#4761). */
export function runRefCallback(fn: () => void): void {
  untrack(fn);
}

/** @internal Handlers are never bound on the server; parity with the client entry (#1742). */
export function strictReadTracked<T>(fn: () => T, _label: string): T {
  return fn();
}

// NoInfer utility type (also re-exported from signals, but define for local use)
type NoInfer<T extends any> = [T][T extends any ? 0 : never];

export function storeIsShallow(_proxy: any): boolean {
  return false;
}
export function storeHasFamily(_proxy: any): boolean {
  return false;
}
export function storeHasOptimisticFamily(_proxy: any): boolean {
  return false;
}
