import { aheadHook, probe, probeHook, readsAhead } from "./lane-hook.js";
import { checkForeignRead, enterCopy, exitCopy } from "./copies.js";
import {
  clearInFlight,
  clearStatus,
  handleAsync,
  notifyStatus,
  parkLoadingWindow,
  releaseFlightTeardown,
  releaseIfSettledUnobserved,
  retryReaches,
  settleErroredDependents,
  settlePendingSource,
  stageError
} from "./async.js";
import {
  $REFRESH,
  CONFIG_AUTO_DISPOSE,
  CONFIG_CHILDREN_FORBIDDEN,
  CONFIG_FRESH_READ,
  CONFIG_HELD,
  CONFIG_KEPT,
  CONFIG_IN_SNAPSHOT_SCOPE,
  CONFIG_INPUTS_PUBLISHED,
  CONFIG_HAS_SNAPSHOT,
  CONFIG_NO_SNAPSHOT,
  CONFIG_PLUMBING,
  CONFIG_WIDE,
  CONFIG_SUPERSEDES,
  CONFIG_SLOT_NODE,
  CONFIG_OWNED_WRITE,
  CONFIG_PROMOTED,
  CONFIG_STAGED,
  CONFIG_HELD_FRAME,
  CONFIG_LAGS,
  CAUGHT_REARMED,
  CONFIG_STAGED_ERROR,
  CONFIG_SYNC,
  CONFIG_TRANSPARENT,
  defaultContext,
  EFFECT_RENDER,
  EFFECT_TRACKED,
  EFFECT_USER,
  NO_SNAPSHOT,
  NOT_PENDING,
  REACTIVE_CHECK,
  REACTIVE_OWNER_READS,
  REACTIVE_DIRTY,
  REACTIVE_DISPOSED,
  REACTIVE_FRAME_READ,
  REACTIVE_IN_HEAP,
  REACTIVE_IN_HEAP_HEIGHT,
  REACTIVE_LAZY,
  REACTIVE_MANUAL_WRITE,
  REACTIVE_MISSED_WAKE,
  REACTIVE_REASK,
  REACTIVE_STAGED_READ,
  REACTIVE_NONE,
  REACTIVE_JOINED,
  REACTIVE_RECOMPUTING_DEPS,
  REACTIVE_RELEASE_AFTER,
  REACTIVE_SNAPSHOT_STALE,
  REACTIVE_ZOMBIE,
  STATUS_ERROR,
  STATUS_NONE,
  STATUS_PENDING,
  STATUS_UNINITIALIZED,
  EVENT_HANDLER_READ,
  type Refreshable,
  NewSet,
  CONFIG_AHEAD,
  CONFIG_FOLLOWS,
  CONFIG_VERDICT,
  CONFIG_COVERED,
  CONFIG_AUTHORITATIVE
} from "./constants.js";
import { NotReadyError } from "./error.js";
import {
  clearDeps,
  deferReleases,
  deferredReleases,
  dormantNodes,
  link,
  trimStaleDeps
} from "./graph.js";
import {
  deleteFromHeap,
  enqueueSub,
  insertIntoHeap,
  insertIntoHeapHeight,
  markHeap,
  markNode,
  liftOwned
} from "./heap.js";
import {
  clearSignals,
  DEV,
  emitDiagnostic,
  asyncTailFlights,
  checkCaughtRead,
  checkPostAwaitRead,
  clearThrownRead,
  forgetThrownRead,
  GRAPH_SIZE_WARN_AT,
  noteFanIn,
  noteThrownRead,
  reportDiagnostic,
  throwPendingUntrackedRead,
  warnStrictReadUntracked
} from "./dev.js";
import { attrHooks } from "./attribution-hooks.js";
import { devTrackHeldPending } from "./invariants.js";
import {
  cleanup,
  disposeChildren,
  inheritId,
  linkChild,
  markDisposal,
  setAncestorEntry
} from "./owner.js";
// Reader-seat shadow: `__TEST__` only (documentation/archive/plans/reader-seat-rebuild.md §3).
import {
  notifyEpoch,
  bumpNotifyEpoch,
  clock,
  deferZombie,
  dirtyQueue,
  flushTransaction,
  globalQueue,
  GlobalQueue,
  heldTrim,
  adopt,
  holdNode,
  insertSubs,
  joinFuture,
  queuePendingNode,
  schedule,
  txOf,
  inEffectCallback,
  effectCallbackEvent,
  effectCallbackOwner,
  setEffectCallback,
  ANY_EVENT,
  passTx,
  joinPassTx,
  staleReader,
  externalUntrackHook,
  freshHook,
  wireExternalSourceHook,
  netHook,
  heldRewrites,
  resolveTx
} from "./scheduler.js";
import type { Transaction } from "./scheduler.js";
import type {
  Computed,
  NodeExtension,
  NodeOptions,
  Owner,
  RawSignal,
  Root,
  Signal
} from "./types.js";

// A tracked effect's heap visit is its empty compute phase, then the user
// queue: routing through the heap orders the run after the commit whatever
// phase the write came from (#3291).
GlobalQueue._update = el => {
  if ((el as any)._type === EFFECT_TRACKED) {
    deleteFromHeap(el, dirtyQueue);
    (el as any)._modified = true;
    globalQueue.enqueue(EFFECT_USER, (el as any)._run);
  }
  // A zombie's fate is the seam's; it runs now only for its lane's re-staging,
  // which shows ahead of any park (#3463).
  else if (el._flags & REACTIVE_ZOMBIE) deferZombie(el);
  // A lane frame member follows mainline writes only: the lane's dirty is
  // cancelled (#3698, #4137). Folded away without the lane engine.
  else if (!(aheadHook && el._config & CONFIG_FOLLOWS && GlobalQueue._lane(el))) recompute(el);
};
GlobalQueue._dispose = disposeChildren;

export const PRIMITIVE_IN_FORBIDDEN_SCOPE_MESSAGE =
  "[PRIMITIVE_IN_FORBIDDEN_SCOPE] Cannot create reactive primitives inside createTrackedEffect or owner-backed onSettled";
export const PRIMITIVE_IN_EFFECT_CALLBACK_MESSAGE =
  "[PRIMITIVE_IN_EFFECT_CALLBACK] Cannot create a memo, effect or root with no owner inside an effect callback. The effect " +
  "phase runs with no ambient owner, so a computation created here belongs to nobody: it is never disposed and never held. " +
  "Create it in the compute (a flow component owns its children), or parent it explicitly with runWithOwner.";
export const PRIMITIVE_IN_REF_CALLBACK_MESSAGE =
  "[PRIMITIVE_IN_EFFECT_CALLBACK] Cannot create a memo, effect or root inside a ref callback. A ref callback runs like " +
  "a render effect's callback; create it in the factory that returns the ref (the component body).";
/** Dev: a computed or root created ownerless in an effect callback is outside
 * every owner and hold. `runWithOwner` there is deliberate and allowed. */
export function assertNotInEffectCallback(): void {
  if (
    inEffectCallback &&
    context === effectCallbackOwner &&
    (effectCallbackEvent === ANY_EVENT || dispatchingEvent() === effectCallbackEvent)
  ) {
    const message = context
      ? PRIMITIVE_IN_REF_CALLBACK_MESSAGE
      : PRIMITIVE_IN_EFFECT_CALLBACK_MESSAGE;
    emitDiagnostic({
      code: "PRIMITIVE_IN_EFFECT_CALLBACK",
      kind: "lifecycle",
      severity: "error",
      message
    });
    throw new Error(message);
  }
}
export const REACTIVE_WRITE_IN_OWNED_SCOPE_SIGNAL_MESSAGE =
  "[REACTIVE_WRITE_IN_OWNED_SCOPE] Writing to reactive state inside an owned scope (component, computation) is not allowed. " +
  "Move the write outside or set the `ownedWrite` option if this is intentional.";
export const REACTIVE_WRITE_IN_OWNED_SCOPE_REFRESH_MESSAGE =
  "[REACTIVE_WRITE_IN_OWNED_SCOPE] Calling refresh() inside an owned scope (component, computation) is not allowed. " +
  "Move the invalidation outside pure computation.";

export let tracking = false;
/** @internal verdict-module glue */
export function setContextInternal(v: Owner | null): void {
  context = v;
}
export let stale = false;
export let context: Owner | null = null;

export let snapshotCaptureActive = false;
export let snapshotSources: Set<any> | null = null;

function ownerInSnapshotScope(owner: Owner | null): boolean {
  while (owner) {
    if (owner._snapshotScope) return true;
    owner = owner._parent;
  }
  return false;
}

export function setSnapshotCapture(active: boolean): void {
  snapshotCaptureActive = active;
  if (active && !snapshotSources) snapshotSources = new NewSet();
}

/** Mark `owner` a snapshot scope: readers created under it serve each
 * source's value from when hydration began and replay at
 * `releaseSnapshotScope`. With `served`, `owner` is a hydrated computed and
 * `served` its server answer: it becomes the node's snapshot if it has none. */
export function markSnapshotScope(owner: Owner, served?: unknown): void {
  if (arguments.length < 2) owner._snapshotScope = true;
  else if (snapshotCaptureActive && (owner as Computed<any>)._x?._snapshotValue === undefined)
    takeSnapshot(owner as Computed<any>, served);
}

export function releaseSnapshotScope(owner: Owner): void {
  owner._snapshotScope = false;
  releaseSubtree(owner);
  schedule();
}

function releaseSubtree(owner: Owner): void {
  let child = owner._firstChild;
  while (child) {
    if (child._snapshotScope) {
      child = child._nextSibling;
      continue;
    }
    if ((child as any)._fn) {
      const comp = child as Computed<any>;
      comp._config &= ~CONFIG_IN_SNAPSHOT_SCOPE;
      if (comp._flags & REACTIVE_SNAPSHOT_STALE) {
        comp._flags &= ~REACTIVE_SNAPSHOT_STALE;
        comp._flags |= REACTIVE_DIRTY;
        if (dirtyQueue._min > comp._height) dirtyQueue._min = comp._height;
        insertIntoHeap(comp, dirtyQueue);
      }
    }
    releaseSubtree(child);
    child = child._nextSibling;
  }
}

export function clearSnapshots(): void {
  if (snapshotSources) {
    for (const source of snapshotSources) {
      // Assign, never `delete`: deleting pushes `_x` to dictionary mode.
      const x = source._x;
      if (x != null) x._snapshotValue = undefined;
    }
    snapshotSources = null;
  }
  snapshotCaptureActive = false;
}

/** A pass whose every source is at its committed value asks the answered
 * question again (F-9). Not one with no committed value. */
function quietReask(el: Computed<any>): boolean {
  if (el._statusFlags & STATUS_UNINITIALIZED) return false;
  for (let d = el._deps; d !== null; d = d._nextDep) {
    const dep = d._dep as Computed<any>;
    if (
      dep._pendingValue !== NOT_PENDING
        ? !isSame(dep, dep._value, dep._pendingValue)
        : (dep as Partial<Computed<any>>)._fn && dep._statusFlags & STATUS_PENDING
    )
      return false;
    if (d === el._depsTail) break;
  }
  return true;
}

/** The running pass reads the screen (F-11): set by `screenPass` only. */
export let ahead = false;
/** The running pass over the screen shows ahead of a lane that cannot show
 * yet: its plain reads are the screen's, its reads ahead the lane's (11-26). */
let displaying = false;
let lastSee: Transaction | null | undefined;
/** The frame whose stagings the running screen pass sees before they show
 * (S-57): undefined none, null this flush's own, else that hold's too. */
let seen: Transaction | null | undefined;
let saw = 0;
/** Passes that read a guess as its hold's work, or that have run over the
 * screen before: they run again over the screen (guesses.ts). */
export const followers: Computed<any>[] = [];
/** The running screen pass is its hold's too (guesses.ts `_lane`). */
let owning = false;
/** The node whose screen pass is running. */
let passing: Computed<any> | null = null;
/** A pass over the screen reads `n`'s staging: it is that pass's own hold's,
 * which the lane never sees (F-11). */
