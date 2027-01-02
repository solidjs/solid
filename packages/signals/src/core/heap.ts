import { creatorPass, ext } from "./core.js";
import {
  REACTIVE_CHECK,
  REACTIVE_DIRTY,
  REACTIVE_IN_HEAP,
  REACTIVE_IN_HEAP_HEIGHT,
  REACTIVE_OWNER_READS,
  REACTIVE_RECOMPUTING_DEPS
} from "./constants.js";
import { dirtyQueue } from "./scheduler.js";
import type { Computed, Owner, Root } from "./types.js";

/**
 * Schedule one subscriber to re-run on the next flush: inserted into the
 * dirty heap with the `_min` cursor pulled down. Tracked effects ride the
 * heap too — the heap visit is their (empty) compute phase, which hands the
 * callback to the user queue once the pass has committed (see
 * GlobalQueue._update, #3291).
 */
export function enqueueSub(node: Computed<any>): void {
  if (dirtyQueue._min > node._height) dirtyQueue._min = node._height;
  // Its owner reads it: the owner re-runs too.
  if (node._flags & REACTIVE_OWNER_READS) markNode(node._parent as Computed<any>, REACTIVE_CHECK);
  insertIntoHeap(node);
}

export interface Heap {
  _heap: (Computed<unknown> | undefined)[];
  _marked: boolean;
  _min: number;
  _max: number;
}

function actualInsertIntoHeap(n: Computed<unknown>) {
  const above = creatorPass(n._parent)?._height! + 1;
  if (above > n._height) liftOwned(n, (n._height = above));
  const height = n._height;
  const heapAtHeight = dirtyQueue._heap[height];
  if (heapAtHeight === undefined) dirtyQueue._heap[height] = n;
  else {
    const tail = heapAtHeight._prevHeap;
    tail._nextHeap = n;
    n._prevHeap = tail;
    heapAtHeight._prevHeap = n;
  }
  if (height > dirtyQueue._max) dirtyQueue._max = height;
}
export function insertIntoHeap(n: Computed<any>) {
  let flags = n._flags;
  // RECOMPUTING refusals are not always losses: a genuinely missed wake (a
  // write to a link this pass already validated) is latched link-side in
  // insertSubs as REACTIVE_MISSED_WAKE for recompute's tail (#3037).
  if (flags & (REACTIVE_IN_HEAP | REACTIVE_RECOMPUTING_DEPS)) return;
  if (flags & REACTIVE_CHECK) {
    n._flags = (flags & ~(REACTIVE_CHECK | REACTIVE_DIRTY)) | REACTIVE_DIRTY | REACTIVE_IN_HEAP;
  } else {
    n._flags = flags | REACTIVE_IN_HEAP;
    // An unmarked node entering an already-marked heap is marked on the
    // spot, keeping the markHeap memo valid. `_marked` is only reset by
    // runHeap, so a write between two mid-tick pulls (read-time markHeap +
    // updateIfNecessary) would otherwise leave this node unmarked and every
    // downstream pull stale until the next flush (#2922: the second
    // `latest()` returned the first write's value). Invalidating the memo
    // instead re-walked the WHOLE heap on the next pull — with N effects
    // parked in the heap for a synchronous mount (each row writing a ref
    // signal its effect subscribes to), mounting N rows was O(N²) (#3350).
    // markNode's own guard skips an already-DIRTY node.
    if (dirtyQueue._marked) markNode(n);
  }
  if (!(flags & REACTIVE_IN_HEAP_HEIGHT)) actualInsertIntoHeap(n);
}

/** `el`'s height changed: each reader checks its own at its turn. */
export function heightSubs(el: Computed<unknown>) {
  for (let s = el._subs; s !== null; s = s._nextSub) {
    const n = s._sub;
    // (Not an owner reading it: it sits below its child by construction,
    // REACTIVE_OWNER_READS, and a seat below the cursor is never visited.)
    if (
      n !== el._parent &&
      !(n._flags & (REACTIVE_IN_HEAP | REACTIVE_RECOMPUTING_DEPS | REACTIVE_IN_HEAP_HEIGHT))
    ) {
      n._flags |= REACTIVE_IN_HEAP_HEIGHT;
      actualInsertIntoHeap(n);
    }
  }
}

