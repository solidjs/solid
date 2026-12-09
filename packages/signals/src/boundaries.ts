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
  NOT_PENDING,
  CONFIG_STAGED_ERROR,
  CONFIG_FRAME,
  CONFIG_HELD,
  EFFECT_RENDER,
  EFFECT_TRACKED,
  EFFECT_USER,
  REACTIVE_DISPOSED,
  REACTIVE_IN_HEAP,
  REACTIVE_JOINED,
  REACTIVE_STAGED_READ,
  REACTIVE_ZOMBIE,
  STATUS_ERROR,
  STATUS_PENDING,
  STATUS_UNINITIALIZED,
  CONFIG_AHEAD,
  CONFIG_COVERED,
  CONFIG_FOLLOWS
} from "./core/constants.js";
import {
  computed,
  read,
  recompute,
  runWithOwner,
  setSignal,
  signal,
  untrack,
  screening
} from "./core/core.js";
import { emitDiagnostic, forgetThrownRead, reportDiagnostic } from "./core/dev.js";
import { NotReadyError, unwrapStatusError } from "./core/error.js";
import { installStageMark, isThenable } from "./core/async.js";
import { reportClientError } from "./core/error-hooks.js";
import { link } from "./core/graph.js";
import { aheadHook, probeHook, readsAhead as passAhead } from "./core/lane-hook.js";
import { enqueueSub } from "./core/heap.js";
import { cleanup, createOwner, dispose, getOwner } from "./core/owner.js";
import {
  clock,
  flushTransaction,
  GlobalQueue,
  globalQueue,
  haltReactivity,
  haltReactivityAt,
  heldUnder,
  joinFuture,
  schedule,
  txOf,
  unhold,
  installBoundaryHooks,
  swapHook,
  blocked,
  liveTx,
  type Transaction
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
  /** Readers under it carrying its status: caught, or (loading, showing
   * content) passed on. Each maps to what it waits on: itself, or (error)
   * the source that threw. */
  _readers: Map<Computed<any>, Computed<any>>;
  /** Loading: armed (B1, B2): its fallback answers for what under it waits.
   * From the mount until its content shows; again from an `on` change. */
  _armed: boolean;
  /** Loading: armed by an `on` change this flush. */
  _onArmed: boolean;
  /** The hold a plain `on` change armed it in: the screen does not see that arm before it commits. */
  _heldArm?: Transaction | null;
  /** Loading: on its fallback for content a hold is changing (A29). */
  _held: boolean;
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
  /** Held writes it waits on only while a render effect outside shows them
   * (`shownOutside`): re-checked each seam (F-1, #5162). */
  _outside?: Set<Computed<any>>;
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
/** Boundaries with something to settle at the seam: readers to drop, an arm
 * to resolve. */
const active = new Set<Boundary>();

const boundaryOf = (node: Owner): Boundary | undefined =>
  node._context[BOUNDARY] as Boundary | undefined;

/** An error boundary at or above `b` shows its fallback: content under it
 * is not on screen. */
const behindError = (b: Boundary | null): boolean =>
  !!b && ((b._type === STATUS_ERROR && b._fallback) || behindError(b._parent));

/** B1-B5: a loading boundary is armed from its mount until its content has
 * shown, again from an `on` change (B2) until it shows, and behind an error
 * fallback (B5: the recovery shows what is under it as a mount). An error
 * boundary always catches. */
const armed = (b: Boundary): boolean =>
  b._type === STATUS_ERROR || b._armed || behindError(b._parent);

/** A reader under `b` carrying its status, waited on while `b` is armed
 * (B3). Mapped to what it waits on: itself, or (error) the source that
 * threw. */
function record(b: Boundary, node: Computed<any>, source = node): void {
  b._readers.set(node, source);
  active.add(b);
}

export function redraw(b: Boundary): void {
  // (Not from the output's own pass: it decides as it goes.)
  if (
    b._output !== null &&
    b._output !== getOwner() &&
    !(b._output._flags & (REACTIVE_DISPOSED | REACTIVE_ZOMBIE))
  ) {
    enqueueSub(b._output);
    schedule();
  }
}

/** An error boundary catches: the error shows (B5). */
function caughtError(b: Boundary, node: Computed<any>, error?: unknown): void {
  error ??= node._x?._error;
  let source = (error as { source?: Computed<any> })?.source ?? node;
  if (source._flags & REACTIVE_DISPOSED) source = node;
  const e = unwrapStatusError(error);
  setSignal(b._error!, e);
  reportClientError(e, b._owner, source);
  record(b, node, source);
  redraw(b);
}

/** `catchHook` (scheduler.ts): status from a reader, nearest boundary first.
 * Pending: an armed loading boundary catches it and its fallback answers for
 * it (B3, holds nothing); one showing content records it and passes it on.
 * Error: the nearest error boundary catches it. */
function catchStatus(
  node: Computed<any>,
  flags: number,
  error?: unknown
): boolean | typeof CAUGHT_REARMED {
  if (flags === 0) {
    // (Not the pass a hold's flush made of an effect its lane showed in
    // error ahead of it: the lane's pass shows the recovery, F-12.)
    if (!(aheadHook && node === getOwner() && flushTransaction && aheadHook(5, node as any)))
      for (let b: Boundary | null | undefined = boundaryOf(node); b; b = b._parent)
        if (
          b._readers.has(node) &&
          !(node._statusFlags & b._type & STATUS_PENDING) &&
          // (An armed boundary's reader whose answer a hold keeps is not on
          // the screen yet: the fallback answers for it until it commits, B3.)
          !(b._type & STATUS_PENDING && b._armed && aheadSwap(b) && held(node)) &&
          // (Not an error boundary's reader at the head of its own pass while
          // what threw is still errored: the pass meets it again, D-41.)
          !(
            b._type === STATUS_ERROR &&
            node === getOwner() &&
            b._readers.get(node)!._statusFlags & STATUS_ERROR
          )
        ) {
          b._readers.delete(node);
          if (b._fallback && prune(b, 1) === 0) redraw(b);
          if (revealHooks && b._reveal !== null) revealHooks._changed(b._reveal);
        }
    return false;
  }
  for (let b: Boundary | null | undefined = boundaryOf(node); b; b = b._parent) {
    if (!(b._type & flags)) {
      // A pending passing an error fallback by (D-38) is a reader the
      // content needs: revealed beside its stale value, the frame tears (F-1, #4592).
      if (b._fallback && b._type > flags) record(b, node);
      continue;
    }
    if (b._type === STATUS_ERROR) {
      caughtError(b, node, error);
      return true;
    }
    record(b, node);
    if (armed(b)) {
      if (!b._fallback) redraw(b);
      if (revealHooks && b._reveal !== null) revealHooks._changed(b._reveal);
      return b._onArmed ? CAUGHT_REARMED : true;
    }
  }
  return false;
}

/** The nearest loading boundary that would catch `node` was re-armed this
 * flush. */
function armedOver(node: Computed<any>): boolean | undefined {
  for (let b: Boundary | null | undefined = boundaryOf(node); b; b = b._parent)
    if (b._type & STATUS_PENDING && armed(b)) return b._onArmed;
}

/** The nearest boundary on `r`'s chain showing its fallback, if any
 * (`hiddenHook`: `r` is behind a fallback, B3). */
function hiddenBy(r: Computed<any>, seen?: Set<Computed<any>>): Boundary | undefined {
  for (let b: Boundary | null | undefined = boundaryOf(r); b; b = b._parent)
    if (b._fallback) return b;
  // A memo a boundary's output re-derives into (an error boundary output
  // passing a pending by, D-38) is on screen only through the render effects
  // it reaches (F-3): reaching none, or only effects behind fallbacks, it
  // holds nothing (F-4, #4638); `h` is `1` then. Each node is walked once.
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
 * reveal (B3). The reveal re-queues the run by type (`release`). */
function heldRun(node: Computed<any>): boolean {
  const b = hiddenBy(node);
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
      type === EFFECT_TRACKED
        ? (n as any)._run
        : ((n as any)._boundRunEffect ??= GlobalQueue._runEffect.bind(null, n))
    );
  }
  b._runs = null;
}