export const aheadOwn = (n: Signal<any>): boolean => ahead && GlobalQueue._mine(n, passing!);
/** This pass read a newer (staged) value ahead (on its link, verdict.ts). */
function readNewer(c: Computed<any>): boolean {
  for (let d: any = c._deps; d !== null; d = d._nextDep)
    if (d._newer && d._ahead === c._depGen) return true;
  return false;
}
/** A read in a pass over the screen: what the screen shows — or is about to. */
function screenRead(el: any, c: Owner | null): unknown {
  // A node that has not run yet, or sleeps, runs on its first read — here,
  // over the screen, as the pass that reads it does. Before the link: what
  // that pass finds is this reader's to meet at the read, not a notification.
  // (`latest` asks for its newest answer: its frame's pass of it, whichever
  // of this pass's reads came first, D-22.)
  if (el._fn && el._flags & (REACTIVE_LAZY | REACTIVE_DISPOSED))
    probe === 1 ? aheadHook!(4, el) : prepareComputed(el, false);
  if (c && tracking) link(el, c as Computed<any>);
  // A lane's value shows whatever its hold's pass of the node is doing —
  // before its first answer (S-56), over an error it is recovering from (D-41).
  if (el._config & (CONFIG_COVERED | CONFIG_AHEAD)) {
    if (probe) probeHook!(el, c, true);
    const v = GlobalQueue._covered(el, displaying && !probe);
    // Its hold commits another value here: the pass is not the hold's (F-11).
    if (owning && (el._pendingValue === NOT_PENDING || !isSame(el, el._pendingValue, v))) saw |= 2;
    // (64: it reads a guess that differs from what the screen committed.)
    if (!isSame(el, el._value, v)) saw |= probe ? 64 : 192;
    // A reader the pass created follows the lane like the pass itself.
    if (c && c !== passing) GlobalQueue._nested(c as Computed<any>, el);
    return v;
  }
  if (probe) {
    const v = probeHook!(el, c, true);
    if (v !== NOT_PENDING) return v;
  }
  // What the frame it sees has staged — a first answer included — is its value here (S-57).
  if (
    seen !== undefined &&
    el._pendingValue !== NOT_PENDING &&
    !(el._config & CONFIG_STAGED_ERROR) &&
    (!(el._config & CONFIG_HELD) || txOf(el) === seen)
  )
    // (64: a plain write of this flush, a change the screen shows now.)
    return ((saw |= el._config & CONFIG_HELD ? 1 : 65), el._pendingValue);
  if (el._x?._shownError) throw el._x._shownError;
  if (el._fn && el._statusFlags & (STATUS_UNINITIALIZED | STATUS_ERROR))
    throw el._x?._error ?? new NotReadyError(el);
  // A staged value the screen does not show yet (a hold's, or this flush's
  // own frame's): the pass is not its hold's, and a reader no hold has
  // re-derives at that landing (D-9).
  // A staging that nets to it is no change (D-8, #4485).
  if (el._pendingValue !== NOT_PENDING && !nets(el)) {
    const t = el._config & CONFIG_HELD ? txOf(el) : flushTransaction;
    saw |= 2;
    if (t && c && !(c._config & CONFIG_HELD)) staleReader(c as Computed<any>, t);
  }
  return el._value;
}
/** Inside a pass over the screen, `el` wakes as its frame's work. */
export function frameWake(el: Computed<any>): void {
  ahead = false;
  try {
    prepareComputed(el, false);
  } finally {
    ahead = true;
  }
}
/** `el`'s pass over the screen again, as a pass shown ahead of its lane:
 * plain reads of what the lane has not shown are the screen's. */
export function displayPass(el: Computed<any>): unknown {
  displaying = true;
  try {
    return screenPass(el, lastSee);
  } finally {
    displaying = false;
  }
}
/** A pass over the screen is running. */
export const screening = (): boolean => ahead;
/** The children a pass over the screen created are disposed. */
export function dropKids(k: any): void {
  if (k)
    disposeChildren({
      _flags: 0,
      _x: null,
      _firstChild: k._nextSibling,
      _disposal: k._disposal
    } as any);
}
function unmark(o: Owner | null): void {
  for (; o !== null; o = o._nextSibling) {
    (o as any)._flags &= ~REACTIVE_ZOMBIE;
    unmark(o._firstChild);
  }
}
/** The children a pass over the screen created become the children `el`
 * shows: its parked frame while a held pass has its lists, else — or when the
 * pass is its hold's too (`own`) — its own. */
export function showKids(el: Computed<any>, k: any, own?: unknown): void {
  const x = el._x,
    head = k ? k._nextSibling : null;
  if (head) head._prevSibling = null;
  // A staged pass has the node's lists: what it shows is the parked frame.
  if (
    !own &&
    (el._config & CONFIG_STAGED ||
      (x !== null && (x._pendingFirstChild !== null || x._pendingDisposal !== null)))
  ) {
    if (x !== null) disposeChildren(el, false, true);
    if (k) {
      ext(el)._pendingFirstChild = head;
      el._x!._pendingDisposal = k._disposal;
      markDisposal({ _firstChild: head } as any);
    }
  } else {
    if (x !== null) disposeChildren(el, false, true);
    disposeChildren(el);
    if (k) {
      el._firstChild = head;
      el._disposal = k._disposal;
      el._childCount = k._childCount;
    }
  }
}
/** The pass `el` shows is its hold's too: the children it shows are the node's. */
export function ownKids(el: Computed<any>): void {
  const x = el._x;
  if (x !== null && (x._pendingFirstChild !== null || x._pendingDisposal !== null)) {
    disposeChildren(el);
    unmark((el._firstChild = x._pendingFirstChild));
    el._disposal = x._pendingDisposal;
    x._pendingFirstChild = x._pendingDisposal = null;
  }
}
/** `el`'s function run over the screen: every read is served what the screen
 * shows, with `see`'s stagings over it. Its links are kept beside its other
 * pass's (CONFIG_FOLLOWS: no trim), and the children it creates are kept
 * apart from the node's (`kids`: the head's `_prevSibling` is the holder, so
 * its splice lands there). A pass that throws shows nothing new. */
export function screenPass(
  el: Computed<any>,
  see: Transaction | null | undefined,
  own?: boolean
): unknown {
  const prevContext = context,
    prevTracking = tracking,
    first = el._firstChild,
    disposal = el._disposal,
    count = el._childCount,
    joined = el._flags & REACTIVE_JOINED,
    tail = el._depsTail,
    min = dirtyQueue._min;
  // What the pass creates or wakes runs as under the heap at this height:
  // nothing below it is pulled again (F-9: a first read is not a retry).
  dirtyQueue._min = el._height;
  el._firstChild = el._disposal = null;
  el._childCount = 0;
  context = el;
  tracking = ahead = true;
  seen = lastSee = see;
  saw = 0;
  owning = !!own;
  passing = el;
  el._config & CONFIG_FOLLOWS || ((el as any)._cgen = el._depGen);
  el._config |= CONFIG_FOLLOWS;
  // What it creates is not born held (D-1): the pass is the screen's.
  el._flags = (el._flags & ~REACTIVE_JOINED) | REACTIVE_RECOMPUTING_DEPS;
  el._depsTail = null;
  // (Which run's links are whose: graph.ts `trimStaleDeps`.)
  if ((el as any)._sgen !== el._depGen) (el as any)._fgen = el._depGen;
  (el as any)._sgen = ++el._depGen;
  let value: unknown,
    failed = false,
    kids: any = null;
  try {
    value = el._fn(el._value);
  } catch (e) {
    failed = true;
    value = e;
  }
  el._flags = (el._flags & ~REACTIVE_RECOMPUTING_DEPS) | joined;
  // (A pass that read nothing keeps the other pass's links: an empty tail is a disposal's.)
  el._depsTail ??= tail;
  context = prevContext;
  tracking = prevTracking;
  ahead = owning = false;
  passing = null;
  dirtyQueue._min = min;
  // As for any pass: what dirtied the node during its own pass is void (a
  // boundary's output asking for itself again).
  deleteFromHeap(el, dirtyQueue);
  el._flags &= ~(REACTIVE_DIRTY | REACTIVE_CHECK);
  if (el._firstChild !== null || el._disposal !== null) {
    kids = { _nextSibling: el._firstChild, _disposal: el._disposal, _childCount: el._childCount };
    if (kids._nextSibling) kids._nextSibling._prevSibling = kids;
  }
  el._firstChild = first;
  el._disposal = disposal;
  el._childCount = count;
  if (!failed) {
    trimStaleDeps(el);
    return GlobalQueue._show(el, value, saw, kids);
  }
  dropKids(kids);
  // (A wait shows nothing new: what the shown pass read ahead, it still reads, F-9.)
  if (value instanceof NotReadyError)
    for (let d: any = el._deps, g = el._depGen; d !== null; d = d._nextDep)
      (d._ahead === g - 1 && (d._ahead = g), d._pend === g - 1 && (d._pend = g));
  // A wait shows nothing new; an error is the pass's answer (F-12).
  return value instanceof NotReadyError ? undefined : GlobalQueue._show(el, value, saw | 8, null);
}

