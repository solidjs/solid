/** Boundaries — the display consumers between a frame reader and the root:
 * `createLoadingBoundary` (`<Loading>`) and `createErrorBoundary`
 * (`<Errored>`).
 *
 * A boundary is an owner whose context names it (`BOUNDARY`), so every node
 * created under it finds it in O(1) and the enclosing boundaries through
 * `_parent`; a `tree` (the content, flattened) and an `output` that shows
 * the tree or the fallback. The output is a frame reader (CONFIG_REDERIVE):
 * status reaching it from its content re-derives it instead of marking it,
 * and its pass decides.
 *
 * Status: `GlobalQueue.notify` asks `catchStatus` before the root. The
 * nearest collecting boundary of that status records the reader and shows
 * its fallback, and the root never hears of it: a fallback-caught flight
 * holds nothing (F-3, F-5). A loading boundary showing content forwards.
 *
 * The hold asks `hiddenBy`: a reader behind any fallback is not on screen
 * and holds nothing (F-3).
 *
 * Reveal: the seam (`boundarySeam`) drops readers that settled, died, or
 * landed and committed; a fallback with none left re-derives its output. A
 * held reader is not settled: the content reveals at the commit (#3540).
 *
 * `on` (loading only): a pass of it after the mount arms the boundary for
 * the flush; anything pending under it is collected and the fallback shows
 * with the change's frame (D-17). */
import {
  CAUGHT_REARMED,
  CONFIG_REDERIVE,
  CONFIG_STAGED_ERROR,
  CONFIG_FRAME,
  CONFIG_HELD,
  CONFIG_PROBES,
  CONFIG_STAGED,
  EFFECT_RENDER,
  EFFECT_TRACKED,
  EFFECT_USER,
  REACTIVE_DISPOSED,
  REACTIVE_ZOMBIE,
  NOT_PENDING,
  STATUS_ERROR,
  STATUS_PENDING,
  STATUS_UNINITIALIZED
} from "./core/constants.js";
import {
  computed,
  read,
  recompute,
  runWithOwner,
  setSignal,
  signal,
  untrack
} from "./core/core.js";
import { emitDiagnostic, forgetThrownRead, reportDiagnostic } from "./core/dev.js";
import { NotReadyError, unwrapStatusError } from "./core/error.js";
import { isThenable } from "./core/async.js";
import { reportClientError } from "./core/error-hooks.js";
import { link } from "./core/graph.js";
import { enqueueSub } from "./core/heap.js";
import { cleanup, createOwner, dispose, getOwner } from "./core/owner.js";
import {
  clock,
  ahead,
  flushTransaction,
  globalQueue,
  haltReactivity,
  haltReactivityAt,
  heldUnder,
  joinFuture,
  schedule,
  txOf,
  unhold,
  type Transaction,
  installBoundaryHooks,
  swapHook
} from "./core/scheduler.js";
import { attrHooks } from "./core/attribution-hooks.js";
import type { Computed, Owner, Signal } from "./core/types.js";
import { flatten } from "./flatten.js";
import { accessor, type Accessor } from "./signals.js";

interface Boundary {
  /** STATUS_PENDING (loading) or STATUS_ERROR. */
  _type: number;
  _parent: Boundary | null;
  _owner: Owner;
  _tree: Computed<any>;
  /** Null during the output's first pass (its post-check decides then). */
  _output: Computed<any> | null;
  /** Frame readers under it carrying its status: caught, or (loading,
   * showing content) forwarded — the `on` re-arm collects those. Each maps
   * to what it waits on: itself, or (error) the source that threw. */
  _readers: Map<Computed<any>, Computed<any>>;
  /** Loading: has shown content. Fresh again after an `on` re-arm found
   * something pending. */
  _initialized: boolean;
  /** Loading: `on` changed this flush — collecting until the seam. */
  _armed: boolean;
  /** DEV: the arm was display-ahead (a lane) — the fallback shows now,
   * whatever holds the frame; no LOADING_ON_OUTSIDE_HOLD report. */
  _ahead?: boolean;
  /** The output's last pass chose the fallback: readers under it are off
   * screen (`hiddenBy`). */
  _fallback: boolean;
  /** User effects whose run came due behind the fallback: re-queued at the
   * reveal (`heldRun`). */
  _runs: Set<Computed<any>> | null;
  /** Reveal order (reveal.ts): the controller that owns this slot until it
   * has shown content, and the state it forces — the fallback (`_gated`),
   * or nothing at all (`_collapsed`). */
  _reveal: object | null;
  _gated: boolean;
  _collapsed: boolean;
  _error: Signal<unknown> | null;
  _show: (b: Boundary) => unknown;
  /** The fallback's own computed, in its own scope like `Show`'s function
   * child: instantiated once per show and kept across the output's
   * re-derives while it shows (#3991). */
  _fb: Computed<unknown> | null;
  /** Held writes a first load waits on only while a render effect outside
   * shows the frame before them (`shownOutside`): re-checked each seam. */
  _outside?: Set<Computed<any>>;
  /** Error boundary: the readers whose recovery a hold keeps; the screen still
   * shows their error (D-41). */
  _left?: Map<Computed<any>, Computed<any>>;
  /** `on` armed it and the display has not looked yet. */
  _asked?: Computed<any>;
  /** The base graph's state, on the state of another execution of the output. */
  _of?: Boundary;
  /** Whether the screen shows the fallback while a pass of the output is held. */
  _was?: boolean;
}

/** Context key: the nearest boundary of a node, inherited at creation. */
const BOUNDARY = Symbol(__DEV__ ? "boundary" : "");
/** Context key: the reveal controller a Loading boundary created here is a
 * slot of (reveal.ts); a boundary clears it for its content — only direct
 * children are slots. */
export const REVEAL = Symbol(__DEV__ ? "reveal" : "");

/** Reveal order (reveal.ts), installed when something imports
 * `createRevealOrder`: a Loading boundary registers as a slot of the
 * controller in its context, tells it when its readiness changed, and
 * leaves it when it has shown content. */
export interface RevealHooks {
  _register(controller: object, b: Boundary): void;
  _unregister(controller: object, b: Boundary): void;
  _changed(controller: object): void;
}
// Every call site checks the hooks themselves first (not only the slot or
// controller, which are never set without them): a build that does not
// import `createRevealOrder` folds the reveal-order arms away.
export let revealHooks: RevealHooks | null = null;
export function setRevealHooks(h: RevealHooks): void {
  revealHooks = h;
}
export type { Boundary };

/** Boundaries with readers to sweep (or an arm to resolve) at the seam. */
const collecting = new Set<Boundary>();

