// The guess layer: written optimistic values (F-11, D-33, D-34). lanes.ts
// holds what every lane needs; this module holds what only a guess reaches.
// Installed through `installGuessLayer` and `installGuessHooks`, and only
// this module sets CONFIG_GUESS, so a bundle without optimism drops it all.

import {
  CONFIG_GUESS,
  CONFIG_HELD,
  CONFIG_HELD_FRAME,
  CONFIG_INPUTS_PUBLISHED,
  CONFIG_OVERRIDE,
  CONFIG_SLOT_NODE,
  NOT_PENDING,
  REACTIVE_JOINED,
  REACTIVE_ZOMBIE,
  STATUS_UNINITIALIZED
} from "./constants.js";
import { attrHooks } from "./attribution-hooks.js";
import { ext, read, runWithOwner, setSignal, signal } from "./core.js";
import { createOwner } from "./owner.js";
import { devWarnOptimisticWhileLoading } from "./dev.js";
import { covers, latestOf, underOf } from "./truth.js";
import {
  armGuessing,
  clock,
  flushTransaction,
  GlobalQueue,
  holdNode,
  insertSubs,
  installGuessHooks,
  joinFuture,
  laneDirty,
  list,
  merge,
  newTransaction,
  nextQuestion,
  ownFlights,
  passLane,
  passTx,
  question,
  resolveTx,
  schedule,
  staleReader,
  txOf,
  type Transaction
} from "./scheduler.js";
import {
  armGuessed,
  dissolveLane,
  guessFlights,
  inFlight,
  installGuessLayer,
  landBeneath,
  lanes,
  marked,
  markJudged,
  newLane,
  readGuesses,
  setLaneValue
} from "./lanes.js";
import type { Computed, Owner, Root, Signal } from "./types.js";

/** Guesses written since the last seam, as `[node, value, question, …]`.
 * Applied at the seam: only then is it known whether there is a hold to
 * guess over (D-33). */
const pendingGuesses: any[] = [];
/** How many guesses wait for the seam (a setter that wrote none: store/optimistic.ts). */
export const guessesWaiting = (): number => pendingGuesses.length;
/** The lanes this seam's guesses read from (D-33). */
const readFrom: Transaction[] = [];
/** What an optimistic updater composes on (F-10: the writer sees its own
 * unflushed writes). */
export function guessedValueOf<T>(n: Signal<T> | Computed<T>): T {
  let g = pendingGuessOf(n);
  return g !== NOT_PENDING || (n._config & CONFIG_OVERRIDE && (g = latestOf(n)) !== NOT_PENDING)
    ? (g as T)
    : n._value;
}
export function pendingGuessOf(n: Signal<any> | Computed<any>): unknown {
  for (let i = pendingGuesses.length - 3; i >= 0; i -= 3)
    if (pendingGuesses[i] === n) return pendingGuesses[i + 1];
  return NOT_PENDING;
}
export function optimisticWrite<T>(n: Signal<T> | Computed<T>, v: T | ((prev: T) => T)): T {
  if (__DEV__) devWarnOptimisticWhileLoading(n as Computed<T>);
  const prev = guessedValueOf(n);
  if (typeof v === "function") v = (v as (prev: T) => T)(prev);
  // Equal is no guess, unless the node carries one: re-asking renews its question (#3347).
  if (n._equals && n._equals(prev, v) && !(n._config & CONFIG_GUESS)) return v;
  pendingGuesses.push(n, v, question || nextQuestion());
  if (__OBSERVE__ && attrHooks !== null) attrHooks.staged(n);
  for (let i = 0; i < readGuesses.length; i += 2)
    if (readGuesses[i + 1] === question) readFrom.push(readGuesses[i] as Transaction);
  armGuessing();
  armGuessed();
  schedule();
  return v;
}
/** Each guess becomes its node's lane value. With no hold to guess over
 * and no flight of its own, the guess is dropped (D-33). */