export function recompute(el: Computed<any>, create: boolean = false): void {
  // Any recompute can clean a marked subscriber: invalidate the skip (§12d).
  bumpNotifyEpoch();
  const isEffect = (el as any)._type;
  let released: Computed<any>[] | undefined;

  // Observe: fired while `_deps` still holds the previous run's links.
  let devChanged = false;
  if (__OBSERVE__) {
    (el as any)._devWindows = 0;
    if (attrHooks !== null) attrHooks.recomputeStart(el, create);
  }
  // An error a pass staged, which this pass replaces.
  const replaced = el._config & CONFIG_STAGED_ERROR;
  let linked: unknown;
  if (!create) {
    deleteFromHeap(el, dirtyQueue);

    if (el._x !== null) {
      el._x._inFlight = null;
      // Supersede kills an iterator flight (#3122).
      releaseFlightTeardown(el);
    }
    // A pass over a held derivation joins its hold (D-1); a node held with nothing
    // staged joins too. Not a render effect or boundary structure: outside its
    // hold's flush the frame publishes mainline (#4283). A frame born into the
    // hold keeps staging (#4010).
    if (el._config & CONFIG_HELD) {
      const tx = txOf(el);
      // Under a blocked lane the frame joins nothing: a lane never holds a sync
      // write (#3460). An answered deferred node's re-pass lags and joins nothing
      // (D-40). A verdict reader born into the hold is its own work (D-25, D-12,
      // #4467). `EFFECT_RENDER << 23` is CONFIG_FRAME.
      // A held pass whose staging nets is no proposal (D-8): it publishes
      // mainline like a frame.
      // Nor a memo that reads ahead, run in another hold's flush: it publishes like a
      // frame, and only a plain read of that hold's values joins it (F-6).
      const pub =
        tx !== flushTransaction &&
        !(el._statusFlags & STATUS_UNINITIALIZED || el._config & CONFIG_HELD_FRAME);
      if (el._config & CONFIG_LAGS) {
      } else if (
        !(
          el._config &
          ((EFFECT_RENDER << 23) | (aheadHook && pub && flushTransaction && CONFIG_FOLLOWS))
        ) &&
        !(pub && nets(el))
      )
        joinPassTx(tx, freshHook?.(el, el._statusFlags & STATUS_UNINITIALIZED));
      else if (pub) {
        // Published mainline, the frame is replaced on the spot and the landing
        // re-derives a held one (#3404). Readers of the superseded staging re-derive
        // even if the value is unchanged (#4378).
        if (el._pendingValue !== NOT_PENDING) insertSubs(el);
        el._pendingValue = NOT_PENDING;
        el._config &= ~CONFIG_HELD;
      }
    }
    // Children of a pass still awaiting its commit were never shown and die now;
    // otherwise they are the frame and park until this pass commits.
    if (isEffect === EFFECT_TRACKED || el._config & CONFIG_STAGED) {
      // Lazy nodes only those children read release at this pass's end unless
      // re-read (#4142). A throwing cleanup is rethrown when the flush ends.
      const prev = deferredReleases;
      deferReleases((released = []));
      disposeChildren(el);
      deferReleases(prev);
    } else if (el._firstChild !== null || el._disposal !== null) parkChildren(el);
    // The pass had sources.
    linked = el._deps !== null;
    if (el._config & CONFIG_STAGED_ERROR) {
      el._pendingValue = NOT_PENDING;
      el._config ^= CONFIG_STAGED_ERROR;
    }
    if (__DEV__) clearSignals(el);
  }

  const wasUninitialized = el._statusFlags & STATUS_UNINITIALIZED;
  // Capture error and pending before the compute clears them: a dropped source
  // can leave blocked dependents outside its settle walk.
  const outgoingError = el._statusFlags & STATUS_ERROR && el._x?._error;
  const wasPending = (el._statusFlags & STATUS_PENDING) !== 0;
  const outgoingPendingSources = wasPending && el._x?._pendingSources;
  // A node whose own flight parked dependents, superseded and settled
  // synchronously here, settles them here: its landing never will (#3181).
  const wasPendingSource = el._x?._pendingSources?.has(el);
  // This pass's error is staged, not published (D-41).
  let stagedErr = false;
  // A `refresh()` is quiet unless the question in flight is new (F-9), or a
  // guess's new question is still held (#4336). A held user write is not an
  // answer, so a refresh over it is a re-ask (D-34, #4887, #4888).
  let reask =
    (el._flags & REACTIVE_REASK) !== 0 &&
    !(
      el._x !== null &&
      !el._x._reask &&
      (el._statusFlags & STATUS_PENDING ||
        (el._pendingValue !== NOT_PENDING &&
          !(el._config & CONFIG_KEPT) &&
          !(el._flags & REACTIVE_MANUAL_WRITE) &&
          // (A staging still the truth a guess was written over is no new
          // question: a refresh of it re-asks, F-9.)
          !(aheadHook && GlobalQueue._base?.(el))))
    );

  const oldcontext = context;
  context = el;
  el._depsTail = null;
  el._depGen++;
  // REACTIVE_ZOMBIE is position (on its owner's parked frame), so every per-pass
  // wipe keeps it (#3543). A release found while queued is this pass's tail's (#4474).
  const releaseAfter = el._flags & REACTIVE_RELEASE_AFTER;
  el._flags = REACTIVE_RECOMPUTING_DEPS | (el._flags & (REACTIVE_ZOMBIE | REACTIVE_REASK));
  el._time = clock;
  // The previous value: the staging, else the committed value.
  let value = el._pendingValue !== NOT_PENDING ? el._pendingValue : el._value;
  let oldHeight = el._height;
  let missedWake = false;
  // Whether this pass read the future, or for a lane's mount, this flush's staging (#3851, #4166).
  let joined = false;
  let prevTracking = tracking;
  let prevStrictRead: string | false = false;
  let prevStrictPending: string | false = false;
  if (__DEV__) {
    prevStrictRead = strictRead;
    prevStrictPending = strictPending;
    strictRead = strictPending = false;
  }
  const prevCopy = __DEV__ ? enterCopy() : undefined;
  tracking = true;
  const isStaleEffect = isEffect && isEffect !== EFFECT_USER;
  const prevStale = stale;
  if (isStaleEffect) stale = true;
  // Dev: only this pass's body is judged (D-42).
  if (__DEV__) clearThrownRead(el);
  try {
    // The sync fast arm is prod-only, so dev checks sync nodes too (D-42).
    if (!__DEV__ && el._config & CONFIG_SYNC) {
      value = el._fn(value);
      if (el._x !== null) el._x._inFlight = null;
      el._loading = false;
    } else {
      // A projection self-registers its flight; its undefined return is not an answer.
      const prevInFlight = el._x?._inFlight;
      const fnResult = el._fn(value);
      const isAsyncResult = typeof fnResult === "object" && fnResult !== null;
      const selfRegistered = el._x?._inFlight !== prevInFlight;
      // Dev: a body that returned after a read threw into it caught the throw,
      // unless it returned the flight the throw became (D-42).
      if (__DEV__) checkCaughtRead(el, selfRegistered ? el._x!._inFlight : fnResult);
      value = selfRegistered || !isAsyncResult ? fnResult : handleAsync(el, fnResult);
      if (!selfRegistered && !isAsyncResult) {
        if (el._x !== null) {
          el._x._inFlight = null;
        }
        // A sync return is the first real answer.
        el._loading = false;
      }
    }
    // No `_x` means no status to clear. Lane work served the committed value of a
    // flight in the air keeps its pending, so a boundary keeps its fallback
    // (F-4, #4862).
    if (el._statusFlags !== 0 || el._x !== null) clearStatus(el, create);
  } catch (e) {
    const notReady = e instanceof NotReadyError;

    if (notReady && el._loading) {
      // Loading window: register for the source's settle with no visible pending;
      // the loading value keeps serving and an error stays the answer.
      parkLoadingWindow(el, e as NotReadyError);
    } else {
      // A held pass, or one that read this flush's staging, stages its error (D-41).
      if (notReady || !(stagedErr = stageError(el, e, true))) {
        if (notReady) ext(el)._blocked = true;
        notifyStatus(el, notReady ? STATUS_PENDING : STATUS_ERROR, e);
        // If no new flight re-owned self, retire the superseded flight's copies.
        if (notReady && wasPendingSource && !el._x?._inFlight) settlePendingSource(el);
      }
      // A re-park drops sources this pass no longer reaches, from dependents that
      // reached them only through here; their landing walk stops at this node and
      // would never find them (#3456, #4541). Dependents with another path keep
      // the source. A still-pending source has its own walk to come, unless it is
      // disposed: then it has none and holds nothing (F-3).
      if ((notReady || stagedErr) && outgoingPendingSources)
        for (const source of outgoingPendingSources)
          if (
            source !== el &&
            (source._flags & REACTIVE_DISPOSED ||
              !(
                el._x?._pendingSources?.has(source) &&
                (source._statusFlags & STATUS_PENDING || retryReaches(el, source))
              ))
          )
            settlePendingSource(el, source);
    }
  } finally {
    tracking = prevTracking;

    if (__DEV__) {
      strictRead = prevStrictRead;
      strictPending = prevStrictPending;
      exitCopy(prevCopy);
    }
    if (isStaleEffect) stale = prevStale;
    // Consume the missed-wake latch (#3037). The wipe below must not key off
    // DIRTY/CHECK, which `read`'s pull sets as bookkeeping.
    missedWake = (el._flags & REACTIVE_MISSED_WAKE) !== 0;
    // A mount's staged read joins it, except a nested derivation left pending: no
    // render effect reaches it, so it holds nothing (F-3, #4203, #4340).
    joined = !!(el._flags & REACTIVE_JOINED);

    // REACTIVE_DISPOSED survives: the pass may have disposed its own owner (#3621).
    // REACTIVE_FRAME_READ is this pass's verdict for the landing.
    el._flags =
      (el._flags &
        (REACTIVE_ZOMBIE | REACTIVE_DISPOSED | REACTIVE_FRAME_READ | REACTIVE_STAGED_READ)) |
      (create ? el._flags & REACTIVE_SNAPSHOT_STALE : 0);
    context = oldcontext;
    if (released) for (const node of released) releaseIfSettledUnobserved(node);
    // A pending pass on a `refresh()`, or one that read only committed values,
    // is a quiet re-ask (F-9). Asked only of a pending pass: the dep walk is too dear.
    if (linked && !reask && el._statusFlags & STATUS_PENDING) reask = quietReask(el);
    if (el._x !== null) el._x._reask = reask && (el._statusFlags & STATUS_PENDING) !== 0;
  }

  // A node that died during its own pass is void: unlink the reads made after
  // `dispose()`, retire its flight, and publish nothing (#3024, #3621).
  if (el._flags & REACTIVE_DISPOSED) {
    clearDeps(el);
    clearInFlight(el);
    if (__OBSERVE__ && attrHooks !== null)
      attrHooks.recomputeEnd(el, create, false, "plain", false);

    return;
  }

  // False: the pass left the lane.
  const errored = !!el._x?._error || stagedErr;

  if (!errored) {
    // Observe (HUGE_FAN_IN): count the validated prefix here, not per link;
    // per-link counting cost ~6% on create benches.
    if (__OBSERVE__) {
      let fanIn = 0;
      for (let d = el._deps; d !== null; d = d._nextDep) {
        fanIn++;
        if (d === el._depsTail) break;
      }
      if (fanIn >= GRAPH_SIZE_WARN_AT) noteFanIn(el, fanIn);
    }
    // INV-11 (#3330): compare against the slot this run publishes to.
    const unstaged = el._pendingValue === NOT_PENDING;
    const compareValue = !unstaged ? el._pendingValue : el._value;
    // A throwing comparator is contained in `isSame` (#2837, #4111). Replacing a
    // staged error is a new answer even at the committed value (D-41, #4403); a
    // re-pass equal to a first value staged this frame changes nothing (#4540).
    const tx = flushTransaction ?? passTx;
    const valueChanged =
      (unstaged && wasUninitialized && !isEffect) ||
      !!el._x?._shownError ||
      // In a flush that joined a hold, a recovery to the last good value is a
      // change of answer (D-41, S-53).
      !!(outgoingError && tx) ||
      !!replaced ||
      // Lane work on a node a held pass created has no screen: its value is a
      // change (F-11, #3835).
      false ||
      !isSame(el, compareValue, value);

    // Observe: a committed derived change becomes a cause for this node's subscribers.
    if (__OBSERVE__ && attrHooks !== null) devChanged = !!valueChanged && !el._x?._error;

    // Effects use `_equals: false`; flag and enqueue here. `!create`: `effect()`
    // runs the first pass itself.
    if (
      isEffect &&
      valueChanged &&
      // A re-staging pass owes no run: the commit replays the effect (#3802).
      unstaged &&
      // Nor a landing's re-derive of a lane effect that computes what it last
      // ran with (D-8, F-11).
      !(
        aheadHook &&
        (el as any)._modified === 0 &&
        (((el as any)._modified = false), Object.is((el as any)._prevValue, value))
      )
    ) {
      (el as any)._modified = !el._x?._error;
      // One bound runner per effect. Lane work's run is the lane's; a first pass's
      // run is `effect()`'s to queue (#4557).
      if (!create)
        globalQueue.enqueue(
          isEffect,
          ((el as any)._boundRunEffect ??= GlobalQueue._runEffect.bind(null, el)),
          null
        );
    }

    // A guess's own pass from the frame is its truth: staged under the lane's
    // parent, notifying only a correction (F-11, D-34). Hook first, so a build
    // without lanes folds it.
    if (errored) {
      // Comparator threw: the error's propagation owns notification.
    } else if (valueChanged) {
      // A first pass is born held (staged, committed with the hold) when the flush
      // has joined a hold and the pass read a held node, or a verdict lane's mount
      // read this flush's staging (#3851), or a held pass created it (D-1). Any
      // other first pass publishes and re-derives if the flush parks. An effect
      // with an uncommitted staging re-stages.
      if (
        create
          ? !(
              tx !== null &&
              (joined || (creatorPass(oldcontext)?._flags as number) & REACTIVE_JOINED)
            )
          : isEffect && el._pendingValue === NOT_PENDING
      ) {
        // A first pass or an effect publishes directly. A memo stages even in a quiet
        // world: mid-batch pulls must see the fresh value while plain reads stay
        // committed until flush (#3009).
        el._value = value;
      } else {
        el._pendingValue = value;
        // A staged recovery keeps the error on display until it commits (D-41).
        if (outgoingError) el._x!._shownError = outgoingError;
        // Born held: a read of it this tick is a read of the hold's world.
        if (create) {
          holdNode(el, tx!);
          // No committed value until the landing (F-9).
          el._statusFlags |= STATUS_UNINITIALIZED;
          // A boundary that has not shown content catches it (#3540), unless the mount
          // is part of the hold itself: then it appears at the commit (D-12).
          freshHook?.(el, flushTransaction);
        }
        if (__DEV__) devTrackHeldPending(el);
      }

      // Lane work notifies its members as lane work (`laneDirty`).
      if (el._subs !== null) insertSubs(el);
    } else if (el._height != oldHeight) {
      for (let s = el._subs; s !== null; s = s._nextSub) insertIntoHeapHeight(s._sub, dirtyQueue);
    }

    // Silent recovery to an unchanged value: re-run dependents still holding the
    // propagated error (#2949).
    if (!valueChanged && !el._x?._error) {
      if (outgoingError) settleErroredDependents(el, outgoingError);
      // Self-registration is the #3181 sweep's below.
      if (outgoingPendingSources)
        for (const source of outgoingPendingSources)
          if (source !== el) settlePendingSource(el, source);
    }

    // A synchronous settle supersedes the old landing callback, so this pass
    // sweeps (#3181). An uninitialized node with no replacement stays parked.
    if (wasPendingSource && !(el._statusFlags & (STATUS_PENDING | STATUS_UNINITIALIZED)))
      settlePendingSource(el);
  }
  // A first pass gone pending where it would have been born held is held: its
  // answer is the hold's (D-1). Under a boundary that has not shown content it
  // is held but the hold does not wait for it (F-4, #3540); an `on` re-arm owns
  // it (D-12). A derivation left pending reaches no boundary (#4542).
  if (create && joined && el._statusFlags & STATUS_PENDING) {
    const t = flushTransaction ?? passTx;
    t && ((isEffect && freshHook?.(el) === CAUGHT_REARMED) || holdNode(el, t));
  }
  // Dependencies are the committed frame's until it is replaced (D-10, #3410):
  // a staging leaves the old tail for `commitPendingNode` to trim. An errored
  // pass keeps its list. An effect trims when its run applies (#3438). An
  // unchanged pass waits on the flush's verdict (#3469). Creation passes and
  // tracked effects trim now; lane work counts as unchanged.
  if (!el._x?._error && el._pendingValue === NOT_PENDING && !(isEffect && (el as any)._modified)) {
    if (create || isEffect === EFFECT_TRACKED) trimStaleDeps(el);
    else heldTrim(el);
  }
  // Observe: the posture the run executed under.
  if (__OBSERVE__ && attrHooks !== null)
    attrHooks.recomputeEnd(
      el,
      create,
      devChanged,
      ahead
        ? "optimistic"
        : flushTransaction !== null || passTx !== null || (el._config & CONFIG_HELD) !== 0
          ? "held"
          : "plain",
      el._pendingValue !== NOT_PENDING
    );
  // Queue for this flush's commit: a staged value, a parked frame, or status
  // to settle. A first pass only when pending or born held. Its children stay
  // CONFIG_STAGED until then.
  if (
    el._pendingValue !== NOT_PENDING ||
    (el._x !== null && (el._x._pendingFirstChild !== null || el._x._pendingDisposal !== null)) ||
    ((el._statusFlags & (STATUS_PENDING | STATUS_UNINITIALIZED)) !== 0 &&
      (!create || (el._statusFlags & STATUS_PENDING) !== 0))
  ) {
    el._config |= CONFIG_STAGED;
    // Lane work is the lane's to reveal.
    queuePendingNode(el);
  }

  // (A pass a pass over the screen made is not its hold's.)
  if (aheadHook && !ahead && (el._config & CONFIG_FOLLOWS || (probeHook && readsAhead(el))))
    followers.push(el);
  // Missed wake: values read before the nested commit are stale, so run again.
  // Equality gates keep it convergent.
  if (missedWake) {
    enqueueSub(el);
    schedule();
  }

  // A release a settle deferred past this pass (#2934, #4474).
  if (releaseAfter) releaseIfSettledUnobserved(el);
}