const boundaryOf = (node: Owner): Boundary | undefined => {
  const b = node._context[BOUNDARY] as Boundary | undefined;
  return b && at(b, node);
};

/** Whether the screen shows `b`'s fallback. */
const showsFallback = (b: Boundary): boolean =>
  b._output !== null && b._output._config & (CONFIG_HELD | CONFIG_STAGED) && b._was !== undefined
    ? b._was
    : b._fallback;

/** `b` as `node`'s execution has it. A boundary has one state for each execution
 * of its output, which starts as the screen's and ends with it: `make` gives the
 * output an execution there. */
function at(b: Boundary, node: any, make?: boolean): Boundary {
  const o = b._output;
  if (o === null || ahead === null || !ahead._beside(node) || ahead._beside(o)) return b;
  const f = ahead._execution(o, node, make || !!(o._config & CONFIG_HELD)) as any;
  return f === o ? b : (f._bounds ??= state(b, f));
}
const errorOf = (b: Boundary): unknown =>
  b._error!._pendingValue !== NOT_PENDING ? b._error!._pendingValue : b._error!._value;
/** Whether the hold that answers what `r` failed on is still to land. */
const recovers = (r: Computed<any>, s: Computed<any>): boolean =>
  !(r._flags & REACTIVE_DISPOSED) && (!!(r._config & CONFIG_HELD) || !!s._x?._shownError);
function state(b: Boundary, output: Computed<any>): Boundary {
  const shows = showsFallback(b);
  const s: Boundary = {
    ...b,
    get _parent() {
      return b._parent && at(b._parent, output);
    },
    _of: b,
    _error: b._error && signal<unknown>(errorOf(b), ERROR_SIGNAL),
    _output: output,
    _readers: new Map(),
    _armed: false,
    _fallback: shows,
    // Held since its mount, it has shown nothing yet.
    _initialized:
      b._type === STATUS_ERROR ||
      !(shows || (b._was === undefined && b._output!._config & CONFIG_HELD)),
    _runs: null,
    _reveal: null,
    _fb: shows ? b._fb : null,
    _outside: undefined,
    _left: undefined
  };
  for (const [r, x] of b._readers)
    if (!ahead!._shared(r))
      ahead!._screen(r)._statusFlags & b._type && record(s, ahead!._screen(r));
    else if (!(r._config & CONFIG_HELD)) record(s, r, x);
  if (shows && b._left) for (const [r, x] of b._left) if (recovers(r, x)) record(s, r, x);
  (output as any)._ends = () => {
    collecting.delete(s);
    if (s._fb !== null && s._fb !== b._fb) dispose(s._fb);
    for (const n of s._runs ?? []) (b._runs ??= new Set()).add(n);
    if (!b._fallback) release(b);
  };
  return s;
}

/** An error boundary at or above `b` shows its fallback: content under it
 * is not on screen. */
const behindError = (b: Boundary | null): boolean =>
  !!b && ((b._type === STATUS_ERROR && b._fallback) || behindError(b._parent));

/** Catches what reaches it: an error boundary always; a loading one until it
 * has shown content, or while re-armed. Behind an error fallback nothing is
 * on screen, so the error boundary's recovery re-arms the subtree: a loading
 * boundary there has not shown content (D-41, F-4, #4627) — a query; the
 * boundary is fresh again once it catches (`caught`). */
const isCollecting = (b: Boundary): boolean =>
  b._type === STATUS_ERROR || !b._initialized || b._armed || behindError(b._parent);

/** The nearest loading boundary at or above `b` catches what is pending
 * (#4926). */
const freshAbove = (b: Boundary | null): boolean =>
  !!b && (b._type & STATUS_PENDING ? isCollecting(b) : freshAbove(b._parent));

/** The nearest error boundary at or above `b`, if any. */
const erroredOf = (b: Boundary | null | undefined): Boundary | null | undefined =>
  b && b._type !== STATUS_ERROR ? erroredOf(b._parent) : b;

/** The statuses that keep reader `r` of `b`: pending, `b`'s own — for an error
 * boundary, only when no inner error boundary handles `r`'s errors (D-38, F-12)
 * — and, for a loading boundary behind an error fallback, the error of a
 * reader directly under it (an error boundary between them shows that error
 * itself; a held signal it waits on has no context): there is nothing to
 * reveal, the error shows above. Revealing re-derived the content, whose
 * re-read retried the error's source: pending again, caught again, without
 * end (#4870). The error's recovery answers the reader, which reveals it
 * with the recovered content. */
const keeps = (b: Boundary, r: Computed<any>): number =>
  STATUS_PENDING |
  ((
    b._type === STATUS_ERROR
      ? erroredOf(r._context?.[BOUNDARY] as Boundary | undefined)?._owner === b._owner
      : (r._context?.[BOUNDARY] as Boundary | undefined)?._owner === b._owner &&
        behindError(b._parent)
  )
    ? STATUS_ERROR
    : 0);

/** A reader `b` waits on: recorded for its `on`, and `b` visited at the seam. */
function record(b: Boundary, node: Computed<any>, source = node): void {
  b = at(b, node, true);
  b._readers.set(node, source);
  collecting.add(b);
}

/** The reader goes to the fallback: recorded, and the output re-derives
 * (a no-op while the output's own pass is running — its post-check
 * decides). */
function caught(b: Boundary, node: Computed<any>, error?: unknown, source = node): void {
  b = at(b, node, true);
  if (b._type === STATUS_ERROR) {
    // The error's source is the retry target, but the reader's selected
    // outcome owns publication. Do not lose a latest/optimistic lane when
    // converting its error into fallback content.
    // (Only the lane engine makes lanes: without it the clause folds away.)

    // An error boundary waits on what THREW (`StatusError.source`), not on
    // the reader that saw it, while the error is settled only when its
    // source is neither errored nor in flight and the reader is not pending
    // on the answer that replaces it (`prune`) — or when the
    // reader is disposed: a source no live reader holds holds nothing
    // (#4373). A source that died (a memo its reader owned, kept past the
    // pass that disposed it) settles nothing: the reader is waited on.
    // `reset` re-runs the source.
    error ??= node._x?._error;
    source = (error as { source?: Computed<any> })?.source ?? node;
    if (source._flags & REACTIVE_DISPOSED) source = node;
    const caught = unwrapStatusError(error);
    // Subsequent errors update the existing fallback through this signal;
    // its message must publish with the swap, including after a first show.

    if (ahead !== null && b._of && ahead._landing(b._output!)) b._error!._value = caught;
    else setSignal(b._error!, caught);
    // Its swap and its error show with the execution that threw.
    if (ahead !== null && !b._of) (node as any)._tells = b;
    reportClientError(caught, b._owner, source);
  }
  // A loading boundary that catches has not shown content: fresh until it
  // does — already so unless it caught behind an error fallback, which the
  // recovery leaves catching (D-41, #4627); a re-arm's `flip` says it too.
  else b._initialized = false;
  record(b, node, source);
  // A loading boundary behind an error fallback that catches a pending
  // holds nothing above it: the error boundary's recovery shows its
  // fallback beside the recovered content (D-41, #4627).
  if (b._armed) flip(b);
  // Already showing the fallback: one more reader to wait on changes
  // nothing on screen. The fallback is instantiated once per show — a later
  // error reaches it through the `error` accessor, which is why it is one.
  if (!b._fallback) redraw(b);
  if (revealHooks && b._reveal !== null) revealHooks._changed(b._reveal);
}