function applyGuesses(parent: Transaction | null): void {
  let lane: Transaction | null = null;
  for (let i = 0; i < pendingGuesses.length; i += 3) {
    const n = pendingGuesses[i] as Signal<any>;
    const v = pendingGuesses[i + 1];
    let changed = true,
      wait = false;
    // A guess over a slot another frame holds entangles the frames (D-8, D-33).
    let holder: Transaction | null = null;
    if (n._config & CONFIG_OVERRIDE) {
      changed = !n._equals || !n._equals(latestOf(n), v);
      if (!(n._config & CONFIG_GUESS)) {
        n._pendingValue = NOT_PENDING;
        n._config |= CONFIG_GUESS;
      } else if (n._x!._shown) wait = true;
      // A shown guess re-asked waits for the lane's next reveal (F-1, S-30).
      if (wait) txOf(n)._reguessed = clock;
      setLaneValue(n, txOf(n), v, wait);
      holder = txOf(n)._parent;
    } else {
      let l: Transaction;
      // Over a held node the guess composes on the held value, so it lives
      // until both holds end (F-11).
      if (n._config & CONFIG_HELD) l = newLane((holder = txOf(n)));
      else {
        if (parent === null && inFlight(n)) parent = newTransaction(false);
        if (parent === null) continue;
        l = lane ??= newLane(parent);
      }
      l._parent!._guessed = true;
      // Even a guess equal to the truth beneath it re-derives its readers in
      // the lane: a lane derivation must not show the hold's other writes (F-1).
      n._config |= CONFIG_OVERRIDE | CONFIG_GUESS;
      list(n, l);
      setLaneValue(n, l, v);
    }
    if (parent !== null && holder !== null) merge(parent, holder);
    ext(n)._q = pendingGuesses[i + 2];
    if (changed) {
      // As lane work, so a blocked lane's re-guess does not republish the committed view (#3460).
      laneDirty(n, txOf(n));
    }
  }
  pendingGuesses.length = 0;
}
/** `markJudged` first: a lane born at this seam has no work to judge yet. */
const applyGuessesAt = (parent: Transaction | null): void => {
  markJudged();
  if (pendingGuesses.length !== 0) {
    // A guess written after reading another hold's guess entangles the holds (D-33).
    if (parent !== null) for (const r of readFrom) if (lanes.includes(r)) merge(parent, r._parent!);
    applyGuesses(parent);
  }
  // Keep reads of live lanes: the reading action may guess after a yield.
  let k = 0;
  for (let i = 0; i < readGuesses.length; i += 2)
    if (lanes.includes(readGuesses[i] as Transaction))
      ((readGuesses[k++] = readGuesses[i]), (readGuesses[k++] = readGuesses[i + 1]));
  readFrom.length = 0;
  readGuesses.length = k;
};

/** A guess's truth arrived: a different one corrects, an equal one confirms
 * (F-11, D-34). The truth is held by the guess's hold, not by the tick that
 * carried it, so one landing answering two actions' guesses does not
 * entangle them (D-33). */
export function supersede(n: Signal<any> | Computed<any>, value: unknown, changed: boolean): void {
  const l = txOf(n);
  // The parent may have merged since the lane opened (D-33).
  const parent = resolveTx(l._parent ?? l);
  // A new server object that reconciles to the guessed row unchanged confirms (#3898).
  if (changed && n._config & CONFIG_SLOT_NODE && GlobalQueue._echoes?.(latestOf(n), value))
    changed = false;
  if (changed) {
    dissolveLane(l, parent, n);
    // A shown guess stays on screen until the commit (D-34), so the
    // published-inputs mark no longer applies (#4795).
    if (l._shown) (marked.add(n), (n._config &= ~CONFIG_INPUTS_PUBLISHED));
    n._config &= ~(CONFIG_OVERRIDE | CONFIG_GUESS);
    n._x!._shown = n._x!._revert = false;
    covers.delete(n);
    holdNode(n, parent);
    n._pendingValue = value;
    // A zombie reading the slot is still on screen (D-9). If this flush
    // parks, its queued pass is cancelled: the correction's landing re-runs
    // it, or it keeps showing the guess (#5077).
    for (let s = n._subs; s; s = s._nextSub)
      if (s._sub._flags & REACTIVE_ZOMBIE) staleReader(s._sub, parent);
    if (n._subs !== null) insertSubs(n);
  } else {
    landBeneath(n, value);
    GlobalQueue._confirmed?.(l);
  }
}

/** Body-end correction (D-34): once the action body has returned and no
 * truth is in flight, the truth at hand judges each guess. Runs before the
 * park decision so the correction's flights are the parent's (#3409). True
 * when a lane was judged. */
function laneCorrections(): boolean {
  let judged = false;
  const live = lanes.slice();
  for (let k = 0; k < live.length; k++) {
    const l = live[k];
    if (lanes.indexOf(l) === -1) continue;
    const p = resolveTx(l._parent!);
    if (!p._acted || p._open !== 0 || p._lane || ownFlights(p) || guessFlights(l)) continue;
    judged = true;
    // A correction dissolves the lane, so re-check membership each step.
    for (let i = 0; i < l._nodes.length && lanes.indexOf(l) !== -1; i++) {
      const n = l._nodes[i];
      if (n._config & CONFIG_GUESS && n._x!._transaction === l) {
        const truth = underOf(n);
        supersede(n, truth, !n._equals || !n._equals(latestOf(n), truth));
      }
    }
  }
  return judged;
}