/** `n` reads `s`, directly or through derivations wherever they live (a
 * hoisted memo, a derived store, a loading boundary's output); each upstream
 * node walked once. */
function reads(n: Computed<any>, s: Computed<any>, seen?: Set<any>): any {
  for (let l = n._deps, h; l; l = l._nextDep)
    if ((h = l._dep) === s || ((seen ||= new Set()).size < seen.add(h).size && reads(h, s, seen)))
      return 1;
}

/** An error boundary's reader pending again after its source answered: a
 * loading boundary between them that is armed (behind the error, B5) catches
 * the pending, and the error has no reader left (#4627). */
function caughtBelow(b: Boundary, r: Computed<any>, s: Computed<any>): boolean {
  if (
    b._type === STATUS_ERROR &&
    !(s._statusFlags & (STATUS_ERROR | STATUS_PENDING) || r._statusFlags & STATUS_ERROR)
  )
    for (let l: Boundary | null | undefined = boundaryOf(r); l && l !== b; l = l._parent)
      if (l._type & STATUS_PENDING && armed(l)) return !(l._output!._config & CONFIG_HELD);
  return false;
}

/** All `c` read of what a hold changes is memos that read ahead: it is display too (D-25). */
function readsAhead(c: Computed<any>): unknown {
  let a;
  for (let d = c._deps; d !== null; d = d._nextDep) {
    const n = d._dep as Computed<any>;
    // (A guess is read ahead as `latest` is: 11-26.)
    if (
      (passAhead(n) || n._config & (CONFIG_COVERED | CONFIG_AHEAD)) &&
      !(n._statusFlags & STATUS_PENDING)
    )
      a = 1;
    else if (n._config & CONFIG_HELD || n._pendingValue !== NOT_PENDING) return;
  }
  return a;
}
/** `b`'s swap shows ahead of its frame (a read ahead armed it). */
const aheadSwap = (b: Boundary): unknown =>
  b._heldArm === null && b._output && b._output._config & (CONFIG_COVERED | CONFIG_AHEAD);
