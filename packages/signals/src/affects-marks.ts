// The mark core: a declared not-final state on a node that reads pending
// (`isPending` → true) on the node and everything derived from it, without
// holding anything or entangling a reader. Two declarers share it:
// `affects()` (affects.ts — a mark scoped to a transaction, with a store
// half) and `createDeferred` (deferred.ts — a mark whose lifetime is the
// node's own flight). Split out so the second does not ship the first.
//
// Representation: a count on the marked node (`_x._marks`). Coverage of the
// derivations is pull-derived at probe time — `isPending`'s read walks the
// probed node's dependencies for a marked one (verdict.ts → `_marked`) — so
// nothing is stored downstream and a mid-window recompute strands nothing.
// The push half is the verdict readers' re-derivation when a node's marks
// start and end (`repoll`): the only notification a mark makes.

import {
  CONFIG_AUTHORITATIVE,
  CONFIG_SLOT_NODE,
  CONFIG_VERDICT,
  REACTIVE_RECOMPUTING_DEPS,
  STATUS_ERROR
} from "./core/constants.js";
import { ext } from "./core/core.js";
import { enqueueSub } from "./core/heap.js";
import { GlobalQueue } from "./core/scheduler.js";
import type { Computed, Link, Signal } from "./core/types.js";

export type Marked = Signal<any> | Computed<any>;

interface MarkedEntry {
  _val: boolean;
  _epoch: number;
  _g: number;
  _e: number;
  _h: Link | null;
  _t: Link | null;
  _n: Link | null;
  _deps: [Computed<any>, MarkedEntry][] | null;
}

/** Live marks, every declarer — the gate on the probe's walk. */
let active = 0;
let markEpoch = 0;
const markedCache = new WeakMap<Computed<any>, MarkedEntry>();

/** The verdict readers downstream of `node` — through derivations, stopping
 * at effects — re-derive: the mark's one notification (a probe's answer
 * changed with no value notifying anyone). Truth readers (`until`, the
 * `refresh` waiter) too, which a lagging flight parked (deferred.ts) — but
 * not through a derived store, whose leaves change only once its derive
 * re-runs: they re-derive at that write. An `affects()` mark parks no truth
 * reader: it repolls verdict readers only — a truth reader re-run at its
 * release re-read a node whose reload had just rejected, a retry that left
 * it pending for good (#5329). */
export function repoll(
  node: Marked,
  seen = new Set<Computed<any>>(),
  readers = CONFIG_VERDICT | CONFIG_AUTHORITATIVE
): void {
  for (let s = node._subs; s !== null; s = s._nextSub) {
    const sub = s._sub;
    if (seen.has(sub)) continue;
    seen.add(sub);
    if (sub._config & readers) enqueueSub(sub);
    if (!(sub as any)._type) repoll(sub, seen, readers);
    // A derived store's derive: its leaves' readers derive from it too
    // (store/projection.ts; a live target's property, has and keys nodes).
    const fam = (sub as any)._fam;
    if (fam) for (const n of fam.live) repoll(n, seen, CONFIG_VERDICT);
  }
}

function nextAfterTail(c: Computed<any>): Link | null {
  const t = c._depsTail;
  return t !== null ? t._nextDep : c._deps;
}

function isNodeUnchanged(c: Computed<any>, e: MarkedEntry): boolean {
  return (
    !(c._flags & REACTIVE_RECOMPUTING_DEPS) &&
    c._depGen === e._g &&
    (c._statusFlags & STATUS_ERROR) === e._e &&
    c._deps === e._h &&
    c._depsTail === e._t &&
    nextAfterTail(c) === e._n
  );
}

function isEntryValid(c: Computed<any>, e: MarkedEntry, seen?: Set<MarkedEntry>): boolean {
  if (e._epoch !== markEpoch || !isNodeUnchanged(c, e)) return false;
  if (e._deps === null) return true;
  seen ??= new Set();
  if (seen.has(e)) return true;
  seen.add(e);
  for (let i = 0; i < e._deps.length; i++) {
    const [dep, depEntry] = e._deps[i];
    if (!isEntryValid(dep, depEntry, seen)) return false;
  }
  return true;
}