/** A write landing on a guess: its truth, judged or held beneath (D-34). */
function guessWrite(el: Signal<any> | Computed<any>, v: unknown): void {
  GlobalQueue._slotMerge?.(el);
  // Provenance (D-34): an older question's answer is held beneath, not judged.
  const older = stale(el, question);
  if (GlobalQueue._laneRebase?.(el, v, older) || older) landBeneath(el, v);
  else supersede(el, v, !el._equals || !el._equals(latestOf(el), v));
  schedule();
}

/** A guess's own pass finished: whatever recomputes the node is its
 * source (D-34). An errored pass stages nothing; a stale answer is held
 * beneath (provenance, D-34). */
function laneOutcome(el: Computed<any>, value: unknown, errored: boolean): boolean {
  if (errored) return true;
  // A re-ask in a hold over a guess merges the holds (D-31, D-33).
  if (flushTransaction !== null) joinFuture(txOf(el)._parent);
  if (stale(el, answered(el))) {
    landBeneath(el, value);
    return true;
  }
  supersede(el, value, !el._equals || !el._equals(latestOf(el), value));
  return true;
}

/** Provenance (D-34): unstamped (0) answers are current. */
function stale(el: Signal<any> | Computed<any>, q: number): boolean {
  return q !== 0 && q < el._x!._q;
}

/** The newest question among the sources that changed this round; 0 when none is stamped. */
function answered(el: Computed<any>): number {
  let q = 0;
  for (let l = el._deps; l !== null; l = l._nextDep) {
    const d = l._dep as Computed<any>;
    if (d._x !== null && d._x._q > q && d._time === clock) q = d._x._q;
  }
  return q;
}

function hasHeldInit(owner: Owner): boolean {
  for (let c = owner._firstChild; c !== null; c = c._nextSibling) {
    if (
      ((c._config & (CONFIG_HELD | CONFIG_OVERRIDE)) === CONFIG_HELD &&
        (((c as Computed<any>)._statusFlags & STATUS_UNINITIALIZED) !== 0 ||
          (c._config & CONFIG_HELD_FRAME) !== 0)) ||
      hasHeldInit(c)
    )
      return true;
  }
  return false;
}

interface MapLike {
  _owner: Root;
  _len: number;
  _nodes: Root[];
  _mappings: any[];
  _items?: any[];
  _rows?: Signal<any>[];
  _indexes?: Signal<number>[];
  _byIndex?: boolean;
  _offset?: number;
  _map?: (...args: any[]) => any;
}

const rowSignalOptions = { ownedWrite: true };

/** A row owner created in a held non-lane pass carries uncommitted held children
 * and must not be reused by a lane pass revealing ahead of that hold (F-1). */