/** A node a hold keeps: not on the screen, nor shown ahead of it. */
const held = (n: Computed<any>): unknown => n._config & CONFIG_HELD && !(n._config & CONFIG_AHEAD);
/** Drop the readers that settled or died; what is left is what `b` waits on.
 * Settled: a loading reader no longer pending; an error's source neither
 * errored nor in flight. */
export function prune(b: Boundary, any?: 1 | 0, pass?: 1): number {
  for (const [r, s] of b._readers)
    if (
      (r._flags | s._flags) & REACTIVE_DISPOSED ||
      !(
        (r._statusFlags & STATUS_PENDING && !caughtBelow(b, r, s)) ||
        // A reader the batch still owes a pass has not settled: no swap
        // decision runs ahead of it (#4568).
        (b._type & STATUS_PENDING && r._flags & REACTIVE_IN_HEAP) ||
        // A held node the seam found under a loading source, or one the swap
        // shown ahead answers for: waited on until its hold commits (F-7, B3).
        (b._type & STATUS_PENDING && b._armed && (r !== s || aheadSwap(b)) && held(r)) ||
        (b._type === STATUS_ERROR &&
          (r._statusFlags & STATUS_ERROR ||
            (s._statusFlags & (STATUS_ERROR | STATUS_PENDING) && reads(r, s)) ||
            s._config & CONFIG_STAGED_ERROR ||
            // A recovery a hold has: the error shows until it commits; the
            // output's pass enters that hold and the content reveals with
            // it (D-41, #4526).
            (s._config & CONFIG_HELD &&
              !(s._config & CONFIG_AHEAD) &&
              !(pass && (joinFuture(txOf(s)), 1)))))
      )
    )
      b._readers.delete(r);
    // (`any`: is one left? A recovery of N readers clears each once, #4526.)
    else if (any) break;
  return b._readers.size;
}