/** A re-armed boundary found something pending: fresh again, and the swap
 * the arming pass asked for is that pass's lane's (if any): the output is
 * the lane's work from its next pass's head — not a re-pass of the
 * transaction holding its pending content, which would entangle that
 * transaction with the arming frame's (#3540 `on: () => latest(dep)`). */
function flip(b: Boundary): void {
  b._initialized = false;
  const o = b._output!;
  if (o._config & CONFIG_HELD && txOf(o) !== flushTransaction) unhold(o);
}

export function redraw(b: Boundary): void {
  if (b._output !== null && !(b._output._flags & (REACTIVE_DISPOSED | REACTIVE_ZOMBIE))) {
    enqueueSub(b._output);
    schedule();
  }
}

/** `catchHook` (scheduler.ts): status from a frame reader, nearest boundary first.
 * A loading boundary on the way records a pending reader whether or not it
 * catches it (its `on` may collect it later). */
function catchStatus(
  node: Computed<any>,
  flags: number,
  error?: unknown
): boolean | typeof CAUGHT_REARMED {
  // A pass the screen shares with the base graph reports to both.
  const f = ahead !== null && shared(node, flags);
  if (f) catchIn(f, node, flags, error);
  return catchIn(boundaryOf(node), node, flags, error);
}
/** The nearest boundary above `node`, a pass the screen shares, whose screen is an
 * execution of its own. */
function shared(node: Computed<any>, flags: number): Boundary | undefined {
  const own = ahead!._beside(node);
  let near: Boundary | undefined,
    answers = own && !flags;
  for (let b = node._context[BOUNDARY] as Boundary | null | undefined; b; b = b._parent) {
    // What the boundary waits on has an answer on screen (a guess): its output has
    // an execution there too (F-11).
    const n = (node as any)._x?._side?._base;
    if ((answers &&= b._fallback && b._readers.has(n))) at(b, node, true)._readers.delete(n);
    if (b._output) {
      // What a boundary shows depends on its readers, which are not its inputs.
      ahead!._touch(b._output);
      const f = ahead!._screen(b._output) as any;
      if (!own && !near && f !== b._output && ahead!._shared(node))
        near = f._bounds ??= state(b, f);
    }
  }
  return near;
}
function catchIn(
  from: Boundary | undefined,
  node: Computed<any>,
  flags: number,
  error?: unknown
): boolean | typeof CAUGHT_REARMED {
  if (flags === 0) {
    // A status cleared. Judged by the node's status now, against each
    // boundary's own rule (`prune`'s mask) — the error path clears pending
    // first and the node is still errored then. The last reader a fallback
    // waited on settling re-derives the output now, in the same heap (a
    // held reader's landing has joined its transaction, so the content
    // lands with its run, not a round after). Others still waiting: nothing
    // on screen changes, the fallback stays as it is. `node` here is an
    // effect reporting its own status. An error boundary records an effect
    // only while it is errored, and a staged error keeps STATUS_ERROR on a
    // node that had it (`stageError`), so `prune`'s CONFIG_STAGED_ERROR case
    // cannot reach this path (#4364). "Last" is judged as the seam would
    // (`prune`): readers the same held pass disposed — a list re-mapped
    // under its parked pass drops the rows that read the error — are gone,
    // and left for the seam, they revealed the stale content outside the
    // hold (#4526).
    if (collecting.size)
      for (let b: Boundary | null | undefined = from, s: any; b; b = b._parent)
        if (
          // A reader whose first run is still held has nothing on screen yet:
          // the fallback stays until that run commits (F-4, F-7, #5519).
          !(
            ((s = b._readers.get(node))?._statusFlags as number) &
            (keeps(b, node) | STATUS_UNINITIALIZED)
          ) &&
          // A reader that recovers by reading an answer while its source still
          // shows the error keeps the fallback until that commit (D-41, #5517).
          (s === node || !s?._x?._shownError) &&
          b._readers.delete(node) &&
          !prune(b, 0)
        ) {
          if (b._fallback) redraw(b);
          if (revealHooks && b._reveal !== null) revealHooks._changed(b._reveal);
        }
    return false;
  }
  for (let b: Boundary | null | undefined = from; b; b = b._parent) {
    if (!(b._type & flags)) {
      // A pending passing an error fallback by (D-38) is still a reader the
      // content needs: revealed beside its stale value, the frame tears (D-41,
      // F-1, #4592).
      if (b._fallback && b._type > flags) record(b, node);
      continue;
    }
    if (isCollecting(b)) {
      caught(b, node, error);
      return b._armed ? CAUGHT_REARMED : true;
    }
    record(b, node);
  }
  return false;
}

/** The nearest loading boundary that would catch `node` was re-armed this
 * flush. */
function armedOver(node: Computed<any>): boolean | undefined {
  for (let b: Boundary | null | undefined = boundaryOf(node); b; b = b._parent)
    if (b._type & STATUS_PENDING && isCollecting(b)) return b._armed;
}

/** The nearest boundary on `r`'s chain showing its fallback, if any
 * (`hiddenHook`: `r` is behind a fallback). */
function hiddenBy(r: Computed<any>, seen?: Set<Computed<any>>): Boundary | undefined {
  for (let b: Boundary | null | undefined = boundaryOf(r); b; b = b._parent)
    if (b._fallback) return b;
  // An error boundary output passing a pending by (D-38) is on screen only
  // through the render effects it reaches (F-3). Reaching none, or only
  // effects behind fallbacks, it holds nothing (F-4, D-12, #4638); `h` is `1`
  // then. Each node is walked once (`seen`), so a memo lattice costs its size.
  let h: any,
    s = r._subs;
  if (seen || r._config & CONFIG_REDERIVE)
    for (
      seen ||= new Set(), h = (r as any)._type != EFFECT_RENDER;
      s && (h = seen.size == seen.add(s._sub).size || hiddenBy(s._sub, seen));
    )
      s = s._nextSub;
  return h;
}