function updateIfNecessary(el: Computed<unknown>): void {
  // Never re-enter a computing node: its dep bookkeeping is live (#3037).
  // Never recompute a disposed node: it would come back alive (#2983).
  if (el._flags & (REACTIVE_RECOMPUTING_DEPS | REACTIVE_DISPOSED)) return;
  if (el._flags & REACTIVE_CHECK) {
    for (let d = el._deps; d; d = d._nextDep) {
      const dep = d._dep;
      if ((dep as Computed<unknown>)._fn) {
        updateIfNecessary(dep as Computed<unknown>);
      }
      if (el._flags & REACTIVE_DIRTY) {
        break;
      }
    }
  }

  if (
    el._flags & REACTIVE_DIRTY ||
    (el._statusFlags & STATUS_PENDING && el._x?._error && el._time < clock && !el._x?._inFlight)
  ) {
    recompute(el);
  }

  // The pass may have disposed the node (#3621): carry the flag. The manual
  // write mark is state, lifted only by a re-deriving pass or the commit
  // (D-8, #3612); keep the last pass's landing verdicts too.
  el._flags =
    el._flags &
    (REACTIVE_SNAPSHOT_STALE |
      REACTIVE_IN_HEAP |
      REACTIVE_IN_HEAP_HEIGHT |
      REACTIVE_ZOMBIE |
      REACTIVE_DISPOSED |
      REACTIVE_MANUAL_WRITE |
      REACTIVE_FRAME_READ |
      REACTIVE_STAGED_READ);
}

export function computed<T>(fn: (prev?: T) => T | PromiseLike<T> | AsyncIterable<T>): Computed<T>;
export function computed<T>(
  fn: (prev: T) => T | PromiseLike<T> | AsyncIterable<T>,
  options?: NodeOptions<T>
): Computed<T>;
export function computed<T>(
  fn: (prev?: T) => T | PromiseLike<T> | AsyncIterable<T>,
  options?: NodeOptions<T>
): Computed<T> {
  const transparent = options?.transparent ?? false;
  // `in`: an explicit `loadingValue: undefined` is a real commit #0.
  const loading = options !== null && typeof options === "object" && "loadingValue" in options;
  // One literal per tier, chosen at build time. Observe adds `_name`/`_loc` as
  // literal slots: a later write forces a hidden-class transition on every
  // node. Keep the two in sync; the dist artifact test pins the key sets.
  const self: Computed<T> = __OBSERVE__
    ? ({
        id: inheritId(options, transparent, context),
        _config:
          (transparent ? CONFIG_TRANSPARENT : 0) |
          (options?.ownedWrite ? CONFIG_OWNED_WRITE : 0) |
          (!context || options?.lazy ? CONFIG_AUTO_DISPOSE : 0) |
          (options?.sync ? CONFIG_SYNC : 0) |
          (options?._noSnapshot ? CONFIG_NO_SNAPSHOT : 0) |
          // Plumbing is observe-only; prod never carries the bit.
          (options?._plumbing ? CONFIG_PLUMBING : 0) |
          (options?._extraConfig ?? 0) |
          (snapshotCaptureActive && ownerInSnapshotScope(context) ? CONFIG_IN_SNAPSHOT_SCOPE : 0),
        _equals: options?.equals ?? isEqual,
        _disposal: null,
        _context: context?._context ?? defaultContext,
        _childCount: 0,
        _fn: fn,
        _value: (loading ? options!.loadingValue : undefined) as T,
        _height: 0,
        _nextHeap: undefined,
        _prevHeap: null as any,
        _deps: null,
        _depsTail: null,
        _depGen: 0,
        _subs: null,
        _subsTail: null,
        _parent: context,
        _nextSibling: null,
        _prevSibling: null,
        _firstChild: null,
        _flags: options?.lazy ? REACTIVE_LAZY : REACTIVE_NONE,
        _statusFlags: loading ? 0 : STATUS_UNINITIALIZED,
        _time: clock,
        _pendingValue: NOT_PENDING,
        _notifiedAt: -1,
        _loading: loading,
        _x: null,
        // Always present for the hidden class; plumbing leaves it unset.
        _name: options?._plumbing ? undefined : (options?.name ?? "computed"),
        _loc: options?.loc,
        // Observe: windows this pass entered; a slot, never a later write.
        _devWindows: 0
      } as Computed<T>)
    : ({
        id: inheritId(options, transparent, context),
        _config:
          (transparent ? CONFIG_TRANSPARENT : 0) |
          (options?.ownedWrite ? CONFIG_OWNED_WRITE : 0) |
          (!context || options?.lazy ? CONFIG_AUTO_DISPOSE : 0) |
          (options?.sync ? CONFIG_SYNC : 0) |
          (options?._noSnapshot ? CONFIG_NO_SNAPSHOT : 0) |
          (options?._extraConfig ?? 0) |
          (snapshotCaptureActive && ownerInSnapshotScope(context) ? CONFIG_IN_SNAPSHOT_SCOPE : 0),
        _equals: options?.equals ?? isEqual,
        _disposal: null,
        _context: context?._context ?? defaultContext,
        _childCount: 0,
        _fn: fn,
        _value: (loading ? options!.loadingValue : undefined) as T,
        _height: 0,
        _nextHeap: undefined,
        _prevHeap: null as any,
        _deps: null,
        _depsTail: null,
        _depGen: 0,
        _subs: null,
        _subsTail: null,
        _parent: context,
        _nextSibling: null,
        _prevSibling: null,
        _firstChild: null,
        _flags: options?.lazy ? REACTIVE_LAZY : REACTIVE_NONE,
        _statusFlags: loading ? 0 : STATUS_UNINITIALIZED,
        _time: clock,
        _pendingValue: NOT_PENDING,
        _notifiedAt: -1,
        _loading: loading,
        // Cold fields live in `_x`: past ~39 in-object fields creation cost ~4x (§12).
        _x: null
      } as Computed<T>);
  if (options?.unobserved) (ext(self) as NodeExtension)._unobserved = options.unobserved;
  if (__DEV__ && options?._supersedes) self._config |= CONFIG_SUPERSEDES;
  setupComputedNode(self, options);
  return self;
}

/** Lazily allocate the cold extension. Hot paths read `el._x?._field` behind
 * `_config` bits; never call `ext()` just to store a default. */
export function ext(el: { _x: NodeExtension | null }): NodeExtension {
  return (el._x ??= {
    _inFlight: null,
    _flightTeardown: null,
    _error: undefined,
    _blocked: undefined,
    _pendingSources: undefined,
    _unobserved: undefined,
    _snapshotValue: undefined,
    _pendingFirstChild: null,
    _pendingDisposal: null,
    _transaction: null,
    _reask: false,
    _flushed: NOT_PENDING,
    _flushedAt: -1,
    _q: 0,
    _shown: false,
    _marks: 0,
    _shownError: null
  });
}
export function joinPass(c: Computed<any>, el: Signal<any> | Computed<any>): void {
  if (probeHook) adopt(c);
  c._flags |= REACTIVE_JOINED;

  // A new memo's first pass is the hold's work but not the tick's: the render
  // effect reading it decides (F-3, #3540).
  if (
    (el as Computed<any>)._statusFlags & STATUS_UNINITIALIZED ||
    (c as any)._type !== EFFECT_RENDER
  )
    joinPassTx(
      txOf(el),
      (!(c as any)._type && c._statusFlags & STATUS_UNINITIALIZED) || freshHook?.(c)
    );
}

/** A frame reader of a node another hold holds is served the committed value,
 * publishes mainline and re-derives at that landing (D-25). Not one born
 * into that hold (#4010), nor a flight whose inputs already show: that would
 * tear (F-1, #3305). Lane work is a frame reader too: a lane sees the screen
 * plus its own guesses (F-6). */
function frameRead(c: Computed<any>, el: Signal<any> | Computed<any>): boolean {
  if (!(!(c._config & (EFFECT_RENDER << 23)) || el._config & CONFIG_INPUTS_PUBLISHED)) {
    const t = txOf(el);

    if (!(t === flushTransaction || bornInto(c, t))) {
      staleReader(c, t);

      return true;
    }
  }
  joinPass(c, el);
  return false;
}

/** Born into `t`: held and never committed, or a member of a frame its held
 * pass built. It reads `t`'s values in any flush and keeps staging (#4010). */
export function bornInto(c: Computed<any>, t: Transaction): unknown {
  return (
    (c._statusFlags & STATUS_UNINITIALIZED || c._config & CONFIG_HELD_FRAME) &&
    c._config & CONFIG_HELD &&
    txOf(c) === t
  );
}

/** The computed a creation under `owner` belongs to, or null. */
export function creatorPass(owner: Owner | null): Computed<any> | null {
  return owner !== null && (owner as Root)._root
    ? (owner as Root)._parentComputed
    : (owner as Computed<any> | null);
}

/** Whether the passes running around `p` read the future or a staging: a pass
 * they created has no screen (#4341). */