/** Reveal order: a slot is ready when its content can show — it has shown
 * content, or nothing under it waits. */
export function ready(b: Boundary): boolean {
  return !b._armed || (!(b._tree._statusFlags & STATUS_PENDING) && prune(b) === 0);
}

/** A29/B1: a node under `b`'s content whose value a hold other than this
 * pass's is changing. */
function heldIn(b: Boundary): boolean {
  let h = false;
  heldUnder(b._owner, flushTransaction, n => {
    if (!(n._config & CONFIG_AHEAD)) h = true;
  });
  return h;
}

/** A render effect on screen outside `b` shows the frame before a held write
 * that `h` is or (`up`) derives from (F-1, #5162). The output and what the
 * fallback owns leave the screen with the reveal (F-3). */
function shownOutside(b: Boundary, h: Computed<any>, seen: Set<object>, up?: Set<object>): unknown {
  for (let s = h._subs, r: Computed<any>, o: any; s; s = s._nextSub) {
    for (r = s._sub as Computed<any>, o = boundaryOf(r); o && o !== b; ) o = o._parent;
    if (
      !o &&
      r !== b._output &&
      seen.size !== seen.add(r).size &&
      !(probeHook && passAhead(r)) &&
      !hiddenBy(r)
    ) {
      if (!(r as any)._type) {
        if (shownOutside(b, r, seen)) return 1;
      } else if ((r as any)._type === EFFECT_RENDER) {
        for (o = r._parent; o && o !== b._fb; ) o = o._parent;
        if (!o) return 1;
      }
    }
  }
  for (let d = up && h._deps; d; d = d._nextDep)
    if (
      d._dep._config & CONFIG_HELD &&
      up!.size !== up!.add(d._dep).size &&
      shownOutside(b, d._dep as Computed<any>, seen, up)
    )
      return 1;
}

/** `boundarySeamHook` (scheduler.ts), end of the seam: readers that settled
 * or died are dropped; a fallback with none left reveals; a boundary whose
 * content is on screen disarms (B1). */