/** `heldRunHook` (scheduler.ts): a queued run behind a fallback waits for the
 * reveal (F-3). A user effect would read a DOM that is not attached; a
 * render update mounts Portals and head tags outside the hidden subtree. A
 * render effect's first run is synchronous on creation and never comes
 * here. The reveal re-queues the run by type (`release`). */
function heldRun(node: Computed<any>): boolean {
  const b = hiddenBy(node);
  // A swap to the fallback still staged in a hold (an `on` re-arm the
  // frame holds) has not reached the screen: the content is still the
  // display, and a run there — a guess written over it — applies now
  // (D-17, F-1, #4987).
  // So is one whose content a guess lane carries beside it (#4999; lanes
  // only, `laneStageHook`).
  if (b === undefined || b._output!._config & CONFIG_HELD) return false;
  (b._runs ??= new Set()).add(node);
  return true;
}

/** The reveal: the runs held behind the fallback are this flush's, each in
 * its own phase — render updates with the frame that attaches the content,
 * user effects after it. */
function release(b: Boundary): void {
  if (b._runs === null) return;
  for (const n of b._runs) {
    const type = (n as any)._type;
    globalQueue.enqueue(
      type === EFFECT_TRACKED ? EFFECT_USER : type,
      type === EFFECT_TRACKED ? (n as any)._run : n
    );
  }
  b._runs = null;
}

/** `r`, held by error boundary `b` for the error `s` threw, is pending
 * again after `s` answered, and a loading boundary between them that has
 * not shown content catches it: that boundary is its display, beside the
 * recovered content (D-41, F-4, #4627). Not while that boundary's swap to
 * its fallback is staged in a hold (a recovery written in an action's tick):
 * the error stays up until the hold reveals both (D-41, F-1). */
function caughtBelow(b: Boundary, r: Computed<any>, s: Computed<any>): boolean {
  if (!(s._statusFlags & (STATUS_ERROR | STATUS_PENDING) || r._statusFlags & STATUS_ERROR))
    for (
      let l: Boundary | null | undefined = boundaryOf(r);
      l && l._owner !== b._owner;
      l = l._parent
    )
      if (l._type & STATUS_PENDING && isCollecting(l)) return !(l._output!._config & CONFIG_HELD);
  return false;
}

/** `n` reads `s`, directly or through derivations wherever they live (a
 * hoisted memo, a derived store's derive, a loading boundary's output). Each
 * upstream node is walked once (`seen`), so a shared upstream graph costs its
 * size, not its paths. */
function reads(n: Computed<any>, s: Computed<any>, seen?: Set<any>): any {
  for (let l = n._deps, h; l; l = l._nextDep)
    if ((h = l._dep) === s || ((seen ||= new Set()).size < seen.add(h).size && reads(h, s, seen)))
      return 1;
}

/** Drop the readers that settled or died. Settled: a loading reader no
 * longer pending; an error's source neither errored nor in flight, or no
 * longer read by the reader that caught it (D-41, #4644). A held reader is
 * not settled: the content reveals at the commit. A reader pending again
 * after the source that threw answered has no new answer yet: the error
 * stays the display (D-41), unless a loading boundary under the error one
 * catches it (`caughtBelow`, #4627).
 *
 * `pass` 0: a reader clearing asks whether it was the last (`catchStatus`).
 * The first kept reader ends the walk, so a recovery of N readers walks
 * each once (#4526). */
export function prune(b: Boundary, pass?: boolean | 0): number {
  const mask = b._type | STATUS_PENDING;
  for (const [r, s] of b._readers) {
    // A parked reader (zombie) was replaced by the pass that parked it: it
    // waits on nothing that pass shows, as if disposed (#4526, #5459). An
    // error it read stays the display until that pass commits (D-41).
    if (
      !(
        (r._flags | s._flags) & REACTIVE_DISPOSED ||
        (r._flags & REACTIVE_ZOMBIE && !(mask & STATUS_ERROR))
      )
    ) {
      const k = keeps(b, r);
      if (ahead !== null && b._of && b._error && b._of._left?.has(r) && recovers(r, s)) {
        if (pass === 0) break;
        continue;
      }
      // An error staged on its source is not settled: it publishes with the
      // commit (D-41, #4364). Nor a verdict reader queued to re-derive: its pass,
      // not its source's settling, is its answer (F-9, #4568).
      if (
        ((r._statusFlags & k || (s._statusFlags & k && reads(r, s))) &&
          !(mask & STATUS_ERROR && caughtBelow(b, r, s))) ||
        (mask & STATUS_ERROR && s._config & CONFIG_STAGED_ERROR)
      ) {
        if (pass === 0) break;
        continue;
      }
      if (
        (s !== b._tree || b._armed) &&
        s._config & CONFIG_HELD &&
        // What a reader shows ahead of the hold is its own answer.
        !(b._error && ahead !== null && r !== s && !(r._config & CONFIG_HELD))
      ) {
        // Landed, held: the content is that transaction's — the output's
        // pass enters it and the reveal lands with the reader's run. The
        // seam, past its park decision, waits for the commit instead. (A
        // lane's reader reveals with the lane, this round.) A boundary that
        // has not shown content catches it instead: the fallback stays until
        // the reader is committed (#3540: what a fresh boundary catches holds
        // nothing outside it). Not an error boundary (born `_initialized`):
        // what it caught in a hold was that hold's staged error (D-41), and an
        // answer landing in the same hold replaces it there — the content
        // reveals with the commit, and nothing ever shows the superseded
        // error (D-41, #4527).
        if (!pass || !b._initialized) continue;
        joinFuture(txOf(s));
      }
    }
    b._readers.delete(r);
    if (ahead !== null && b._error && !b._of && recovers(r, s)) (b._left ??= new Map()).set(r, s);
  }
  return b._readers.size;
}

/** Reveal order: a slot is ready when its content can show — it has shown
 * content, or nothing under it is unready (the tree neither pending nor
 * born held, no reader waited on). */
export function ready(b: Boundary): boolean {
  return (
    b._initialized ||
    (!(b._tree._statusFlags & STATUS_PENDING) &&
      !(
        b._tree._config & CONFIG_HELD &&
        (b._output === null || b._output._statusFlags & STATUS_UNINITIALIZED)
      ) &&
      prune(b) === 0)
  );
}

/** A render effect outside `b` shows the frame before `t`'s writes: its run
 * waits for `t` (`_queues`) or it re-runs at the landing (`_reruns`), so
 * content `t` holds would show beside that frame (F-1). Display-ahead
 * readers (F-6), readers behind a fallback and what `b`'s fallback owns are
 * not that frame (F-3). */