export function creatorReads(p: Computed<any> | null, born: number): number {
  return (p = creatorPass(p!._parent))?._flags! & REACTIVE_RECOMPUTING_DEPS
    ? creatorReads(p, born | p!._flags)
    : born & (REACTIVE_JOINED | REACTIVE_STAGED_READ);
}

/** Park the previous pass's children and disposal list until this node's
 * commit replaces them. */
function parkChildren(el: Computed<unknown>): void {
  markDisposal(el);
  const x = ext(el);
  x._pendingDisposal = el._disposal;
  x._pendingFirstChild = el._firstChild;
  el._disposal = null;
  el._firstChild = null;
  el._childCount = 0;
}

/** One literal with every effect field, so V8 sees the full shape at construction. */
export function createEffectNode<T>(
  fn: (prev?: T) => T,
  effectFn: (val: T, prev: T | undefined) => void | (() => void),
  errorFn: ((err: unknown, cleanup: () => void) => void | (() => void)) | undefined,
  type: number,
  options: NodeOptions<T> | undefined
): any {
  const transparent = options?.transparent ?? false;
  // See `computed()` for the observe slots.
  const self = __OBSERVE__
    ? ({
        id: inheritId(options, transparent, context),
        _config:
          // CONFIG_FRAME for a render effect.
          (type << 23) |
          (transparent ? CONFIG_TRANSPARENT : 0) |
          (options?.ownedWrite ? CONFIG_OWNED_WRITE : 0) |
          (options?.sync ? CONFIG_SYNC : 0) |
          (options?._extraConfig ?? 0) |
          (snapshotCaptureActive && ownerInSnapshotScope(context) ? CONFIG_IN_SNAPSHOT_SCOPE : 0),
        _equals: false as unknown as Computed<T>["_equals"],
        _disposal: null,
        _context: context?._context ?? defaultContext,
        _childCount: 0,
        _fn: fn,
        _value: undefined as T,
        _height: 0,
        _nextHeap: undefined,
        _prevHeap: null as any,
        _deps: null,
        _depsTail: null,
        _depGen: 0,
        _subs: null,
        _subsTail: null,
        _parent: context,
        _nextSibling: null,
        _prevSibling: null,
        _firstChild: null,
        _flags: REACTIVE_LAZY,
        _statusFlags: STATUS_UNINITIALIZED,
        _time: clock,
        _pendingValue: NOT_PENDING,
        _notifiedAt: -1,
        _loading: false,
        _modified: false,
        _prevValue: undefined as T | undefined,
        _effectFn: effectFn,
        _errorFn: errorFn,
        _cleanup: undefined as (() => void) | undefined,
        _type: type,
        _x: null,
        _name: options?.name ?? "effect",
        _loc: options?.loc,
        _devWindows: 0
      } as any)
    : ({
        id: inheritId(options, transparent, context),
        _config:
          // CONFIG_FRAME for a render effect.
          (type << 23) |
          (transparent ? CONFIG_TRANSPARENT : 0) |
          (options?.ownedWrite ? CONFIG_OWNED_WRITE : 0) |
          (options?.sync ? CONFIG_SYNC : 0) |
          (options?._extraConfig ?? 0) |
          (snapshotCaptureActive && ownerInSnapshotScope(context) ? CONFIG_IN_SNAPSHOT_SCOPE : 0),
        _equals: false as unknown as Computed<T>["_equals"],
        _disposal: null,
        _context: context?._context ?? defaultContext,
        _childCount: 0,
        _fn: fn,
        _value: undefined as T,
        _height: 0,
        _nextHeap: undefined,
        _prevHeap: null as any,
        _deps: null,
        _depsTail: null,
        _depGen: 0,
        _subs: null,
        _subsTail: null,
        _parent: context,
        _nextSibling: null,
        _prevSibling: null,
        _firstChild: null,
        _flags: REACTIVE_LAZY,
        _statusFlags: STATUS_UNINITIALIZED,
        _time: clock,
        _pendingValue: NOT_PENDING,
        _notifiedAt: -1,
        _loading: false,
        _modified: false,
        _prevValue: undefined as T | undefined,
        _effectFn: effectFn,
        _errorFn: errorFn,
        _cleanup: undefined as (() => void) | undefined,
        _type: type,
        _x: null
      } as any);
  // Effects share one status notifier (`statusNotifierOf`): a per-node one
  // forced an `_x` on every effect (+23% creation).
  if (options?.unobserved) ext(self)._unobserved = options.unobserved;
  // Dev only: observe mangles `_` option names (CONFIG_WIDE).
  if (__DEV__ && options?._wide) self._config |= CONFIG_WIDE;
  setupComputedNode(self, lazyOptions);
  return self;
}

/** The shared effect status notifier, installed by effect.ts. */
export let effectStatusNotify: ((this: any) => void) | null = null;
export function setEffectStatusNotify(fn: NonNullable<typeof effectStatusNotify>): void {
  effectStatusNotify = fn;
}

/** Effect nodes get the shared notifier; presence also marks a display consumer. */
export function statusNotifierOf(el: any): ((this: any) => void) | null {
  return el._type ? effectStatusNotify : null;
}

const lazyOptions = { lazy: true } as const;

function setupComputedNode<T>(self: Computed<T>, options: NodeOptions<T> | undefined): void {
  self._prevHeap = self;
  const parent = (context as Root)?._root
    ? (context as Root)._parentComputed
    : (context as Computed<any> | null);
  if (__DEV__ && context && context._config & CONFIG_CHILDREN_FORBIDDEN) {
    emitDiagnostic({
      code: "PRIMITIVE_IN_FORBIDDEN_SCOPE",
      kind: "lifecycle",
      severity: "error",
      message: PRIMITIVE_IN_FORBIDDEN_SCOPE_MESSAGE,
      ownerId: context.id,
      ownerName: (context as any)._name
    });
    throw new Error(PRIMITIVE_IN_FORBIDDEN_SCOPE_MESSAGE);
  }
  if (__DEV__) assertNotInEffectCallback();
  if (context) linkChild(context, self);
  if (__DEV__) DEV.hooks.onOwner?.(self);
  if (parent) self._height = parent._height + 1;
  wireExternalSourceHook?.(self);
  // What a pass over the screen creates is the lane's from then on (F-11).
  if (aheadHook && ahead) GlobalQueue._born(self, passing!);
  !options?.lazy && recompute(self, true);
  if (snapshotCaptureActive && !options?.lazy) {
    if (!(self._statusFlags & STATUS_PENDING) && !(self._config & CONFIG_NO_SNAPSHOT))
      takeSnapshot(self, self._value);
  }
}

export function signal<T>(v: T, options?: NodeOptions<T>): Signal<T> {
  // See `computed()`. Observe adds `_name`, `_loc` and `_owner` (for owner paths).
  const s = __OBSERVE__
    ? {
        _equals: options?.equals ?? isEqual,
        _config:
          (options?.ownedWrite ? CONFIG_OWNED_WRITE : 0) |
          (options?._noSnapshot ? CONFIG_NO_SNAPSHOT : 0),
        _value: v,
        _subs: null,
        _subsTail: null,
        _time: clock,
        _pendingValue: NOT_PENDING,
        _notifiedAt: -1,
        _x: null,
        _name: options?.name ?? "signal",
        _loc: options?.loc,
        _owner: null as Owner | null
      }
    : {
        _equals: options?.equals ?? isEqual,
        _config:
          (options?.ownedWrite ? CONFIG_OWNED_WRITE : 0) |
          (options?._noSnapshot ? CONFIG_NO_SNAPSHOT : 0),
        _value: v,
        _subs: null,
        _subsTail: null,
        _time: clock,
        _pendingValue: NOT_PENDING,
        // No `_time`/`_fn`/`_statusFlags`: stores make one signal per touched leaf,
        // so signal bytes are store bytes. Missing reads falsy on shared paths (§12e).
        _notifiedAt: -1,
        _x: null
      };
  if (__DEV__) (s as any)._internal = false;
  if (options?.unobserved) ext(s as any)._unobserved = options.unobserved;
  if (snapshotCaptureActive && !(s._config & CONFIG_NO_SNAPSHOT)) takeSnapshot(s as Signal<T>, v);
  return s as Signal<T>;
}

export function isEqual<T>(a: T, b: T): boolean {
  return a === b;
}

/** A store slot node in one literal: target and key as back-refs, the wrap
 * cache (`px`/`pxv`) and accessor verdict pre-shaped. No options, no `_x`,
 * no expandos. Observe adds label and location slots. */
export function slotSignal<T>(
  v: T,
  equals: (a: T, b: T) => boolean,
  host: object,
  key: PropertyKey,
  acc: boolean
): Signal<T> {
  const s = __OBSERVE__
    ? {
        _equals: equals,
        _config: CONFIG_OWNED_WRITE | CONFIG_SLOT_NODE,
        _value: v,
        _subs: null,
        _subsTail: null,
        _time: clock,
        _pendingValue: NOT_PENDING,
        _notifiedAt: -1,
        _x: null,
        _host: host,
        _key: key,
        acc,
        px: undefined,
        pxv: undefined,
        _name: "signal",
        _loc: undefined as string | undefined,
        _owner: null as Owner | null
      }
    : {
        _equals: equals,
        _config: CONFIG_OWNED_WRITE | CONFIG_SLOT_NODE,
        _value: v,
        _subs: null,
        _subsTail: null,
        _time: clock,
        _pendingValue: NOT_PENDING,
        _notifiedAt: -1,
        _x: null,
        _host: host,
        _key: key,
        acc,
        px: undefined,
        pxv: undefined
      };
  if (__DEV__) (s as any)._internal = false;
  return s as unknown as Signal<T>;
}

export let strictRead: string | false = false;
/** Dev: the label a plain `untrack` keeps from its strict scope, so a pending
 * read of a memo the same body created throws `PENDING_ASYNC_UNTRACKED_READ`
 * (it would loop). A memo created outside is a sanctioned read (D-23). */
let strictPending: string | false = false;
export let untrackDepth = 0;
/** Dev: > 0 while user code that is imperative by construction runs (effect
 * callback, action slice), so the post-await check does not blame the caller. */
export let callbackDepth = 0;
export function enterCallback(): void {
  callbackDepth++;
}
export function exitCallback(): void {
  callbackDepth--;
}
/** Dev: > 0 while teardown runs cleanups. No try/finally here (prod), so
 * dev.ts resets it on the next microtask. */
export let disposalDepth = 0;
/** Dev: the owner whose `onCleanup` is running: it belongs to that owner's
 * computation, so its writes are owned wherever teardown runs it. `false`
 * while an effect's returned cleanup runs: that one is imperative (#4165). */
let cleaning: Owner | false | null = null;
export function enterDisposal(of: Owner | false): Owner | false | null {
  const was = cleaning;
  disposalDepth++;
  cleaning = of;
  return was;
}
export function exitDisposal(was: Owner | false | null): void {
  disposalDepth--;
  cleaning = was;
}
export function resetDisposalDepth(): void {
  disposalDepth = 0;
  cleaning = null;
}
/** Dev: the owner a write made here is owned by, if any. */
export function ownedScope(): Owner | false | null {
  return cleaning === null
    ? context !== null &&
        !(context._config & CONFIG_CHILDREN_FORBIDDEN) &&
        !inRefCallback() &&
        context
    : cleaning;
}
/** Dev: the event current when the strict-read window opened, or `ANY_EVENT`.
 * A handler dispatched synchronously from an effect callback is a snapshot,
 * so a read under a different event is outside the window (#4235). Read
 * once per queue: the getter is costly under jsdom. */
export let strictReadEvent: unknown;
// `?? null`: no current event must not read as a missing argument.
export const dispatchingEvent = (): unknown => (globalThis as any).event ?? null;
export function setStrictRead(v: string | false, event: unknown = ANY_EVENT): string | false {
  const prev = strictRead;
  strictRead = v;
  strictReadEvent = event;
  return prev;
}
/** Dev-only: runs `fn` inside the strict-read window labelled `label`, tracking
 * unchanged. Compiled dev DOM output wraps event handler expressions in it
 * (#1742). Production builds just call `fn`. */