/** A node is covered by a live mark iff it carries one, or derives — through
 * its current dependencies — from one that does. A store slot derives from
 * its family's derive (a derived store's leaves are not the derive's
 * dependents, store/projection.ts), so coverage hops there. A real error
 * outranks an inherited mark (D-23): coverage does not flow through an
 * errored node (a direct mark on one still reads pending). Mid-recompute,
 * only the validated prefix of the dependency list is this pass's. */
function probeMarked(el: Marked): boolean {
  if (el._x !== null && el._x._marks !== 0) return true;
  if (el._config & CONFIG_SLOT_NODE) {
    const derive = (el as any)._host?._fam?.node as Computed<any> | undefined;
    if (!derive) return false;
    el = derive;
    if (el._x !== null && el._x._marks !== 0) return true;
  }
  const root = el as Computed<any>;
  if (!root._fn) return false;
  if (root._statusFlags & STATUS_ERROR) return false;
  const cached = markedCache.get(root);
  if (cached !== undefined && isEntryValid(root, cached)) return cached._val;

  const seen = new Set<Computed<any>>();
  let ok = true;

  const visit = (node: Marked, parentDeps: [Computed<any>, MarkedEntry][] | null): boolean => {
    if (node._x !== null && node._x._marks !== 0) return true;
    let c = node as Computed<any>;
    if (c._config & CONFIG_SLOT_NODE) {
      const derive = (c as any)._host?._fam?.node as Computed<any> | undefined;
      if (!derive) return false;
      if (derive._x !== null && derive._x._marks !== 0) return true;
      c = derive;
    }
    if (!c._fn) return false;
    if (c._flags & REACTIVE_RECOMPUTING_DEPS) {
      ok = false;
      if (c._statusFlags & STATUS_ERROR || seen.has(c)) return false;
      seen.add(c);
      const tail = c._depsTail;
      if (tail !== null)
        for (let d = c._deps ?? null; d !== null; d = d._nextDep) {
          if (visit(d._dep, null)) return true;
          if (d === tail) break;
        }
      return false;
    }
    if (c._statusFlags & STATUS_ERROR) {
      if (parentDeps !== null) {
        const entry: MarkedEntry = {
          _val: false,
          _epoch: markEpoch,
          _g: c._depGen,
          _e: c._statusFlags & STATUS_ERROR,
          _h: c._deps,
          _t: c._depsTail,
          _n: nextAfterTail(c),
          _deps: null
        };
        markedCache.set(c, entry);
        parentDeps.push([c, entry]);
      }
      return false;
    }
    const hit = markedCache.get(c);
    if (hit !== undefined && isEntryValid(c, hit)) {
      if (parentDeps !== null) parentDeps.push([c, hit]);
      return hit._val;
    }
    if (seen.has(c)) {
      ok = false;
      return false;
    }
    seen.add(c);
    const prevOk = ok;
    ok = true;
    const deps: [Computed<any>, MarkedEntry][] = [];
    let found = false;
    for (let d = c._deps ?? null; d !== null; d = d._nextDep) {
      if (visit(d._dep, deps)) {
        found = true;
        break;
      }
    }
    if (ok) {
      const entry: MarkedEntry = {
        _val: found,
        _epoch: markEpoch,
        _g: c._depGen,
        _e: c._statusFlags & STATUS_ERROR,
        _h: c._deps,
        _t: c._depsTail,
        _n: nextAfterTail(c),
        _deps: deps.length !== 0 ? deps : null
      };
      markedCache.set(c, entry);
      if (parentDeps !== null) parentDeps.push([c, entry]);
    }
    ok &&= prevOk;
    return found;
  };

  return visit(root, null);
}

/** One mark on `node`. The declarer repolls once its bookkeeping is done. */
export function mark(node: Marked): void {
  ext(node)._marks++;
  active++;
  markEpoch++;
}

/** Drops one mark from `node`: true when it was the last — the node's
 * verdict readers have re-derived. */
export function unmark(node: Marked, readers?: number, seen?: Set<Computed<any>>): boolean {
  active--;
  markEpoch++;
  if (--node._x!._marks !== 0) return false;
  repoll(node, seen, readers);
  return true;
}

GlobalQueue._marked = el => active !== 0 && probeMarked(el);
GlobalQueue._mark = mark;