const shownOutside = (b: Boundary, t: Transaction): unknown =>
  [...t._queues[0], ...t._reruns].some((r: any, o: any) => {
    if (r._type !== EFFECT_RENDER || r._flags & REACTIVE_DISPOSED || hiddenBy(r)) return;
    for (o = boundaryOf(r); o && o._owner !== b._owner; ) o = o._parent;
    if (o) return;
    for (o = r._deps; o; o = o._nextDep) if (o._dep === b._output) return;
    for (o = r._parent; o && o !== b._fb; ) o = o._parent;
    return !o;
  });

/** `boundarySeamHook` (scheduler.ts), end of the seam: readers that settled, died,
 * or landed and committed are dropped; a fallback with none left reveals
 * next round. An arm resolves: nothing collected, nothing happened. */
function boundarySeam(): void {
  for (const b of collecting) {
    const flags = b._output!._flags;
    if (flags & REACTIVE_DISPOSED) {
      collecting.delete(b);
      continue;
    }
    // A parked frame's boundary (zombie) keeps its state for its revival.
    if (flags & REACTIVE_ZOMBIE) continue;
    // A fresh boundary's content that derives from a write a hold keeps
    // reveals with that hold's commit (F-7, D-12): the boundary waits on
    // the held node, kept like a held reader until it commits (`prune`).
    // The node a settled reader reads: an answer staged there — a staged
    // error marks no frame reader (D-41) — left the reader settled on its
    // stale committed value (#4591). The node a first load it waits on
    // reads: the seam keeps a loading source out of every hold (#2937,
    // D-6), so its answer landed mainline, torn from the frame a write's
    // hold keeps on screen (F-1, #4593); under an open action it still
    // reveals at its landing (#2937). Not a held reader: it reveals with its
    // own commit.
    if (!b._initialized) {
      // A wait an open action's write owes only to a reader outside ends
      // when that reader no longer shows the frame (F-3); re-derived below.
      if (b._outside)
        for (const h of b._outside)
          if (!(h._config & CONFIG_HELD) || !shownOutside(b, txOf(h)))
            (b._outside.delete(h), b._readers.delete(h));
      for (const [r] of b._readers)
        for (const n of r._statusFlags & STATUS_PENDING ? r._x?._pendingSources || [] : [r])
          if (!(n._config & CONFIG_HELD))
            for (let d = n._deps; d; d = d._nextDep) {
              const h = d._dep as Computed<any>;
              if (h._config & CONFIG_HELD)
                if (n === r || !txOf(h)._open) record(b, h);
                else if (shownOutside(b, txOf(h)))
                  (record(b, h), (b._outside ||= new Set()).add(h));
            }
    }
    prune(b);
    const o = b._output!;
    // A fallback staged into the very hold its readers landed in folds back:
    // the content is ready when that hold commits (D-17, #4379). A loading
    // fallback only: an error boundary's is that hold's staged error (D-41),
    // and folding back re-derived the output into it every round (#4480).
    if (
      b._type & STATUS_PENDING &&
      !b._initialized &&
      o._config & CONFIG_HELD &&
      [...b._readers].every(
        ([, s]) =>
          !(s._statusFlags & STATUS_PENDING) && s._config & CONFIG_HELD && txOf(s) === txOf(o)
      )
    ) {
      b._readers.clear();
      b._initialized = true;
    }
    if (__DEV__ && b._armed && !b._initialized && !b._ahead) reportOutsideHold(b);
    b._armed = false;
    if (b._readers.size === 0) {
      collecting.delete(b);
      b._outside = undefined;
      if (b._fallback) redraw(b);
      if (revealHooks && b._reveal !== null) revealHooks._changed(b._reveal);
    }
  }
}

/** DEV, at the re-arm that flipped a boundary to its fallback: a source it
 * now waits on is also read by a frame reader outside it — the frame waits
 * on the very source, and the fallback can never be seen. Structural, so
 * reported once, at the change, naming the source; a display-ahead arm
 * (`latest()` in `on`) is the user's choice and not reported. */