export function strictReadTracked<T>(fn: () => T, label: string = EVENT_HANDLER_READ): T {
  if (!__DEV__) return fn();
  const prevStrictRead = strictRead;
  const prevStrictReadEvent = strictReadEvent;
  strictRead = label;
  strictReadEvent = ANY_EVENT;
  try {
    return fn();
  } finally {
    strictRead = prevStrictRead;
    strictReadEvent = prevStrictReadEvent;
  }
}
export function strictReadActive(): boolean {
  return !!strictRead && (strictReadEvent === ANY_EVENT || dispatchingEvent() === strictReadEvent);
}

/**
 * Runs `fn` outside of any reactive tracking — reads inside `fn` will not
 * subscribe the current scope. Returns whatever `fn` returns.
 *
 * Use `untrack` inside a memo or effect when you need to read a signal once
 * without making the surrounding computation depend on its future changes.
 *
 * In a component body, `untrack` marks a read as a deliberate one-time
 * snapshot and silences `STRICT_READ_UNTRACKED`. Use it only when the value
 * must never update and is never downstream of async: an async-derived value
 * can still be pending (the read throws) or mid-transition (the snapshot is
 * the old committed value). When it should follow its source, move the read
 * to where the value is used (JSX, a memo, an effect's compute, the event
 * handler, or an accessor passed to the hook that needs it) instead.
 *
 * `untrack` stops dependency tracking, not async settlement. Reading an
 * uninitialized async source still suspends the owning computation; it runs
 * again when that source first resolves. Afterward, the untracked read is a
 * snapshot and does not subscribe the computation to later changes.
 *
 * If the first read must return immediately, give the async source a
 * `loadingValue` before reading it with `untrack`. `isPending` and `latest`
 * inspect updates to an existing value; neither supplies a missing initial
 * value.
 *
 * Pass a `strictReadLabel` string to enable a dev-mode warning: any reactive
 * read inside `fn` that isn't inside a nested tracking scope will log a
 * warning naming the label.
 *
 * @example
 * ```ts
 * createEffect(
 *   () => trigger(),                 // tracks `trigger` only
 *   () => {
 *     const snapshot = untrack(() => state); // read once, untracked
 *     log(snapshot);
 *   }
 * );
 *
 * const color = createMemo<string>(() => fetchColor(), { loadingValue: "gray" });
 * const initialColor = untrack(color); // "gray" while the fetch is unresolved
 * ```
 */
export function untrack<T>(fn: () => T, strictReadLabel?: string | false): T {
  const prevTracking = tracking;
  const prevStrictRead = strictRead;
  const prevStrictReadEvent = strictReadEvent;
  const prevStrictPending = strictPending;
  tracking = false;
  if (__DEV__) {
    if (strictReadLabel === undefined) {
      if (strictReadActive()) strictPending = strictRead;
    } else strictPending = false;
    strictRead = strictReadLabel || false;
    strictReadEvent = ANY_EVENT;
    untrackDepth++;
  }
  try {
    if (externalUntrackHook) return externalUntrackHook(fn);
    return fn();
  } finally {
    tracking = prevTracking;
    if (__DEV__) {
      strictRead = prevStrictRead;
      strictReadEvent = prevStrictReadEvent;
      strictPending = prevStrictPending;
      untrackDepth--;
    }
  }
}

/** The innermost running ref's owner, `0` outside `runRefCallback` (a
 * shorter compare than `undefined`: bundle size). A ref born into a held
 * node's hold may read its staging (#4767, F-7). */
export let refOwner: Owner | null | 0 = 0;

/** A write, refresh, action call or `onFlush` here is an effect callback's
 * imperative work, not a computation's. */
export function inRefCallback(): boolean {
  return (
    refOwner !== 0 || (inEffectCallback && context !== null && context === effectCallbackOwner)
  );
}

/** Runs a compiled `ref()` callback untracked in the creating pass's context
 * (#4761); in dev, creating a primitive there is PRIMITIVE_IN_EFFECT_CALLBACK.
 *
 * @internal */
export function runRefCallback(fn: () => void): void {
  const prevRefOwner = refOwner;
  refOwner = context;
  try {
    if (__DEV__) {
      const prev = inEffectCallback,
        prevEvent = effectCallbackEvent,
        prevOwner = effectCallbackOwner;
      setEffectCallback(true, ANY_EVENT, context);
      try {
        // No strict-read window: a ref's reads are imperative, as in an
        // event handler or an effect callback (#5098).
        untrack(fn, false);
      } finally {
        setEffectCallback(prev, prevEvent, prevOwner);
      }
    } else untrack(fn);
  } finally {
    refOwner = prevRefOwner;
  }
}

/** A bookkeeping read on behalf of no node: it records no re-run link (#3528)
 * and no transaction entry (#3540) on `context`. */
export let spectating = false;

/** Evaluates `fn` untracked as a bookkeeping read (`spectating`). */
export function spectate<T>(fn: () => T): T {
  const prev = spectating;
  spectating = true;
  try {
    return untrack(fn);
  } finally {
    spectating = prev;
  }
}

export function prepareComputed(comp: Computed<unknown>, refresh: boolean): void {
  if (comp._flags & REACTIVE_LAZY) {
    comp._flags &= ~REACTIVE_LAZY;
    recompute(comp as Computed<any>, true);
  } else if (comp._flags & REACTIVE_DISPOSED) {
    // Two disposal lifecycles share the flag (#3024): a dormant auto-dispose node
    // wakes on read (pay-for-use); an owner-disposed one is dead and serves its
    // last committed value, since recomputing runs user code in a torn-down tree.
    if (comp._config & CONFIG_AUTO_DISPOSE) {
      const parent = comp._parent as Computed<unknown> | null;
      if (parent !== null) {
        // A dormant node was off the chain when its owner died (#3024).
        if (parent._flags & REACTIVE_DISPOSED) {
          comp._config &= ~CONFIG_AUTO_DISPOSE;
          return;
        }
        // A zombie never left its chain: relinking would put it on the live one too.
        if (!(comp._flags & REACTIVE_ZOMBIE)) linkChild(parent, comp);
      }
      recompute(comp as Computed<any>, true);
    }
  } else if (refresh) {
    updateIfNecessary(comp);
  }
}

/** Does reader `c` see a staged node's committed value? Read's fast block
 * carries the same test inline. An untracked read and a frame-only reader
 * (createTrackedEffect / onSettled, D-29) see the committed frame. */
export function readerSeesCommitted(
  el: Signal<any> | Computed<any>,
  c: Computed<any> | null
): boolean {
  return (!c ||
    el._pendingValue === NOT_PENDING ||
    c._config & CONFIG_CHILDREN_FORBIDDEN) as boolean;
}

/** Set when a node is staged outside a flush, cleared when a flush begins:
 * one module boolean keeps the F-10 arm free inside a flush. */
export let unflushedStaged = false;
export function markUnflushedStaged(): void {
  unflushedStaged = true;
}

/** A write is visible from the flush that carries it (F-10): outside a flush
 * a staged node serves its committed value. Promoted writes are exempt. */
export function unflushedValue(el: Signal<any> | Computed<any>): unknown {
  if (globalQueue._running || el._pendingValue === NOT_PENDING || el._config & CONFIG_PROMOTED)
    return NOT_PENDING;
  // A held node was flushed and parked: not unflushed unless rewritten since,
  // then the flushed staging is what the world sees until the next flush.
  if (el._config & CONFIG_HELD) return el._x!._flushedAt === clock ? el._x!._flushed : NOT_PENDING;
  return el._value;
}
/** The value a signal had when this tick began writing it (F-10). */
export function tickBase(el: Signal<any>): unknown {
  return el._config & CONFIG_HELD && el._x?._flushedAt === clock ? el._x._flushed : el._value;
}
/** A held node rewritten outside a flush keeps the last flushed staging until
 * the flush that carries the rewrite (F-10); the clock stamps the stash. */
export function stashFlushed(el: Signal<any> | Computed<any>): void {
  const x = el._x!;
  if (x._flushedAt !== clock) {
    // Once per node per flush: the stamp below dedupes it (D-8, `net`).
    if (netHook) heldRewrites.push(el);
    x._flushed = el._pendingValue;
    x._flushedAt = clock;
    unflushedStaged = true;
  }
}
const promotedWrites: Array<Signal<any> | Computed<any>> = [];
/** A derivation served the committed value because of an unflushed write runs
 * again in the flush that carries it: it linked after the write walked (F-10, #3337). */
export function markLateLinker(c: Computed<any>): true {
  // A direct enqueue here would be wiped by the pass's flag reset.
  c._flags |= REACTIVE_MISSED_WAKE;
  return true;
}

export function resyncUnflushedCompanions(): void {
  unflushedStaged = false;
  // Length-guarded so the common flush allocates nothing.
  if (promotedWrites.length !== 0) {
    for (const el of promotedWrites) el._config &= ~CONFIG_PROMOTED;
    promotedWrites.length = 0;
  }
}

export function pullComputed(owner: Computed<any>, c: Computed<any>): void {
  if (owner._height >= dirtyQueue._min || owner._flags & REACTIVE_CHECK) {
    markNode(c);
    markHeap(dirtyQueue);
    updateIfNecessary(owner);
  }
  // A fresh-pull waiter (awaitable refresh) recomputes a dirty source inline:
  // it must park on the re-ask, never read the pre-re-ask value as settled.
  else if (c._config & CONFIG_FRESH_READ) updateIfNecessary(owner);
  const height = owner._height;
  // parent check is shallow, might need to be recursive
  if (owner._parent === c) owner._flags |= REACTIVE_OWNER_READS;
  else if (height >= c._height) liftOwned(c, (c._height = height + 1));
}

/** Dev: every read's diagnostics. `nodeValue`'s first landing serves a store
 * leaf without `read`, so it calls this too. */
export function devRead(el: Signal<any> | Computed<any>): void {
  DEV.hooks.onRead?.(el);
  if (!tracking) checkForeignRead();
  if (asyncTailFlights !== 0 && !tracking && untrackDepth === 0)
    checkPostAwaitRead(
      el,
      el,
      undefined,
      (el as any)._name,
      ((el as any)._statusFlags & (STATUS_PENDING | STATUS_UNINITIALIZED)) ===
        (STATUS_PENDING | STATUS_UNINITIALIZED)
    );
}

/** @internal Compiler output (`@solidjs/web`): truthy while the running pass is
 * a stale reader of an open hold (D-9). A grouped stateful prop binding then
 * skips an unchanged write, so a sibling's re-run does not put the committed
 * value back over the field (#4872). */
export function heldRead(): number {
  return (context as Computed<any>)._flags & REACTIVE_FRAME_READ;
}

/** A first answer staged this flush and re-asked in it (D-22, F-9): a memo
 * with no value derives from that answer once, as a flush of the answer
 * alone would have let it, then waits on the re-ask. One served pass a
 * flush (`_served`), or a pass that throws anyway re-runs without end. Not a
 * render effect or a held node. Out of line, so `read` gains a call only
 * where a pending read throws. */
function servesStaged(c: Computed<any>, el: Computed<any>) {
  return (
    c._statusFlags & el._statusFlags & STATUS_UNINITIALIZED &&
    el._pendingValue !== NOT_PENDING &&
    !(el._config & (CONFIG_HELD | CONFIG_STAGED_ERROR)) &&
    !(c as any)._type &&
    (c._flags & REACTIVE_MISSED_WAKE ||
      (c._pendingValue === NOT_PENDING &&
        c._x?._served !== clock &&
        (!(c._statusFlags & STATUS_PENDING) ||
          c._x?._pendingSources?.delete((el._x!._error as NotReadyError).source)) &&
        ((ext(c)._served = clock), (c._flags |= REACTIVE_MISSED_WAKE))))
  );
}

/** Writes that net to the committed value are no proposal (D-8). `Object.is`
 * too, for signed zeros; `===` keeps an accepted NaN rewrite a proposal. */
const nets = (el: any): boolean =>
  el._pendingValue === el._value && Object.is(el._pendingValue, el._value);

