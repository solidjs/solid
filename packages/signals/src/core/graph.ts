import { aheadHook } from "./lane-hook.js";
import {
  CONFIG_AUTO_DISPOSE,
  CONFIG_SLOT_NODE,
  REACTIVE_DISPOSED,
  REACTIVE_RECOMPUTING_DEPS,
  REACTIVE_ZOMBIE,
  STATUS_PENDING,
  NewSet,
  CONFIG_FOLLOWS
} from "./constants.js";
import { deleteFromHeap } from "./heap.js";
import { disposeChildren, runCleanup } from "./owner.js";
import { bumpNotifyEpoch, dirtyQueue } from "./scheduler.js";
import type { Computed, Link, Signal } from "./types.js";

/** The store's shared slot-node release handler (store/store.ts installs it
 * once) — a live binding read directly by the sweep site: no wrapper frame,
 * no null check (a CONFIG_SLOT_NODE node existing implies the store module
 * loaded and registered it). */
export let slotUnobservedHook: (node: Signal<any>) => void;
export function setSlotUnobserved(fn: (node: Signal<any>) => void): void {
  slotUnobservedHook = fn;
}

// https://github.com/stackblitz/alien-signals/blob/v2.0.3/src/system.ts#L100
export function unlinkSubs(link: Link): Link | null {
  const dep = link._dep;
  const nextDep = link._nextDep;
  const nextSub = link._nextSub;
  const prevSub = link._prevSub;
  if (nextSub !== null) nextSub._prevSub = prevSub;
  else dep._subsTail = prevSub;

  if (prevSub !== null) prevSub._nextSub = nextSub;
  else {
    dep._subs = nextSub;
    if (nextSub === null) {
      // Store slot nodes dispatch to the ONE shared hook — no per-node
      // unobserved closure, no NodeExtension to hold it.
      // A user hook that throws is collected like a cleanup (owner.ts): the
      // unlink and the teardown around it carry on.
      // A lane's request nothing reads any more holds nothing (F-2, F-3): the flush re-decides.
      aheadHook && aheadHook(7, dep as any);
      if (dep._config & CONFIG_SLOT_NODE) slotUnobservedHook(dep as Signal<any>);
      else if (dep._x?._unobserved) runCleanup(dep._x._unobserved);
      // No more subscribers; only tear down if CONFIG_AUTO_DISPOSE is set.
      // A pending node is exempt: its in-flight async work is an observer —
      // tearing down would orphan the work and re-execute it on the next
      // read. The settle path runs this same last-one-out check when that
      // observer releases (the untracked-read dormancy sweep guards on
      // pending identically).
      // During a pass's teardown of its unfinished frame, the release waits
      // for the pass to end (`deferredReleases`, #4142).
      // (No cast alias for `dep`: the minifier keeps one.)
      (dep as any)._fn &&
        dep._config & CONFIG_AUTO_DISPOSE &&
        !((dep as Computed<any>)._flags & REACTIVE_ZOMBIE) &&
        !((dep as Computed<any>)._statusFlags & STATUS_PENDING) &&
        (deferredReleases
          ? deferredReleases.push(dep as Computed<any>)
          : unobserved(dep as Computed<any>));
    }
  }
  return nextDep;
}

export function trimStaleDeps(el: Computed<any>): void {
  const depsTail = el._depsTail;
  // A node that also runs over the screen keeps both passes' links (F-11): its last
  // pass over the screen's and its frame's last before that one, no older run's.
  if (aheadHook && depsTail !== null && el._config & CONFIG_FOLLOWS) {
    const e: any = el,
      screen = e._sgen === e._depGen;
    // The frame's links stay the frame's to drop (D-10): a pass over the screen
    // leaves those of the frame's last whole pass and what came before it.
    if (!screen) e._cgen = e._depGen;
    for (let p = depsTail, d = p._nextDep; d !== null; d = p._nextDep)
      if (d._gen === e._kgen || d._gen === e._fgen || (screen && d._gen <= e._cgen)) p = d;
      else p._nextDep = unlinkSubs(d);
    return;
  }
  let toRemove = depsTail !== null ? depsTail._nextDep : el._deps;
  if (toRemove !== null) {
    do {
      toRemove = unlinkSubs(toRemove);
    } while (toRemove !== null);
    if (depsTail !== null) depsTail._nextDep = null;
    else el._deps = null;
  }
}

// Shared by unobserved() and the disposeChildren child loop. The truthy guard
// (not `!== null`) matters: plain Owners in a child chain have no _deps field,
// and skipping early also avoids adding one (hidden-class churn) via the
// null-out below. With `_depsTail` cleared, `trimStaleDeps` unlinks the whole
// list and nulls `_deps`.
export function clearDeps(el: Computed<unknown>): void {
  if (el._deps) {
    el._depsTail = null;
    trimStaleDeps(el);
  }
}