function boundarySeam(): void {
  for (const b of active) {
    const o = b._output!;
    if (o._flags & REACTIVE_DISPOSED) {
      active.delete(b);
      continue;
    }
    if (o._flags & REACTIVE_ZOMBIE) continue;
    // B1/F-7: a loading source a pending reader waits on is kept out of
    // every hold, so its answer lands mainline beside the frame a hold
    // keeps (#2937, #4593): what that source reads that a hold is changing,
    // an armed boundary waits on too, until it commits.
    if (b._armed)
      for (const [r] of b._readers)
        for (const n of r._statusFlags & STATUS_PENDING ? r._x?._pendingSources || [] : [r])
          if (!(n._config & CONFIG_HELD))
            for (let d = n._deps; d; d = d._nextDep) {
              const h = d._dep as Computed<any>;
              if (h._config & CONFIG_HELD && !(h._config & CONFIG_AHEAD))
                if (n === r || !txOf(h)._open) (record(b, h, n), b._outside?.delete(h));
                // (Not lane work: it read the screen's value, nothing to tear, #3851.)
                else if (
                  !(n._config & CONFIG_FOLLOWS) &&
                  (b._outside?.has(h) || shownOutside(b, h, new Set(), new Set()))
                )
                  (record(b, h, n), (b._outside ||= new Set()).add(h));
            }
    const had = b._readers.size;
    // Under an open action it still reveals at its landing (#2937), unless the
    // screen shows that write outside the boundary (F-1, #5162).
    const out = b._outside;
    if (out)
      for (const h of out)
        if (!b._readers.has(h) || !shownOutside(b, h, new Set(), new Set()))
          (out.delete(h), b._readers.delete(h));
    prune(b);
    if (__DEV__ && b._onArmed && b._fallback && !(o._config & CONFIG_AHEAD)) reportOutsideHold(b);
    b._onArmed = false;
    if (b._fallback) {
      // The last reader settled, or the hold it waited on is gone: the
      // content reveals.
      // (Not a fallback only its lane shows, the content in error there
      // alone: the frame's pass has the content; asked again once the lane
      // ends, F-12.)
      if (
        (had || b._held) &&
        b._readers.size === 0 &&
        !(aheadHook && aheadHook(5, b._tree as any) && (b._held = true)) &&
        !(b._held = b._armed && heldIn(b))
      ) {
        redraw(b);
        if (revealHooks && b._reveal !== null) revealHooks._changed(b._reveal);
      }
    } else if (
      b._armed &&
      b._readers.size === 0 &&
      !(o._config & CONFIG_HELD) &&
      !(o._statusFlags & STATUS_UNINITIALIZED)
    )
      b._armed = false;
    if (!b._armed && b._readers.size === 0) (active.delete(b), (b._outside &&= undefined));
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
      if (o === b) return false;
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

/** B2: `on` changed after the mount: armed again until the content shows. */
function arm(b: Boundary): void {
  b._armed = b._onArmed = true;
  // The swap is the change's work: the output joins it (D-12, #3540).
  const o = b._output!;
  o._config &= ~CONFIG_FRAME;
  if (o._config & CONFIG_HELD && txOf(o) !== flushTransaction) unhold(o);
  // What a hold under it changes, and what it forwarded before the change,
  // is its own now: the nearest catcher (D-12).
  heldUnder(b._owner, flushTransaction, r => record(b, r));
  for (let a = b._parent; a !== null; a = a._parent)
    if (a._type & STATUS_PENDING) for (const [r] of b._readers) a._readers.delete(r);
  active.add(b);
  redraw(b);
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
    _armed: type === STATUS_PENDING,
    _onArmed: false,
    _held: false,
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
      active.delete(b);
      if (revealHooks && controller) revealHooks._unregister(controller, b);
    });
  // The `on` dependencies live OUTSIDE the boundary, as the condition of a
  // `<Show>` wrapping it would: created before the owner's context names it.
  // A source of it going pending re-runs it (CONFIG_REDERIVE) rather than
  // marking it: the pass catches the NotReady — it is a notification, it
  // does not suspend the parent — and re-arms.
  if (onFn) {
    let mounted = false;
    runWithOwner(owner, () =>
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
          arm(b);
          // An `on` that read only ahead shows the swap now, beside the held
          // frame: the output passes over the screen too (D-17, S-21). One
          // that plainly read what a hold has waits with it (S-49).
          const self = getOwner() as Computed<any>;
          if (
            probeHook &&
            ((passAhead(self) && !(self._flags & (REACTIVE_STAGED_READ | REACTIVE_JOINED))) ||
              readsAhead(self)) &&
            b._output !== null
          )
            (GlobalQueue._lead(b._output), (b._heldArm = null));
          else b._heldArm = flushTransaction;
        } else mounted = true;
      })
    )._config |= CONFIG_REDERIVE;
  }
  // B1: armed by the mount; the seam disarms it once its content shows.
  if (type & STATUS_PENDING) active.add(b);
  const context: Record<symbol | string, unknown> = { ...owner._context, [BOUNDARY]: b };
  if (revealHooks !== null) context[REVEAL] = null;
  owner._context = context;
  const tree = runWithOwner(owner, () => {
    const c = __OBSERVE__ ? computed(fn, { name: "children" }) : computed(fn);
    const f = () => {
      const v = flatten(read(c));
      // Content ready outside the hold that staged a new render of the
      // fallback the screen shows: that render is never shown, the content
      // reveals now and the output's pass is the screen's (F-3, #5162). (Not
      // a re-arm's swap to it: that is the change's work, D-12.)
      const o = b._output,
        fb = b._fb;
      if (
        o &&
        fb &&
        o._config & CONFIG_HELD &&
        o._value === fb._value &&
        !((getOwner() as Computed<any>)._config & CONFIG_HELD) &&
        txOf(o) !== flushTransaction &&
        o._pendingValue === (fb._pendingValue !== NOT_PENDING ? fb._pendingValue : fb._value)
      ) {
        o._pendingValue = NOT_PENDING;
        o._config &= ~CONFIG_HELD;
      }
      return v;
    };
    return __OBSERVE__ ? computed(f, { name: "boundary" }) : computed(f);
  });
  b._tree = tree;
  // A slot of the reveal order in its context (reveal.ts): gated until the
  // controller releases it — before the output's first pass.
  if (revealHooks && controller) revealHooks._register(controller, b);
  const output = computed<T>(
    (): T => {
      // Structure, not a derivation of its content (CONFIG_FRAME, #4283): it
      // reads a hold it is not part of as the screen, as the render effect
      // flattening the same children without a boundary would. Not while a
      // re-arm's swap is the change's work (`arm`), until that swap commits
      // (D-12, #3540).
      const self = getOwner() as Computed<any>;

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

      // B3: an armed boundary answers for its subtree: what under it waits
      // shows the fallback. B1/A29: so does content a hold other than this
      // pass's is changing — unless a pass that read ahead mounted it (11-26).
      // (A pass over the screen does not see an arm a hold keeps, B1, nor
      // one its lane has content for: that content shows ahead, 11-26, #5162.)
      const on =
        armed(b) &&
        !(
          screening() &&
          type & STATUS_PENDING &&
          ((b._heldArm && liveTx(b._heldArm)) || tree._config & (CONFIG_COVERED | CONFIG_AHEAD))
        );
      // (An error boundary: an error under it not yet answered, B5.)
      // (Linked: the tree settling or failing again re-derives this pass.)
      if (type === STATUS_ERROR && tree._statusFlags & STATUS_ERROR) {
        link(tree, self);
        caughtError(b, tree);
        return fallback(b);
      }
      if (prune(b, 0, 1) !== 0 && (type === STATUS_ERROR || on)) {
        link(tree, self);
        return fallback(b);
      }
      if (type & STATUS_PENDING && on) {
        if (!(self._config & CONFIG_AHEAD) && heldIn(b)) {
          b._held = true;
          active.add(b);
          return fallback(b);
        }
      }
      // A pass over the screen: content a lane has a value for is not
      // waiting, whatever its hold's pass is doing (F-6, F-11), unless armed.
      const status =
        (aheadHook &&
        screening() &&
        tree._config & (CONFIG_COVERED | CONFIG_AHEAD) &&
        !(type & STATUS_PENDING && on)
          ? 0
          : tree._statusFlags) &
        (STATUS_PENDING | STATUS_ERROR);
      if (status !== 0) {
        link(tree, self);
        if (status & type) {
          if (type === STATUS_ERROR) {
            caughtError(b, tree);
            return fallback(b);
          }
          record(b, tree);
          if (on) return fallback(b);
        }
        // An error boundary on its fallback keeps it through a retry (B5).
        if (type === STATUS_ERROR && b._fallback) return fallback(b);
        throw tree._x!._error;
      }
      let value: T;
      try {
        value = read(tree);
        if (b._error) untrack(() => isThenable(value));
      } catch (e) {
        if (e instanceof NotReadyError ? type === STATUS_PENDING : type === STATUS_ERROR) {
          if (__DEV__) forgetThrownRead();
          if (type === STATUS_ERROR) {
            caughtError(b, tree, e);
            return fallback(b);
          }
          record(b, tree);
          if (on) return fallback(b);
        }
        throw e;
      }
      // B1: content shown by a pass no hold keeps is on screen: disarmed (a
      // held pass's, at its commit: the seam).
      if (!(self._config & CONFIG_HELD) && !b._onArmed) b._armed = false;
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
  if (b._fb === null)
    b._fb = runWithOwner(out._parent, () =>
      computed(() => b._show(b), { id: out.id, lazy: 1 as any })
    )!;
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
installStageMark();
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