export function read<T>(el: Signal<T> | Computed<T>): T;
// Typed `any` so `el` needs no cast alias: an alias the minifier keeps.
export function read<T>(el: any): T {
  if (__DEV__) devRead(el);

  let c = context;
  if ((c as Root)?._root) c = (c as Root)._parentComputed;
  if (ahead) return screenRead(el, c) as T;
  if (probe) {
    const v = probeHook!(el, c, false);
    if (v !== NOT_PENDING) return v as T;
  }
  if (aheadHook && el._config & (CONFIG_COVERED | CONFIG_AHEAD)) {
    // A read outside any pass sees a guess from its flush, shown or not (F-11).
    if (!c) return GlobalQueue._covered(el) as T;
    // Only the guess's own hold reads the truth beneath it; any other pass reads the screen (S-57).
    if (GlobalQueue._outside(el, c as Computed<any>, tracking))
      return (
        tracking && link(el, c as Computed<any>),
        (c._config & CONFIG_AUTHORITATIVE ? el._pendingValue : el._value) as T
      );
  }

  if (typeof el._fn === "function") prepareComputed(el as Computed<unknown>, false);

  if (
    !el._fn &&
    el._x?._snapshotValue === undefined &&
    !snapshotCaptureActive &&
    (!unflushedStaged || el._pendingValue === NOT_PENDING) && // lanes: the slow path's one arm
    (!__DEV__ || !strictRead)
  ) {
    if (c) {
      if (tracking) link(el, c as Computed<any>);
      // A pass that reads a held value joins its hold, tracked or not (D-1): a
      // mainline derivation of a held write would tear (F-1). A first pass that
      // did is born held (F-7). Frame-only readers (D-29) and frame readers
      // (`frameRead`, D-25) see the committed value instead.
      if (el._config & CONFIG_HELD && !(c._config & CONFIG_CHILDREN_FORBIDDEN)) {
        if (frameRead(c as Computed<any>, el)) {
          return el._value as T;
        }
      }
    }
    if (!c || el._pendingValue === NOT_PENDING || c._config & CONFIG_CHILDREN_FORBIDDEN) {
      return el._value as T;
    }
    // Writes that netted are no proposal (D-8): not a read of the future, nor a
    // stale verdict read to re-run at the landing (#4485). `Object.is` too, for
    // signed zeros; `===` keeps an accepted NaN rewrite a proposal.
    const netted = nets(el);
    // Lane work over a folded lane, once the frame has a transaction, reads the
    // screen (D-34).
    if (netted) {
      return el._value as T;
    }
    stagedRead(c as Computed<any>);

    return el._pendingValue as T;
  }

  if (
    __DEV__ &&
    el._statusFlags & STATUS_PENDING &&
    ((strictReadActive() && strictRead) || (strictPending && el._parent === context))
  )
    throwPendingUntrackedRead(((strictReadActive() && strictRead) || strictPending) as string, {
      ownerId: c?.id,
      ownerName: (c as any)?._name,
      nodeName: (el as any)?._name
    });

  // Decided after the pull below: a pull can join (D-25).
  let committed = false;
  // Only a re-read retries an errored source (F-9).
  let reread: unknown;
  if (c) {
    if (tracking) {
      reread = link(el, c as Computed<any>);
      if ((el as Computed<unknown>)._fn) {
        pullComputed(el, c as Computed<any>);
      }
    }

    // A node born into the future has no committed value: every reader derives
    // from the future, a render effect included (D-1, F-7).
    // A staging that nets to the committed value is no proposal (D-8): the
    // reader reads the screen and joins nothing (G2, #4427).
    if (el._config & CONFIG_HELD && !(c._config & CONFIG_CHILDREN_FORBIDDEN) && !nets(el)) {
      if (el._statusFlags & STATUS_UNINITIALIZED) joinPass(c as Computed<any>, el);
      else committed = frameRead(c as Computed<any>, el);
    }
  }

  // Ahead of the snapshot serve: hydrating or not, a body's direct read is
  // wrong the same way (#3675).
  if (__DEV__ && strictRead && strictReadActive())
    warnStrictReadUntracked(strictRead, {
      ownerId: c?.id,
      ownerName: (c as any)?._name,
      nodeName: (el as any)?._name
    });

  // A hydration claim is served the value the server rendered with, and
  // replays at the scope's release. An errored node still throws below.
  if (snapshotCaptureActive && c && (c as Computed<any>)._config & CONFIG_IN_SNAPSHOT_SCOPE) {
    const sv = el._x?._snapshotValue;
    if (sv !== undefined && !(el._statusFlags & STATUS_ERROR)) {
      const snapshot = sv === NO_SNAPSHOT ? undefined : sv;
      const current = el._pendingValue !== NOT_PENDING ? el._pendingValue : el._value;
      // A ref's own read is one-shot: re-running its creating pass would
      // rebuild the served node (#5232).
      if (current !== snapshot && (context !== refOwner || tracking))
        (c as Computed<any>)._flags |= REACTIVE_SNAPSHOT_STALE;
      return snapshot as T;
    }
  }

  if (el._statusFlags & STATUS_PENDING && !committed) {
    // Untracked, an uninitialized node has nothing to serve and throws. A
    // frame-only reader sees the frame (D-29), and so does a ref callback's
    // own read: a ref is imperative, like an event handler (F-1, #5098).
    if (c) {
      if (__DEV__ && c._config & CONFIG_CHILDREN_FORBIDDEN) {
        const message =
          "[PENDING_ASYNC_FORBIDDEN_SCOPE] Reading a pending async value inside createTrackedEffect or onSettled serves the committed value (and throws while uninitialized). " +
          "Use createEffect instead which supports async-aware reactivity.";
        reportDiagnostic(
          emitDiagnostic(
            {
              code: "PENDING_ASYNC_FORBIDDEN_SCOPE",
              kind: "async",
              severity: "warn",
              message,
              ownerId: c.id,
              ownerName: (c as any)._name,
              nodeName: (el as any)?._name
            },
            c
          )
        );
      }
      if (
        !(c._config & CONFIG_CHILDREN_FORBIDDEN || (refOwner !== 0 && !tracking)) ||
        el._statusFlags & STATUS_UNINITIALIZED
      ) {
        if (netHook && servesStaged(c as Computed<any>, el)) return el._pendingValue as T;
        // A question this batch asked is its hold from the write (X6): a pass
        // that read a newer value ahead reads the screen here and re-derives
        // at the landing (G2). One that read ahead only of flights holds (#4661).
        if (
          probeHook &&
          tracking &&
          !(c as any)._type &&
          readsAhead(c) &&
          readNewer(c as Computed<any>) &&
          !(el._statusFlags & STATUS_UNINITIALIZED) &&
          !(el._config & CONFIG_HELD)
        ) {
          joinFuture(null);
          staleReader(c as Computed<any>, flushTransaction!);
          return el._value as T;
        }
        // A user effect that asks `isPending` beside a flight no hold has shows the
        // screen with its verdict: no render effect waits, so nothing holds it (F-2, D-23).
        if (
          probeHook &&
          tracking &&
          (c as any)._type === EFFECT_USER &&
          c._config & CONFIG_VERDICT &&
          !(c._statusFlags & (STATUS_ERROR | STATUS_PENDING)) &&
          !flushTransaction &&
          !(el._statusFlags & STATUS_UNINITIALIZED) &&
          !(el._config & CONFIG_HELD)
        )
          return el._value as T;
        // An untracked read of a pending node still re-runs its reader when it
        // settles, unless nobody reads (`spectating`, #3528) or it reads itself.
        if (!tracking && !spectating && el !== c) link(el, c as Computed<any>);
        if (__DEV__) noteThrownRead(el, el._x?._error);
        throw el._x?._error;
      }
    } else if (el._statusFlags & STATUS_UNINITIALIZED) {
      throw el._x?._error;
    }
  }
  // An errored derive throws for every reader, memo parity (D-41, #2897).
  if ((el as Computed<any>)._fn && (el as Computed<any>)._statusFlags & STATUS_ERROR) {
    // Only a re-read retries an errored source (F-9): tracked, by a pass whose
    // last pass read it (#5002), on a later cycle, and not by a zombie, whose
    // retry livelocked the live frame's readers (S-58, #4405).
    if (
      reread &&
      (el as Computed<any>)._time < clock &&
      !((el as Computed<any>)._flags & REACTIVE_ZOMBIE)
    ) {
      recompute(el as Computed<unknown>);

      return read(el);
    }
    // A staged error is this flush's answer (D-41): a reader served the staging
    // throws it and stages its own; one served the screen throws the shown one
    // (#4404).
    if (!committed && el._config & CONFIG_STAGED_ERROR) serve(el, c as Computed<any> | null);
    if (__DEV__) noteThrownRead(el, (el as Computed<any>)._x?._error);
    throw (el as Computed<any>)._x?._error;
  }

  // A reader served the screen throws the shown error (D-41).
  if (committed || !c) throwShown(el);
  const value = serve(el, committed ? null : (c as Computed<any> | null)) as T;
  if (
    !c &&
    typeof el._fn === "function" &&
    el._config & CONFIG_AUTO_DISPOSE &&
    !(el._statusFlags & STATUS_PENDING) &&
    !el._subs
  ) {
    // Deferred: an inline unobserved() made consecutive untracked reads answer
    // differently with no write between (#3078). The flush sweep reclaims it.
    dormantNodes.add(el as Computed<unknown>);
    schedule();
  }
  return value;
}

/** A reader served the screen reads a shown error until its replacement
 * commits (D-41). */
function throwShown(el: Signal<any> | Computed<any>): undefined {
  if (el._x?._shownError) {
    if (__DEV__) noteThrownRead(el, el._x._shownError);
    throw el._x._shownError;
  }
}

/** The value reader `c` (null: untracked) is served from `el`; read's fast
 * block keeps its trivial ternary for speed. */
export function serve(el: Signal<any> | Computed<any>, c: Computed<any> | null): unknown {
  // A node born staged has no committed value: an untracked, bookkeeping or
  // frame-only reader has nothing to serve and holds (F-9, D-29). A ref born
  // into this node's hold reads it as the hold's own work (D-25, #4767); one
  // mounted outside must not see it ahead of the commit (F-7).
  if (
    el._pendingValue !== NOT_PENDING &&
    (el as Computed<any>)._statusFlags & STATUS_UNINITIALIZED &&
    (!c || spectating || c._config & CONFIG_CHILDREN_FORBIDDEN)
  ) {
    if (refOwner !== 0) {
      const pass = creatorPass(context);
      if (pass && el._config & CONFIG_HELD && bornInto(pass, txOf(el))) {
        return el._pendingValue;
      }
    }
    if (__DEV__) {
      const e = new NotReadyError(null);
      noteThrownRead(el, e);
      throw e;
    }
    throw new NotReadyError(null);
  }
  const u = c && unflushedStaged ? unflushedValue(el) : NOT_PENDING;
  if (u !== NOT_PENDING) {
    markLateLinker(c!);

    return u;
  }
  if (readerSeesCommitted(el, c)) {
    return el._value;
  }
  // Writes that netted are no proposal (D-8, #4452), as in read's fast block.
  if (
    !(__DEV__ && strictRead) ||
    (el as Computed<any>)._fn ||
    el._pendingValue !== el._value ||
    !Object.is(el._pendingValue, el._value)
  )
    stagedRead(c!, el);
  if (el._config & CONFIG_STAGED_ERROR) {
    if (__DEV__) noteThrownRead(el, el._pendingValue);
    throw el._pendingValue;
  }

  return el._pendingValue;
}

/** A pass read a staging of this flush: the seam decides (D-25). Lane work
 * too: if the flush parks, the pass re-derives on the committed world and
 * its lane waits that round, so the held write never shows through it. A
 * folded lane only before the frame has a transaction (D-34). Not a node
 * born staged: a re-run would read the same staging every round (#3969). */
export function stagedRead(c: Computed<any>, el?: Signal<any> | Computed<any>): void {
  if (!((el as Computed<any> | undefined)?._statusFlags! & STATUS_UNINITIALIZED)) {
    c._flags |= REACTIVE_STAGED_READ;
  }
}

export function ownedScopeWriteMessage(owner: Owner): string {
  const name = (owner as any)._name;
  return name
    ? `${REACTIVE_WRITE_IN_OWNED_SCOPE_SIGNAL_MESSAGE} (in ${name})`
    : REACTIVE_WRITE_IN_OWNED_SCOPE_SIGNAL_MESSAGE;
}