/**
 * Last-one-out releases held back while a pass tears down the frame of an
 * earlier pass that never committed (#4142). The pass is about to rebuild
 * the same children, which read the same lazy nodes again. Released on the
 * spot, a lazy async memo whose only reader was the old frame's child memo
 * was torn down, re-ran on the new child's read, went pending, and the cycle
 * repeated forever. `recompute` collects them around that teardown and
 * releases what is still unobserved when the pass ends.
 */
export let deferredReleases: Computed<any>[] | null = null;
export const deferReleases = (list: Computed<any>[] | null) => (deferredReleases = list);

export function unobserved(el: Computed<unknown>) {
  deleteFromHeap(el, dirtyQueue);
  clearDeps(el);
  disposeChildren(el, true);
}

/**
 * Deferred dormancy for never-observed auto-dispose computeds (#3078).
 *
 * An untracked top-level read of a subscriber-less observation-lifecycle memo
 * used to call unobserved() inline at the end of read(). That kept the leak
 * closed (the compute links the memo into its deps' sub lists — without a
 * teardown point a never-observed memo is retained by its sources forever;
 * upstream alien-signals has exactly this retention), but it made reads
 * destructive: each read disposed the node, the next read revived it with a
 * full recompute in whatever ambient transition/lane context happened to be
 * current, so consecutive reads could return different answers with no write
 * in between.
 *
 * Instead, reads queue the node here and the scheduler sweeps at the top of
 * the next flush (before runHeap, so a same-tick dirtying is reclaimed
 * instead of recomputed). Reads become idempotent within a tick (the node
 * stays alive and serves its cache, uniform with observed memos) while
 * reclamation still happens within one microtask — the enqueue site arms
 * schedule(), so a flush is guaranteed even when no other work is queued.
 */
export const dormantNodes = new NewSet<Computed<unknown>>();

export function sweepDormant(): void {
  if (dormantNodes.size === 0) return;
  for (const el of dormantNodes) {
    // Re-validate at sweep time: the node may have gained a subscriber (its
    // lifecycle is the unlinkSubs cascade now), gone pending (in-flight async
    // is an observer; the settle path re-runs last-one-out), lost its
    // AUTO_DISPOSE bit (owner teardown strips it, #3024), or already been
    // torn down.
    if (
      !el._subs &&
      el._config & CONFIG_AUTO_DISPOSE &&
      !(el._statusFlags & STATUS_PENDING) &&
      !(el._flags & (REACTIVE_DISPOSED | REACTIVE_ZOMBIE))
    ) {
      unobserved(el);
    }
  }
  dormantNodes.clear();
}

// https://github.com/stackblitz/alien-signals/blob/v2.0.3/src/system.ts#L52
/** Truthy when it reuses the link `sub`'s last pass made: a re-read. */
export function link(dep: Signal<any> | Computed<any>, sub: Computed<any>): unknown {
  const prevDep = sub._depsTail;
  if (prevDep !== null && prevDep._dep === dep) return;

  let nextDep: Link | null = null;
  const isRecomputing = sub._flags & REACTIVE_RECOMPUTING_DEPS;
  if (isRecomputing) {
    nextDep = prevDep !== null ? prevDep._nextDep : sub._deps;
    if (nextDep !== null && nextDep._dep === dep) {
      nextDep._gen = sub._depGen;
      return (sub._depsTail = nextDep);
    }
  }

  // A link stamped with the current pass generation was created or reused
  // in-order during this recompute, i.e. it already sits in the validated
  // [deps.._depsTail] prefix — the O(1) equivalent of scanning the dep list
  // (the old alien-signals `isValidLink` walk, O(n²) when a computation
  // re-reads earlier deps non-consecutively, e.g. store leaf reads).
  const prevSub = dep._subsTail;
  if (prevSub !== null && prevSub._sub === sub && (!isRecomputing || prevSub._gen === sub._depGen))
    return;

  const newLink =
    (sub._depsTail =
    dep._subsTail =
      {
        _dep: dep,
        _sub: sub,
        _nextDep: nextDep,
        _prevSub: prevSub,
        _nextSub: null,
        _gen: sub._depGen
      });
  if (prevDep !== null) prevDep._nextDep = newLink;
  else sub._deps = newLink;

  if (prevSub !== null) prevSub._nextSub = newLink;
  else dep._subs = newLink;

  // New subscriber edge: staged-rewrite skips (§12d) must not miss it.
  bumpNotifyEpoch();
}