export function deleteFromHeap(n: Computed<unknown>) {
  if (!(n._flags & (REACTIVE_IN_HEAP | REACTIVE_IN_HEAP_HEIGHT))) return;
  n._flags &= ~(REACTIVE_IN_HEAP | REACTIVE_IN_HEAP_HEIGHT);
  const height = n._height;
  if (n._prevHeap === n) dirtyQueue._heap[height] = undefined;
  else {
    const next = n._nextHeap;
    const dhh = dirtyQueue._heap[height]!;
    const end = next ?? dhh;
    if (n === dhh) dirtyQueue._heap[height] = next;
    else n._prevHeap._nextHeap = next;
    end._prevHeap = n._prevHeap;
  }
  n._prevHeap = n;
  n._nextHeap = undefined;
}

export function markHeap() {
  if (dirtyQueue._marked) return;
  dirtyQueue._marked = true;
  for (let i = 0; i <= dirtyQueue._max; i++) {
    for (let el = dirtyQueue._heap[i]; el !== undefined; el = el._nextHeap) {
      if (el._flags & REACTIVE_IN_HEAP) markNode(el);
    }
  }
}

export function markNode(el: Computed<unknown>, newState = REACTIVE_DIRTY) {
  if ((el._flags & (REACTIVE_CHECK | REACTIVE_DIRTY)) >= newState) return;
  el._flags = (el._flags & ~(REACTIVE_CHECK | REACTIVE_DIRTY)) | newState;
  for (let link = el._subs; link !== null; link = link._nextSub) {
    markNode(link._sub, REACTIVE_CHECK);
  }
}

export function runHeap(recompute: (el: Computed<unknown>) => void): void {
  dirtyQueue._marked = false;
  for (dirtyQueue._min = 0; dirtyQueue._min <= dirtyQueue._max; dirtyQueue._min++) {
    let el = dirtyQueue._heap[dirtyQueue._min];
    while (el !== undefined) {
      if (el._flags & REACTIVE_IN_HEAP) recompute(el);
      else adjustHeight(el);
      el = dirtyQueue._heap[dirtyQueue._min];
    }
  }
  dirtyQueue._max = 0;
}

function adjustHeight(el: Computed<unknown>) {
  deleteFromHeap(el);
  let newHeight = el._height;
  // This pass's reads only (the link stamped with its generation, as
  // async.ts tells a stale link): links past `_depsTail` are an earlier
  // pass's, kept while the frame they fed is still committed (D-10). Two
  // nodes whose old reads crossed each other's would otherwise lift each
  // other forever (#5468); a pass that reads such a source again is lifted
  // at the read.
  for (let d = el._deps; d; d = d._nextDep) {
    const dep = d._dep;
    if (
      (dep as Computed<unknown>)._fn &&
      d._gen === el._depGen &&
      (dep as Computed<unknown>)._height >= newHeight
    )
      newHeight = (dep as Computed<unknown>)._height + 1;
  }
  if (newHeight > el._height) {
    liftOwned(el, (el._height = newHeight));
    heightSubs(el);
  }
}

/**
 * A raised node's owned computations (through roots) move above it (#4848), and
 * above a condition created before them that it reads (REACTIVE_OWNER_READS,
 * #5869): either may dispose them. Paid when a height changes, never per
 * insert. A child waiting in the heap moves with it: left at its seat it runs
 * before the owner whose run disposes it.
 */
export function liftOwned(o: Owner, h: number) {
  // Creation order: the list is newest first.
  let c = o._firstChild as Computed<any> | null;
  while (c?._nextSibling) c = c._nextSibling as Computed<any>;
  for (; c; c = c._prevSibling as Computed<any> | null) {
    if ((c as unknown as Root)._root) liftOwned(c, h);
    if (c._height <= h) {
      const f = c._flags;
      deleteFromHeap(c);
      c._height = h + 1;
      if (c._flags !== f) {
        c._flags = f;
        actualInsertIntoHeap(c);
      }
      liftOwned(c, c._height);
    }
    if (c._flags & REACTIVE_OWNER_READS) h = c._height;
  }
  // A raised condition lifts what its reader created after it.
  if ((o as Computed<any>)._flags & REACTIVE_OWNER_READS)
    liftOwned(o._parent!, (o._parent as Computed<any>)._height);
}