/** A write inside a recompute outside a flush is promoted at that pass's end. */
export function notePromotedWrite(el: Signal<any> | Computed<any>): void {
  if (globalQueue._running || el._config & CONFIG_PROMOTED) return;
  el._config |= CONFIG_PROMOTED;
  promotedWrites.push(el);
}

/** The first write during snapshot capture to a plain user signal records the
 * pre-write value. Async landings reveal, and projection leaves are their
 * compute's, so neither qualifies. */
export function captureWriteSnapshot<T>(el: Signal<T> | Computed<T>, current: T): void {
  if (
    el._config & CONFIG_NO_SNAPSHOT ||
    (el as Computed<T>)._fn !== undefined ||
    el._x?._snapshotValue !== undefined
  )
    return;
  takeSnapshot(el, current);
}

function takeSnapshot<T>(el: Signal<T> | Computed<T>, value: T): void {
  ext(el)._snapshotValue = value === undefined ? NO_SNAPSHOT : value;
  el._config |= CONFIG_HAS_SNAPSHOT;
  snapshotSources!.add(el);
}

/** Called before every signal or store write while set. The server-components
 * client mounts still-deferred slots before a write applies, then clears it. */
export let writeHook: ((node?: object) => void) | null = null;
/** @internal */
export function setWriteHook(hook: ((node?: object) => void) | null): void {
  writeHook = hook;
}

/** The one guarded comparator call. A comparator that read unresolved async
 * reports a change (#4111); any other throw is `el`'s error, routed to its
 * boundary and answered "same" (D-38, #2837).
 * @internal */
export function isSame(el: Signal<any>, a: unknown, b: unknown): unknown {
  if (el._equals === isEqual) return a === b;
  try {
    return el._equals && el._equals(a, b);
  } catch (e) {
    // A comparator's throw is `el`'s, not a catch in the running pass (D-42).
    if (__DEV__) forgetThrownRead();
    // (On a held node it is the staged answer, shown at the reveal, D-41.)
    if (!(e instanceof NotReadyError))
      return (
        (aheadHook && (el as Computed<any>)._fn && stageError(el as Computed<any>, e)) ||
          notifyStatus(el as Computed<any>, STATUS_ERROR, e),
        true
      );
  }
}

/** Observe: the async node landing through `setSignal`, and whether it passed
 * the equality gate. */
let landing: object | null = null;
let landed = false;

/** Observe: the landing reports this write as `asyncLanded`, not `write`. */
export function landThroughSetSignal(el: Computed<any>, value: unknown): boolean {
  // Saved, not reset: a nested landing must not clear the outer's.
  const outerLanding = landing;
  const outerLanded = landed;
  landing = el;
  landed = false;
  try {
    setSignal(el, () => value);
    return landed;
  } finally {
    landing = outerLanding;
    landed = outerLanded;
  }
}

export function setSignal<T>(el: Signal<T> | Computed<T>, v: T | ((prev: T) => T)): T {
  if (writeHook !== null) writeHook(el);
  // What a pass over the screen writes is that signal's value in the lane (F-11).
  if (aheadHook && ahead && !(el as Computed<T>)._fn) {
    const w = GlobalQueue._wrote(el, v, passing!);
    if (w !== NOT_PENDING) return w as T;
  }
  const owned = __DEV__ && !(el._config & CONFIG_OWNED_WRITE) && ownedScope();
  if (__DEV__ && owned) {
    emitDiagnostic({
      code: "REACTIVE_WRITE_IN_OWNED_SCOPE",
      kind: "write",
      severity: "error",
      message: REACTIVE_WRITE_IN_OWNED_SCOPE_SIGNAL_MESSAGE,
      ownerId: owned.id,
      ownerName: (owned as any)._name,
      nodeName: (el as any)._name,
      data: { operation: "setSignal" }
    });
    throw new Error(ownedScopeWriteMessage(owned));
  }

  const currentValue = el._pendingValue === NOT_PENDING ? el._value : (el._pendingValue as T);

  if (typeof v === "function") v = (v as (prev: T) => T)(currentValue);

  // A write to a held slot is a second proposal: the writer's tick joins the
  // hold, before the equality gate (D-8).
  if (el._config & CONFIG_HELD) joinFuture(txOf(el));
  // The first commit has no previous value: the comparator never sees
  // `undefined`. A write over a shown error is a change (D-41). `custom` is
  // taken once for the gate and the netting so the default `===` runs inline
  // (CodSpeed `propagation: avoidable`); without `netHook` it is `null` and
  // the netting folds away.
  const custom = netHook ? el._equals !== isEqual : null;
  const valueChanged =
    !!((el as Computed<T>)._statusFlags & STATUS_UNINITIALIZED) ||
    !!el._x?._shownError ||
    (custom === false ? currentValue !== v : !isSame(el, currentValue, v));
  if (!valueChanged) return v;

  // Observe: a committed write begins a re-run chain; a landing reports itself.
  if (__OBSERVE__ && attrHooks !== null) {
    if (el === landing) landed = true;
    else attrHooks.write(el, currentValue, v);
  }

  // A write during snapshot capture to a source created before capture
  // captures the pre-write value now, so claims keep the server's value and
  // replay at release. Store leaves qualify too.
  if (snapshotCaptureActive) captureWriteSnapshot(el, currentValue);

  const wasStaged = el._pendingValue !== NOT_PENDING;
  if (!wasStaged) queuePendingNode(el);
  // F-10: a held node rewritten outside a flush keeps its flushed staging.
  else if (el._config & CONFIG_HELD && !globalQueue._running) stashFlushed(el);
  // A staged rewrite equal to the committed value nets to it (D-8, #4483);
  // under the default comparator `v` already is the committed object.
  el._pendingValue =
    custom &&
    wasStaged &&
    !((el as Computed<T>)._statusFlags & STATUS_UNINITIALIZED || el._x?._shownError) &&
    isSame(el, el._value, v)
      ? el._value
      : v;
  // A cold helper keeps setSignal within every setter's inlining budget.
  if (__DEV__) devTrackHeldPending(el);
  if (context !== null) notePromotedWrite(el);

  // `_time` is computed-only: writing it on a signal forks the lean shape.
  if ((el as any)._fn !== undefined) el._time = clock;
  // A re-write whose subscribers were walked with nothing recomputed or linked
  // since re-stages and stops: the walk is idempotent.
  if (wasStaged && el._notifiedAt === notifyEpoch) return v;
  insertSubs(el);
  schedule();
  return v;
}

/** User-facing setter for the memo form of `createSignal(fn)`. The write
 * stages like any other, and a later source change re-derives with it as
 * `prev` (D-8, CS-R31). REACTIVE_MANUAL_WRITE marks it a user proposal until
 * a pass re-derives it or the commit lands it. */
export function setMemo<T>(el: Computed<T>, v: T | ((prev: T) => T)): T {
  // Is `el`'s staging a derivation another transaction holds? Then a setter
  // composes on the committed frame it was written against and becomes `prev`
  // for the hold's re-derivation (D-8, #3612).
  const held =
    el._config & CONFIG_HELD &&
    !(el._flags & REACTIVE_MANUAL_WRITE) &&
    txOf(el) !== flushTransaction;
  if (held && typeof v === "function") {
    const value = (v as (prev: T) => T)(el._value);
    v = () => value;
  }
  // A write replaces a failed derivation's outcome without re-running `_fn`,
  // so clear STATUS_ERROR here (#4110). The error shows until the write
  // commits (D-41).
  if (el._statusFlags & STATUS_ERROR) {
    el._x!._shownError = el._x!._error;
    notifyStatus(el, STATUS_NONE);
  }
  v = setSignal(el, v);
  // A write replaces a staged error (D-41).
  el._config &= ~CONFIG_STAGED_ERROR;
  if (held) {
    // The staging it replaced came from inputs the writer never saw: the hold
    // re-derives over the write (D-8).
    el._flags = (el._flags & ~REACTIVE_CHECK) | REACTIVE_DIRTY;
    insertIntoHeap(el, dirtyQueue);
    schedule();
  } else if (el._pendingValue !== NOT_PENDING) el._flags |= REACTIVE_MANUAL_WRITE;
  return v;
}

/**
 * Executes `fn` with the given `owner` set as the current owner. Any reactive
 * primitives (`createSignal`, `createMemo`, `createEffect`, `onCleanup`,
 * `cleanup`, etc.) created inside `fn` are attached to that owner, so they
 * are disposed when the owner is disposed.
 *
 * The classic pattern: capture the current owner with `getOwner()` inside a
 * component, then re-enter it from a callback (event handler, async resolve,
 * setTimeout) so disposables created in the callback get cleaned up with the
 * component.
 *
 * @example
 * ```ts
 * function delayed<T>(ms: number, fn: () => T) {
 *   const owner = getOwner();
 *   setTimeout(() => runWithOwner(owner, fn), ms);
 * }
 * ```
 */
export function runWithOwner<T>(owner: Owner | null, fn: () => T): T;
// `arg` is `createRoot`'s only: `fn(arg)` without a closure per root. Not in the public type.
export function runWithOwner(owner: Owner | null, fn: (arg?: unknown) => unknown, arg?: unknown) {
  if (__DEV__ && owner && (owner as any)._flags & REACTIVE_DISPOSED) {
    const message =
      "[RUN_WITH_DISPOSED_OWNER] runWithOwner called with a disposed owner. Children created inside will never be disposed.";
    reportDiagnostic(
      emitDiagnostic(
        {
          code: "RUN_WITH_DISPOSED_OWNER",
          kind: "owner",
          severity: "warn",
          message,
          ownerId: owner.id,
          ownerName: (owner as any)._name
        },
        owner
      )
    );
  }
  // Dev: a re-entry into a strict ancestor of the running owner reports the
  // first node it creates directly under that ancestor (RUN_WITH_ANCESTOR_OWNER,
  // owner.ts `inheritId`).
  let prevEntry: Owner | null | undefined;
  if (__DEV__ && owner && context) {
    let o = context._parent;
    while (o && o !== owner) o = o._parent;
    if (o) prevEntry = setAncestorEntry(owner);
  }
  const oldContext = context;
  const prevTracking = tracking;
  context = owner;
  tracking = false;
  try {
    return arg === undefined ? fn() : fn(arg);
  } finally {
    context = oldContext;
    tracking = prevTracking;
    if (__DEV__ && prevEntry !== undefined) setAncestorEntry(prevEntry);
  }
}

export function staleValues<T>(fn: () => T, set = true): T {
  const prevStale = stale;
  stale = set;
  try {
    return fn();
  } finally {
    stale = prevStale;
  }
}

/** Core half of `refresh()` (signals.ts): marks the next recompute a quiet
 * re-ask and schedules it. `check`: the owned-scope check alone, the mark
 * coming after the answer out lands (#5094). */
export function markRefresh(node: Computed<any>, check?: boolean): void {
  const owned = __DEV__ && !((node._config ?? 0) & CONFIG_OWNED_WRITE) && ownedScope();
  if (__DEV__ && owned) {
    emitDiagnostic({
      code: "REACTIVE_WRITE_IN_OWNED_SCOPE",
      kind: "write",
      severity: "error",
      message: REACTIVE_WRITE_IN_OWNED_SCOPE_REFRESH_MESSAGE,
      ownerId: owned.id,
      ownerName: (owned as any)._name,
      nodeName: (node as any)._name,
      data: { operation: "refresh" }
    });
    throw new Error(REACTIVE_WRITE_IN_OWNED_SCOPE_REFRESH_MESSAGE);
  }
  if (!check && typeof node._fn === "function" && !(node._flags & REACTIVE_DISPOSED)) {
    // A refresh in a manual write's frame re-asks with the write as `prev`
    // (D-8, #3026). The next pass's flight is a quiet re-ask (F-9), unless an
    // input changed this tick.
    node._flags =
      (node._flags & ~REACTIVE_CHECK) |
      REACTIVE_DIRTY |
      (node._flags & (REACTIVE_DIRTY | REACTIVE_CHECK | REACTIVE_IN_HEAP) ? 0 : REACTIVE_REASK);
    // Observe: a refresh is a root cause; the run points here.
    if (__OBSERVE__ && attrHooks !== null) attrHooks.refreshed(node);
    insertIntoHeap(node, dirtyQueue);
    schedule();
  }
}