function laneRow(data: MapLike, run: (this: any, a: any, b: any) => void, a: any, b: any): void {
  if (passLane === null) {
    const inHold =
      flushTransaction !== null ||
      passTx !== null ||
      ((data._owner._parentComputed?._flags as number) & REACTIVE_JOINED) !== 0;
    const prev = inHold && data._nodes.length ? new Set(data._nodes) : null;
    run.call(data, a, b);
    if (
      data._nodes.length &&
      (inHold ||
        flushTransaction !== null ||
        passTx !== null ||
        ((data._owner._parentComputed?._flags as number) & REACTIVE_JOINED) !== 0)
    ) {
      for (let i = 0; i < data._nodes.length; i++) {
        const n = data._nodes[i];
        if (inHold ? prev === null || !prev.has(n) : hasHeldInit(n)) {
          n._config |= CONFIG_HELD;
          data._owner._config |= CONFIG_HELD;
        }
      }
    }
    return;
  }

  if (!(data._owner._config & CONFIG_HELD)) {
    run.call(data, a, b);
    return;
  }

  const heldIdx: number[] = [];
  for (let i = 0; i < data._nodes.length; i++) {
    const n = data._nodes[i];
    if (n._config & CONFIG_HELD) {
      if (hasHeldInit(n)) heldIdx.push(i);
      else n._config &= ~CONFIG_HELD;
    }
  }
  if (heldIdx.length === 0) {
    data._owner._config &= ~CONFIG_HELD;
    run.call(data, a, b);
    return;
  }

  const prevLen = data._len;
  const prevNodes = data._nodes;
  const prevMappings = data._mappings;
  const prevItems = data._items;
  const prevRows = data._rows;
  const prevIndexes = data._indexes;

  if (prevLen === 0) {
    data._nodes = [];
    data._mappings = [];
    try {
      run.call(data, a, b);
    } catch (err) {
      data._nodes = prevNodes;
      data._mappings = prevMappings;
      throw err;
    }
    data._owner._config &= ~CONFIG_HELD;
    prevNodes[0].dispose();
    return;
  }

  if (prevItems !== undefined && !data._byIndex) {
    const keep = prevLen - heldIdx.length;
    const items = new Array(keep);
    const nodes = new Array(keep);
    const mappings = new Array(keep);
    const rows = prevRows ? new Array(keep) : undefined;
    const indexes = prevIndexes ? new Array(keep) : undefined;
    const heldSet = new Set(heldIdx);
    let k = 0;
    for (let i = 0; i < prevLen; i++) {
      if (heldSet.has(i)) continue;
      items[k] = prevItems[i];
      nodes[k] = prevNodes[i];
      mappings[k] = prevMappings[i];
      if (rows) rows[k] = prevRows![i];
      if (indexes) indexes[k] = prevIndexes![i];
      k++;
    }
    data._items = items;
    data._nodes = nodes;
    data._mappings = mappings;
    if (rows) data._rows = rows;
    if (indexes) data._indexes = indexes;
    data._len = keep;
    try {
      run.call(data, a, b);
    } catch (err) {
      data._items = prevItems;
      data._nodes = prevNodes;
      data._mappings = prevMappings;
      if (prevRows) data._rows = prevRows;
      if (prevIndexes) data._indexes = prevIndexes;
      data._len = prevLen;
      throw err;
    }
    if (data._indexes) {
      for (let i = 0; i < data._len; i++) {
        if (data._indexes[i]._value !== i || data._indexes[i]._pendingValue !== NOT_PENDING)
          setSignal(data._indexes[i], i);
      }
    }
    data._owner._config &= ~CONFIG_HELD;
    for (let i = 0; i < heldIdx.length; i++) prevNodes[heldIdx[i]].dispose();
    return;
  }

  const prevOffset = data._offset ?? 0;
  const heldMap = new Map<number, Root>();
  for (let i = 0; i < heldIdx.length; i++)
    heldMap.set(prevOffset + heldIdx[i], prevNodes[heldIdx[i]]);
  run.call(data, a, b);
  const curOffset = data._offset ?? 0;
  const toReplace: [slot: number, gIdx: number, old: Root][] = [];
  for (const [gIdx, oldNode] of heldMap) {
    const slot = gIdx - curOffset;
    if (slot >= 0 && slot < data._len && data._nodes[slot] === oldNode)
      toReplace.push([slot, gIdx, oldNode]);
  }
  if (toReplace.length === 0) {
    data._owner._config &= ~CONFIG_HELD;
    return;
  }
  const repNodes = new Array<Root>(toReplace.length);
  const repMappings = new Array<any>(toReplace.length);
  const repRows = data._rows ? new Array<Signal<any>>(toReplace.length) : undefined;
  try {
    for (let i = 0; i < toReplace.length; i++) {
      const [, gIdx] = toReplace[i];
      const owner = (repNodes[i] = createOwner());
      repMappings[i] = runWithOwner(owner, () => {
        if (repRows) {
          const r = (repRows[i] = signal(data._items![gIdx], rowSignalOptions));
          return data._map!(read.bind(null, r), gIdx);
        }
        return data._map!(gIdx);
      });
    }
  } catch (err) {
    for (let i = 0; i < repNodes.length; i++) repNodes[i]?.dispose();
    throw err;
  }
  if (data._mappings === prevMappings) data._mappings = prevMappings.slice();
  for (let i = 0; i < toReplace.length; i++) {
    const [slot, , oldNode] = toReplace[i];
    data._nodes[slot] = repNodes[i];
    data._mappings[slot] = repMappings[i];
    if (repRows) data._rows![slot] = repRows[i];
    oldNode.dispose();
  }
  data._owner._config &= ~CONFIG_HELD;
}

installGuessLayer(guessWrite);
installGuessHooks(
  laneOutcome,
  applyGuessesAt,
  () => lanes.length !== 0 && laneCorrections(),
  laneRow
);