function reportOutsideHold(b: Boundary): void {
  // A frame reader of the source outside `b`: a render effect, or another
  // boundary's tree (its output forwards the pending to the frame) — reading
  // it directly or through one pending memo (a boundary's content memo).
  const outside = (reader: Computed<any>, hop: boolean): boolean => {
    if (!(reader._statusFlags & STATUS_PENDING) || reader._flags & REACTIVE_DISPOSED) return false;
    if ((reader as any)._type !== EFFECT_RENDER && boundaryOf(reader)?._tree !== reader) {
      if (hop)
        for (let s = reader._subs; s !== null; s = s._nextSub)
          if (outside(s._sub, false)) return true;
      return false;
    }
    // Behind a fallback, or under a boundary whose output only such content
    // reads — an error boundary built outside `b`: the fallback is seen
    // (D-17, #4639).
    const rb = boundaryOf(reader);
    if (hiddenBy(reader) || (rb?._tree === reader && rb._output && hiddenBy(rb._output)))
      return false;
    for (let o: Boundary | null | undefined = boundaryOf(reader); o; o = o._parent)
      if (o._owner === b._owner) return false;
    return true;
  };
  for (const r of b._readers.keys()) {
    const sources = r._x?._pendingSources;
    if (sources === undefined) continue;
    for (const source of sources) {
      // Only the flight the change itself started (D-17): an outside reader
      // of an earlier write's flight holds nothing the change waits on.
      if (source._time !== clock) continue;
      for (let s = source._subs; s !== null; s = s._nextSub) {
        if (!outside(s._sub, true)) continue;
        const name = (source as any)._name as string | undefined;
        reportDiagnostic(
          emitDiagnostic(
            {
              code: "LOADING_ON_OUTSIDE_HOLD",
              kind: "async",
              severity: "warn",
              message:
                "[LOADING_ON_OUTSIDE_HOLD] `on` re-armed a Loading boundary, but " +
                `${
                  name ? `\`${name}\`` : "a source it is waiting on"
                } is also read outside it and holds the frame: the fallback can never be seen — the frame waits on the very source the boundary is waiting on. ` +
                "Move the outside read under the boundary so one hold owns the data. (Reading `latest()` in `on` shows the fallback now, beside the held frame.)",
              nodeName: name,
              data: { source: name }
            },
            b._owner
          )
        );
        return;
      }
    }
  }
}

/** `on` changed after the mount: fresh again if anything under it is
 * pending now; collecting for the rest of the flush either way. */
function arm(b: Boundary, now: boolean): void {
  if (!b._initialized) {
    // Already re-armed and on its fallback, as the frame's work — and the
    // `on` pass arms again as lane work: its verdict was provisional (a
    // memo of `isPending(m2)` is a watcher until the flush parks, then the
    // holder's verdict lane's — verdict.ts), and the swap it asked for is
    // display-ahead after all (#3528). Re-home the swap: the output re-runs
    // as the lane's, shown now beside the held frame.

    return;
  }
  b._armed = true;
  if (ahead !== null && !b._of) ((b._asked = getOwner() as Computed<any>) as any)._tells = b;
  // The swap is the change's work: the output joins it (D-12, #3540).
  b._output!._config &= ~CONFIG_FRAME;
  // A verdict read in `on` (`isPending`, or a memo of one — #3528's
  // `createMemo(() => isPending(m2))`: the mark carries, core.ts `read`)
  // whose frame has no transaction yet: the swap is still display-ahead — the frame gets one now (it lands
  // at this very seam if nothing holds it), and the swap is its verdict
  // lane's work, shown ahead of the frame's own runs (#3528).

  if (__DEV__) b._ahead = now;
  collecting.add(b);
  const n = b._readers.size;
  if (ahead !== null && b._of)
    // The screen's: what is under it, as the screen has it.
    ahead._pending(b._owner, r => record(b, r));
  else heldUnder(b._owner, flushTransaction, r => record(b, r));
  for (const [r] of b._readers) {
    if (
      b._readers.size !== n ||
      (r._statusFlags & STATUS_PENDING && !(r._flags & REACTIVE_DISPOSED))
    ) {
      // What it collects was forwarded to the boundaries above too; it is this
      // boundary's alone now, the nearest catcher: an outer one re-armed by the
      // same tick does not wait for it (D-12).
      for (let a = b._parent; a !== null; a = a._parent)
        // An outer error boundary keys its readers too, but waits on their
        // sources: a re-armed Loading taking the pending does not settle it.
        if (a._type & STATUS_PENDING) for (const [o] of b._readers) a._readers.delete(o);
      flip(b);
      redraw(b);
      return;
    }
  }
}

/** The error boundary's `reset`: re-run what threw (a comparator throw
 * names a signal — nothing to re-run). */
function reset(b: Boundary): void {
  // A snapshot: a source failing again is caught — and re-added — mid-walk.
  for (const r of new Set(b._readers.values()))
    if (r._fn !== undefined && !(r._flags & REACTIVE_DISPOSED)) recompute(r);
  schedule();
}

/**
 * Dev CHECK: the `on` dependencies evaluated to a function — `<Loading
 * on={route}>` or `on={() => route()}` passes the accessor itself, a stable
 * value that is never called, so nothing is read and the boundary never
 * re-arms. Checked on the first run only: the shape is static.
 */
function reportOnAccessor(b: Boundary): void {
  reportDiagnostic(
    emitDiagnostic(
      {
        code: "LOADING_ON_ACCESSOR",
        kind: "async",
        severity: "warn",
        message:
          "[LOADING_ON_ACCESSOR] A Loading boundary's `on` received a function. `on` takes the " +
          "dependency's value — `on={route()}`, or `on={[query(), page()]}` for several — and an " +
          "accessor passed instead is never called, so nothing is read and the boundary never re-arms."
      },
      b._owner
    )
  );
}

function createBoundary<T>(
  type: number,
  fn: () => T,
  show: (b: Boundary) => T,
  onFn?: () => any
): Accessor<T> {
  if (__DEV__ && !getOwner()) {
    const message =
      "[NO_OWNER_BOUNDARY] Boundaries created outside a reactive context will never be disposed.";
    reportDiagnostic(
      emitDiagnostic({
        code: "NO_OWNER_BOUNDARY",
        kind: "lifecycle",
        severity: "warn",
        message,
        data: { boundaryType: type === STATUS_PENDING ? "loading" : "error" }
      })
    );
  }
  const owner = createOwner();
  const b: Boundary = {
    _type: type,
    _parent: boundaryOf(owner) ?? null,
    _owner: owner,
    _tree: null!,
    _output: null,
    _readers: new Map(),
    // Loading only: an error boundary has no first-content wait (`prune`).
    _initialized: type === STATUS_ERROR,
    _armed: false,
    _fallback: false,
    _runs: null,
    _reveal: null,
    _gated: false,
    _collapsed: false,
    _error: type === STATUS_ERROR ? signal<unknown>(undefined, ERROR_SIGNAL) : null,
    _show: show,
    _fb: null
  };
  const controller = type === STATUS_PENDING ? (owner._context[REVEAL] as object | null) : null;
  if (getOwner())
    cleanup(() => {
      collecting.delete(b);
      if (revealHooks && controller) revealHooks._unregister(controller, b);
    });
  // The `on` dependencies live OUTSIDE the boundary, as the condition of a
  // `<Show>` wrapping it would: created before the owner's context names it.
  // A source of it going pending re-runs it (CONFIG_REDERIVE) rather than
  // marking it: the pass catches the NotReady — it is a notification, it
  // does not suspend the parent — and re-arms.
  if (onFn) {
    let mounted = false;
    const on = runWithOwner(owner, () =>
      computed(() => {
        try {
          const deps = onFn();
          if (__DEV__ && !mounted && typeof deps === "function") reportOnAccessor(b);
        } catch (e) {
          // (D-42, dev: this catch is the re-arm's mechanism, not a user's.)
          if (__DEV__) forgetThrownRead();
          if (!(e instanceof NotReadyError)) {
            if (!globalQueue.notify(getOwner() as Computed<any>, STATUS_ERROR, STATUS_ERROR, e)) {
              if (__DEV__) haltReactivityAt(e, getOwner()!);
              else haltReactivity(e);
              throw e;
            }
            return;
          }
        }
        if (mounted) {
          const s = at(b, getOwner(), true);
          arm(s, !!((getOwner() as Computed<any>)._config & CONFIG_PROBES));
        } else mounted = true;
      })
    );
    on._config |= CONFIG_REDERIVE;
    (on as any)._arms = b;
  }
  const context: Record<symbol | string, unknown> = { ...owner._context, [BOUNDARY]: b };
  if (revealHooks !== null) context[REVEAL] = null;
  owner._context = context;
  const tree = runWithOwner(owner, () => {
    const c = __OBSERVE__ ? computed(fn, { name: "children" }) : computed(fn);
    return __OBSERVE__
      ? computed(() => flatten(read(c)), { name: "boundary" })
      : computed(() => flatten(read(c)));
  });
  b._tree = tree;
  // A slot of the reveal order in its context (reveal.ts): gated until the
  // controller releases it — before the output's first pass.
  if (revealHooks && controller) revealHooks._register(controller, b);
  const base = b;
  const output = computed<T>(
    (): T => {
      // Structure, not a derivation of its content (CONFIG_FRAME, #4283): it
      // reads a hold it is not part of as the screen, as the render effect
      // flattening the same children without a boundary would. Not while a
      // re-arm's swap is the change's work (`arm`), until that swap commits
      // (D-12, #3540).
      const self = getOwner() as Computed<any>,
        b = at(base, self, true),
        tree =
          ahead === null || b === base ? base._tree : (b._tree = ahead._cell(base._tree, self));
      if (
        ahead !== null &&
        !(self._config & (CONFIG_HELD | CONFIG_STAGED) || self._statusFlags & STATUS_UNINITIALIZED)
      )
        b._was = b._fallback;
      // Reading the retained tree need not read the leaf that recovered.
      // Keep the ahead swap's lane for recovery as well as for the fallback;
      // otherwise that successful answer is parked in the input's hold.

      if (!b._armed && !(self._config & CONFIG_HELD)) self._config |= CONFIG_FRAME;
      // Reveal order (reveal.ts): a gated slot shows its fallback — or, in a
      // collapsed tail, nothing — whatever its content's state; the
      // controller is told the pass ran (its readiness may have changed) and
      // releases it in turn.
      if (b._gated) {
        // Linked without being read: the tree settling (or changing)
        // re-derives this pass, which is how the controller hears of it.
        // It may release this very slot (the frontier whose content just
        // settled): the pass goes on to show it — the redraw it asks for is
        // refused mid-pass and not needed.
        link(tree, self);
        if (revealHooks && b._reveal !== null) revealHooks._changed(b._reveal);
        if (b._gated) {
          if (b._collapsed) {
            b._fallback = true;
            return undefined as T;
          }
          return fallback(b);
        }
      }
      // A tree carrying a status is not read: a pending one read as lane work
      // would serve its committed value (D-25) where the swap must still be the
      // fallback. Linked, so its
      // recovery re-derives this pass. A swap to the fallback staged in a hold
      // leaves the content on screen: a lane pass derives it with its guesses
      // (D-17, D-33, F-1, #4999).
      const shown = null;
      const status = tree._statusFlags & (STATUS_PENDING | STATUS_ERROR);
      if (status !== 0) {
        link(tree, self);
        if (status & type) {
          if (isCollecting(b)) {
            caught(b, tree, undefined);
            return fallback(b);
          }
          // Forwarded: a loading boundary showing content keeps it and
          // holds the frame like any reader (recorded for its `on`).
          record(b, tree);
        }
        // An error boundary on its fallback is the display of everything
        // under it (F-3, F-12): a retry pending there (an error returned
        // above, so this status is a pending) keeps the fallback and
        // holds nothing outside it — the recovery re-derives this pass. Not
        // when the loading boundary above has not shown content (fresh, or
        // behind an error fallback, #4627): this fallback was never on
        // screen, and that boundary catches the pending (F-4, #4926).
        if (type === STATUS_ERROR && b._fallback && !shown && !freshAbove(b)) return fallback(b);
        // A pending passes an error boundary by (D-38); an error, a loading one; a
        // loading boundary showing content forwards its pending.
        throw tree._x!._error;
      }
      if (isCollecting(b)) {
        // A boundary mounted over a held value shows its fallback now and the
        // content at the commit (F-7, #3540): entering the transaction would make
        // the output born held. One with a committed value reads a held tree and
        // enters: the landing reveals the content.
        if (
          b._readers.size !== 0 &&
          self._statusFlags & STATUS_UNINITIALIZED &&
          !(self._config & CONFIG_HELD)
        )
          return fallback(b);
        // Readers under it still unready: the fallback, the tree untouched.
        // The seam re-derives this pass when they settle.
        if (prune(b, true) !== 0 && !shown) return fallback(b);
      }
      let value: T;
      try {
        value = read(tree);
        // Returned content that is a store carries its family's error: the
        // probe reads it here, where the boundary catches it (F-12, D-41).
        // Left to `handleAsync`'s probe, it is the output's own error.
        if (b._error) untrack(() => isThenable(value));
      } catch (e) {
        if (e instanceof NotReadyError ? type === STATUS_PENDING : type === STATUS_ERROR) {
          if (isCollecting(b)) {
            // (D-42, dev: the boundary IS the catcher the throw is addressed to.)
            if (__DEV__) forgetThrownRead();
            caught(b, tree, e);
            return fallback(b);
          }
          // Forwarded: a loading boundary showing content keeps it and
          // holds the frame like any reader (recorded for its `on`).
          record(b, tree);
        }
        // A pending passes an error boundary by (D-38).
        throw e;
      }
      // Readers under it still unready: the fallback. So is a tree the read
      // itself ran into a pending: as lane work it is served the committed tree
      // (D-25), and the pass under it could not re-derive this one mid-pass
      // (#4856).
      if (isCollecting(b)) {
        if (tree._statusFlags & type & STATUS_PENDING) caught(b, tree);
        if (b._readers.size !== 0) return fallback(b);
      }
      b._initialized = true;
      // Observe: the fallback stops showing (a hide before its commit means
      // it never displayed — the engine knows the swap it was staged with).
      if (__OBSERVE__ && b._fallback && b._type & STATUS_PENDING && attrHooks !== null)
        attrHooks.boundaryFallback(b, b._tree, false);
      if (b._fallback && swapHook) swapHook();
      b._fallback = false;
      // The fallback dies when the content that replaces it is on screen —
      // with this flush's commits when the pass is the frame's, at the
      // landing when the frame parks (the run is held with it, as the old
      // children of a held pass are) — not now: a held swap keeps the
      // fallback on screen, live, until it commits. A pass back to the
      // fallback before then finds it still built and keeps it. A fallback
      // the screen does not show (a swap staged with a held frame, replaced
      // before it commits) dies now: what it reads holds nothing (S-22 row
      // 3′, #4268).
      const fb = b._fb;
      const drop = () => {
        if (!b._fallback && b._fb === fb) {
          // A fallback that threw (a rethrow the boundary does not
          // handle) is what an enclosing boundary waits on: it died, and
          // the seam of another round drops it there (#4270).
          if (fb!._statusFlags & STATUS_ERROR) schedule();
          dispose(fb!);
          b._fb = null;
        }
      };
      if (fb !== null)
        b._output!._value !== fb._value ? drop() : globalQueue.enqueue(EFFECT_RENDER, drop);
      release(b);
      // Shown: the slot leaves its reveal order (a later re-arm gates nobody
      // else; the frontier moves on).
      if (revealHooks && b._reveal !== null) {
        const controller = b._reveal;
        b._reveal = null;
        revealHooks._changed(controller);
      }
      return value;
    },
    // Boundary structure, not a user source: its value is fallback-or-content
    // and legitimately swaps mid-hydration (resume), so it must never be
    // frozen by snapshot capture.
    __OBSERVE__ ? { name: "value", _noSnapshot: true } : { _noSnapshot: true }
  );
  output._config |= CONFIG_REDERIVE;
  (output as any)._bounds = b;
  // The tree is structure too (the output's pass marks the output).
  tree._config |= CONFIG_FRAME;
  b._output = output;
  return accessor<T>(output);
}

function fallback<T>(b: Boundary): T {
  // (The output's pass.)
  const out = getOwner() as Computed<any>;
  // Observe: a loading boundary starts showing its fallback. The swap is the
  // output's value; the engine watches it and counts the fallback displayed
  // when the screen shows it (a commit, a landing, a lane's reveal).
  if (__OBSERVE__ && !b._fallback && b._type & STATUS_PENDING && attrHooks !== null)
    attrHooks.boundaryFallback(b, b._tree, true, out);
  // The content goes behind the fallback: off screen (F-3), and so are its
  // head tags (`swapHook`, #4873).
  if (!b._fallback && swapHook) swapHook();
  b._fallback = true;
  // Built in its own scope, like `Show`'s function child, once per show
  // (D-41: the fallback is the display until a new answer replaces the
  // error): a re-derive of the output while it shows — a second reader
  // caught, the same error propagated again through a sibling's re-run, a
  // retry pending after `reset()`, a later error — keeps the built
  // fallback, its DOM and focus with it (#3991). A later error reaches it
  // through the error accessor; only a fallback reading the accessor at its
  // top level is rebuilt by it. Created beside the output — in its owner,
  // outside the boundary, as the output is: its errors and runs are the
  // enclosing boundary's — with the output's id, so what it builds gets the
  // ids a build under the output would; disposed once content is on screen.
  // Lazy (`1`: a byte under `true`), so its first pass runs in the output's
  // read below: the pass that creates it is the output's, and born held asks
  // the output — what it read — not the owner the fallback lives in (D-25;
  // #4428: an enclosing pass that joined a hold, while the output read nothing
  // held). (Lazy also releases it when its one reader, the output, stops
  // reading it: where `drop` below disposes it, or with the commit of a held
  // swap.)
  // One fallback for the executions that show the same one.
  const of = ahead !== null ? b._of : undefined,
    same = of && of._fb && of._fallback && (!b._error || Object.is(errorOf(b), errorOf(of)));
  if (of && b._fb === of._fb && !same) b._fb = null;
  if (b._fb === null)
    b._fb =
      (same && of._fb) ||
      (b._output && ahead && ahead._take(b._output)) ||
      runWithOwner(out._parent, () => computed(() => b._show(b), { id: out.id, lazy: 1 as any }))!;
  if (of && b._fb !== of._fb) ahead!._adopt(b._fb!, out);
  const v = read(b._fb) as T;

  return v;
}

const ERROR_SIGNAL = { ownedWrite: true, _noSnapshot: true } as const;

/**
 * Lower-level primitive that backs the `<Loading>` flow control. Catches
 * pending async reads inside `fn` and renders `fallback` until they settle.
 *
 * App code should use `<Loading fallback={...}>` instead — reach for this only
 * when authoring custom boundary components.
 *
 * @param fn the tracked subtree
 * @param fallback the fallback shown while async reads in `fn` are unresolved
 * @param options `on` — a dependency list: a tracked function whose reads
 *   re-arm the boundary. Its return value is irrelevant (never compared);
 *   what matters is what it reads. Without `on`, a boundary that has shown
 *   content keeps it through a refetch (the pending holds with the
 *   transaction). With `on`, a write to anything it reads makes the boundary
 *   fresh again: it stops waiting on its current content, and if something
 *   under it is pending it shows `fallback` until the new content is ready;
 *   if nothing is pending, the notification is a no-op. The fallback lands
 *   with the same frame as the change that caused it — now, when nothing
 *   else holds that frame; together with the rest of the new page during a
 *   held navigation, not before it. If the same data is also read outside
 *   the boundary, the frame waits on it and the fallback can never be seen
 *   (DEV warns `LOADING_ON_OUTSIDE_HOLD`); the fix is structural — move the
 *   outside read under the boundary so one hold owns the data. A frame held
 *   past the content's landing by something else (the write's action, other
 *   pending data) also shows no fallback; that is a race the fallback may
 *   lose, a legitimate outcome, and not reported. A display-ahead read in
 *   `on` (`latest()`) shows the fallback now, beside the held frame; that
 *   is a capability, not the recommended shape. Optimistic writes and a
 *   source going pending notify like any other. The children are not
 *   re-created — they stay alive behind the fallback.
 *
 * @example
 * ```tsx
 * // Custom boundary component built on top of the primitive.
 * function MyLoading(props: { fallback: JSX.Element; children: JSX.Element }) {
 *   return createLoadingBoundary(
 *     () => props.children,
 *     () => props.fallback
 *   ) as unknown as JSX.Element;
 * }
 * ```
 */
export function createLoadingBoundary<T, U>(
  fn: () => T,
  fallback: () => U,
  options?: { on?: () => any }
): Accessor<T | U> {
  return createBoundary<T | U>(STATUS_PENDING, fn, () => fallback(), options?.on);
}

/**
 * Lower-level primitive that backs the `<Errored>` flow control. Catches
 * thrown errors inside `fn` and invokes `fallback(error, reset)` instead.
 * `error` is an accessor for the latest captured error; `reset()` recomputes
 * the failing sources so the boundary can attempt to recover.
 *
 * App code should use `<Errored fallback={...}>` instead — reach for this only
 * when authoring custom boundary components.
 *
 * @example
 * ```tsx
 * // Custom boundary that wraps the primitive and adds telemetry.
 * function TracedErrored(props: { fallback: (e: () => unknown) => JSX.Element; children: JSX.Element }) {
 *   return createErrorBoundary(
 *     () => props.children,
 *     (err, reset) => {
 *       reportError(err());
 *       return props.fallback(err);
 *     }
 *   ) as unknown as JSX.Element;
 * }
 * ```
 */
export function createErrorBoundary<T, U>(
  fn: () => T,
  fallback: (error: Accessor<unknown>, reset: () => void) => U
): Accessor<T | U> {
  return createBoundary<T | U>(STATUS_ERROR, fn, b => fallback(accessor(b._error), () => reset(b)));
}

// Installed at module evaluation — present exactly when something imports a
// boundary. An app without one pays the three null checks and nothing else.
installBoundaryHooks(
  catchStatus,
  (node, held) =>
    !held &&
    (node._statusFlags & STATUS_UNINITIALIZED
      ? catchStatus(node, STATUS_PENDING)
      : armedOver(node)),
  hiddenBy,
  boundarySeam,
  heldRun
);
