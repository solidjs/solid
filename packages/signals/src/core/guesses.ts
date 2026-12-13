// Optimistic writes (F-11, D-33) and their lane (F-6, S-57).
//
// A guess is its slot's value on the screen, ahead of the hold it was made
// over. Only that hold computes over the truth beneath it (`_pendingValue`);
// every other frame computes over what the lane shows. Readers of a guess run
// over the screen in a pass of their own (core.ts `screenPass`); what they
// produce is the lane, kept here (`covers`) until every request those passes
// made has answered, then revealed as one frame. Before another frame's
// values reach the screen the lane's readers of them run against those values,
// and the frame and the lane show together. When the truth beneath every
// guess a pass read equals the guess, that pass is its hold's too: it runs
// once, and its value is staged for the hold. The hold's landing commits the
// truth beneath each guess; the lane's other nodes re-derive on it.

import {
  CONFIG_AHEAD,
  REACTIVE_REASK,
  CONFIG_AUTHORITATIVE,
  CONFIG_COVERED,
  CONFIG_SLOT_NODE,
  CONFIG_FOLLOWS,
  CONFIG_FRAME,
  CONFIG_HELD,
  CONFIG_HELD_OWN,
  CONFIG_KEPT,
  CONFIG_HELD_FRAME,
  CONFIG_REDERIVE,
  CONFIG_STAGED,
  CONFIG_STAGED_ERROR,
  EFFECT_RENDER,
  NOT_PENDING,
  REACTIVE_CHECK,
  REACTIVE_DIRTY,
  REACTIVE_DISPOSED,
  REACTIVE_FRAME_READ,
  REACTIVE_JOINED,
  REACTIVE_MISSED_WAKE,
  REACTIVE_STAGED_READ,
  REACTIVE_ZOMBIE,
  STATUS_ERROR,
  STATUS_PENDING,
  STATUS_UNINITIALIZED,
  STATUS_NO_VALUE
} from "./constants.js";
import { clearStatus, isThenable, notifyStatus, settlePendingSource, stageError } from "./async.js";
import { devWarnOptimisticWhileLoading } from "./dev.js";
import { NotReadyError, StatusError } from "./error.js";
import { attrHooks } from "./attribution-hooks.js";
import { installRows } from "./rows.js";
import {
  context,
  creatorReads,
  dropKids,
  followers,
  isSame,
  ownKids,
  recompute,
  frameWake,
  screenPass,
  showKids,
  markLateLinker
} from "./core.js";
import { link, trimStaleDeps } from "./graph.js";
import { deleteFromHeap, enqueueSub } from "./heap.js";
import { installAheadHook, leftHook, setProbe } from "./lane-hook.js";
import {
  actionDepth,
  adopt,
  adopter,
  blocked,
  removalStagedBy,
  freshHook,
  isHidden,
  clock,
  deferredZombies,
  dirtyQueue,
  dropFlushTx,
  flushTransaction,
  GlobalQueue,
  globalQueue,
  holdNode,
  insertSubs,
  joinFuture,
  liveTx,
  merge,
  question,
  schedule,
  staleReader,
  queueEffectRun,
  transactions,
  txOf,
  type Transaction,
  newTransaction
} from "./scheduler.js";
import type { Computed, Signal } from "./types.js";

type Node = Signal<any> | Computed<any>;
/** What a lane is about to show of a node: the value, the hold it shows ahead
 * of, whether it is a written guess, whether its pass read another frame's
 * stagings, the children that pass created, and whether the pass is its
 * hold's too. */
type Cover = [
  value: unknown,
  hold: Transaction,
  guess: unknown,
  saw: unknown,
  kids: any,
  own: unknown
];
// `saw`: 1 it read another frame's stagings; 2 it read the screen's value of
// something a hold has staged; 4 it is the answer to a request.
/** Guesses written since the last flush: nothing shows them before it (F-10). */
const written = new Map<Signal<any>, unknown>();
const covers = new Map<Node, Cover>();
/** Companion holds, with the lane each lands with (`guessCompanion`), or the
 * node whose request it waits on (`guessPending`). */
const lags = new Map<Transaction, any>();
/** The hold each node showing a lane's value shows ahead of (CONFIG_AHEAD). */
const shown = new Map<Node, Transaction>();
/** Lane nodes whose value for their hold is not known: another frame changed
 * what they read. Their hold asks it before it lands (F-2). */
const owed = new Map<Computed<any>, Transaction>();
/** Requests made by passes over the screen, still out; `own`: the hold's too. */
const asks = new Map<
  Computed<any>,
  [flight: PromiseLike<unknown>, hold: Transaction, own: unknown, kids: any, node: any]
>();
/** Frames whose values a lane read before they reached the screen, with that lane's hold (S-57). */
const tied = new Map<Transaction, Transaction>();
/** The readers to run over the screen at the next seam. */
const queue = new Set<Computed<any>>();
/** Lanes that could not show at the last seam, with whether a request of theirs held them (else a frame they read did). */
const stuck = new Map<Transaction, unknown>();
/** Readers given their frame's pass as well as the lane's: their frame does not wait for the lane. */
const loose = new Set<Computed<any>>();
/** Nodes a lane pass created, with that lane's hold and whether the pass was its hold's too. */
const born = new WeakMap<Computed<any>, [Transaction, unknown]>();
/** Nodes showing an error a lane pass threw (F-12), and that error for a derivation. */
const failed = new WeakSet<Node>();
const errs = new WeakMap<Node, unknown>();
/** Boundary outputs waiting for their lane to be able to show: a boundary keeps
 * one fallback-or-content decision, so it takes the lane's pass only then (F-3, F-12). */
const deferred = new Set<Computed<any>>();
const structure = (el: Computed<any>): unknown => !(el as any)._type && el._config & CONFIG_FRAME;
/** Readers the lane took from a frame's work: that frame's pass of them is still to come if the lane lets them go. */
const taken = new Set<Computed<any>>();
/** Readers whose frame's pass the lane took and answered with a value it has not shown yet. */
const lent = new WeakSet<Computed<any>>();
/** Slots holding a written guess, covered or shown. */
export const guessed = new Set<Node>();
/** What a guessed or revealed node's hold has beneath it that is not newer than
 * the guess: the truth it was written over, or the value it reverts to (D-34). */
export const reverts = new WeakMap<Node, unknown>();
/** Slots showing a guess that another hold's lane reached (D-33). */
const under = new WeakSet<Node>();
/** Store derives a lane reached under a shown guess, with the lane's hold. */
const parked = new Map<Computed<any>, Transaction>();
/** The runs of what a lane pass made in the heap mounted: first in the round's effect phase. */
const mounted: [any[], any[]] = [[], []];
/** The nodes whose own pass ran in this flush, at its seam. */
const ran = new Set<Computed<any>>();
/** The frame this flush joined, at the seam. */
let frame: Transaction | null = null;
/** The running pass over the screen is its hold's too. */
let owning: unknown;

function owe(n: Computed<any>, h: Transaction): void {
  owed.set(n, h);
  // Should the hold land without its pass, the landing re-derives it (D-9).
  staleReader(n, h);
}
/** A hold about to land first asks what `n` is without the guess (F-2). */
function askFirst(n: Computed<any>, h: Transaction | null): void {
  owed.delete(n);
  if (h && !(n._flags & REACTIVE_DISPOSED)) recompute(n);
}
/** Its hold has its answer: nothing is owed, and the landing has nothing to re-derive. */
function settled(n: Computed<any>): void {
  owed.delete(n);
  n._flags &= ~REACTIVE_FRAME_READ;
}
function unask(el: Computed<any>): void {
  const a = asks.get(el);
  if (a) (asks.delete(el), dropKids(a[3]));
}
/** `el` belongs to what a lane pass of an owner above it replaces when the
 * lane shows: it is not the lane's to run (F-11). */
function replaced(el: Computed<any>): unknown {
  for (let c: any = el, p: any = el._parent; p; c = p, p = p._parent) {
    const cv = covers.get(p);
    if (cv && !cv[2]) {
      let k = cv[4] && cv[4]._nextSibling;
      while (k && k !== c) k = k._nextSibling;
      if (!k) return true;
    }
  }
}
/** `n`'s lane has it in the error its pass threw, and that lane is still
 * there: about to show it, or showing it ahead of a hold that has not landed. */
const erring = (n: Computed<any>): boolean =>
  laneErr(n) !== undefined &&
  !!(covers.has(n) || (n as any)._type || (n._config & CONFIG_AHEAD && holdOf(n)));
/** The error `n`'s lane pass threw, covered or shown. */
function laneErr(n: Node): unknown {
  const c = covers.get(n);
  return c ? ((c[3] as number) & 8 ? c[0] : undefined) : failed.has(n) ? errs.get(n) : undefined;
}
/** What `n`'s hold commits is not what its lane shows. */
function moves(n: Node): unknown {
  const e = laneErr(n);
  return e !== undefined
    ? !(n._config & CONFIG_STAGED_ERROR && n._pendingValue === e)
    : n._pendingValue !== NOT_PENDING &&
        (n._config & CONFIG_STAGED_ERROR || !isSame(n, n._value, n._pendingValue));
}
/** Every lane value `el` reads is what its hold commits there, and its hold
 * changed nothing else it reads: the hold's pass of `el` is the lane's (F-11). */
function confirmed(el: Computed<any>, lax?: boolean, guesses?: unknown): boolean {
  let any = !!lax;
  for (let d = el._deps; d !== null; d = d._nextDep) {
    const n = d._dep,
      c = covers.get(n);
    if (c || n._config & CONFIG_AHEAD) {
      const e = laneErr(n);
      // (`guesses`: a guess is not what its hold commits, and stands all the same.)
      if (guesses && guessed.has(n)) {
      } else if (
        e !== undefined
          ? !(n._config & CONFIG_STAGED_ERROR && n._pendingValue === e)
          : n._pendingValue === NOT_PENDING ||
            n._config & CONFIG_STAGED_ERROR ||
            !isSame(n, n._pendingValue, c ? c[0] : n._value)
      )
        return false;
      any = true;
    } else if (n._pendingValue !== NOT_PENDING) return false;
  }
  return any;
}

/** Companions (verdict.ts), with the node each stands for: the engine writes each one's guess. */
export const companions = new Map<Computed<any>, Node>();
/** `c`'s guess is `n`'s newest value, ahead of the hold that has it (F-6, 11-26). */
/** Nodes whose screen shows an error and never showed an answer. */
const unresolved = new WeakSet<Node>();
export function guessCompanion(c: Computed<any>, n: Node, born?: unknown): void {
  if (c._flags & REACTIVE_DISPOSED) return void companions.delete(c);
  // (No guess over a node that never answered: its error is all it has, S-56.)
  if ((n as Computed<any>)._statusFlags & STATUS_NO_VALUE) unresolved.add(n);
  else if (!(n as any)._x?._shownError) unresolved.delete(n);
  if (unresolved.has(n)) return;
  const cv = covers.get(c),
    // An answer a lane has not shown is its newest too (D-22, S-33).
    k = !(n._config & CONFIG_AHEAD) && covers.get(n),
    l = k && liveTx(k[1]),
    v = k ? k[0] : n._pendingValue;
  // (Staged in this flush: its frame's, if the flush has one.) Of a lane: a
  // hold of its own that lands with the lane, so the lane's requests do not
  // hold it (F-6).
  let g: Transaction;
  const h = k
    ? l &&
      (cv && lags.get(liveTx(cv[1])!) === l
        ? liveTx(cv[1])
        : (lags.set((g = newTransaction()), l), g))
    : !(n._config & (CONFIG_COVERED | CONFIG_AHEAD)) &&
      v !== NOT_PENDING &&
      // (A re-asked first answer is its newest: the companion derives it, no guess.)
      !reasked(n) &&
      (n._config & CONFIG_HELD
        ? liveTx(txOf(n))
        : // (With no frame, an answer staged while a new question is out is
          // the flush's frame's, as the pending guess beside it is: D-22.)
          frame ||
          ((n as Computed<any>)._statusFlags & STATUS_PENDING &&
            (joinFuture(null), (frame = flushTransaction))));
  if (!h)
    // (With no guess left, it is the node again: a value its hold reverted it
    // to that the node does not show re-derives, D-22.)
    return void (
      !cv &&
      ended.has(c) &&
      v === NOT_PENDING &&
      !(c._statusFlags & STATUS_UNINITIALIZED) &&
      !isSame(c, c._value, n._value) &&
      (enqueueSub(c), schedule())
    );
  // (An error a hold has staged is its newest answer too: D-41.)
  const e = (k ? (k[3] as number) & 8 : n._config & CONFIG_STAGED_ERROR) ? 8 : 0;
  if (
    (cv && liveTx(cv[1]) !== h) ||
    (e
      ? laneErr(c) !== v
      : laneErr(c) !== undefined ||
        // (An error the screen still shows of it: an equal value is a recovery, D-41.)
        (!cv && c._x?._shownError) ||
        !isSame(c, cv ? cv[0] : c._value, v))
  )
    (cover(c, v, h, 1, e),
      // (Born over a hold's answer: `latest` shows it from the start, a guess shown, F-6.)
      born && c._config & CONFIG_HELD && reveal(c, covers.get(c)!, h));
}
/** A first answer this flush staged, re-asked over a source's request (D-22). */
const reasked = (n: any): unknown =>
  (n._statusFlags & (STATUS_PENDING | STATUS_UNINITIALIZED)) ===
    (STATUS_PENDING | STATUS_UNINITIALIZED) &&
  n._pendingValue !== NOT_PENDING &&
  !(n._config & CONFIG_HELD);
/** Pending companions (verdict.ts), with the node each stands for. */
export const pendings = new Map<Signal<boolean>, Node>();
/** `p` is guessed true ahead of the hold that answers a question `n` has out (D-23). */
export function guessPending(p: Signal<boolean>, n: Node, atSeam?: unknown): void {
  const q = GlobalQueue._question!(n);
  const a = asks.get(n as Computed<any>),
    cv = covers.get(n);
  // (Over a re-asked first answer, the request is the question: a hold of its
  // own, as for its own request, D-22.)
  const f = atSeam && reasked(n);
  let h =
    q && !f
      ? (n._config & CONFIG_HELD && liveTx(txOf(n))) ||
        (a && liveTx(a[1])) ||
        (cv && liveTx(cv[1])) ||
        (flushTransaction && liveTx(flushTransaction))
      : null;
  // A question no hold answers is over its own request, as a guess over a
  // request in flight is (RUL-4): the request opens the hold.
  // A request of its own is a hold of its own: the flush that asked it is not
  // that request's (D-1). Its readers already see it in flight: the guess
  // tells them nothing new.
  let o: unknown;
  if (q && !h && atSeam && (n as Computed<any>)._statusFlags & STATUS_PENDING)
    (lags.set((h = newTransaction()), n), (o = GlobalQueue._flying!(n) && 128));
  const c = covers.get(p),
    now = c ? c[0] : p._value;
  // (A hold that showed it pending and now stages no change: the question is over, D-41.)
  const w = c
    ? c[1]
    : n._config & CONFIG_HELD &&
      shown.get(p) === txOf(n) &&
      ((n as Computed<any>)._pendingValue === NOT_PENDING ||
        isSame(n, n._value, (n as Computed<any>)._pendingValue)) &&
      liveTx(txOf(n));
  if (h ? !now || (c && liveTx(c[1]) !== h) : now && w)
    cover(p, !!h, (h || w) as Transaction, 1, o);
  // (Born over a hold's question: isPending shows it from the start, as latest does.)
  if (atSeam === 0 && h && n._config & CONFIG_HELD && h === liveTx(txOf(n)))
    reveal(p, covers.get(p)!, h);
}
/** All `sub` reads of its own hold is a guess the screen shows: a re-ask
 * through it is the lane's value, not a question the hold asks (X3, X4). */
const shownOnly = (sub: Computed<any>): unknown => {
  const t = txOf(sub);
  let guess;
  for (let d = sub._deps; d !== null; d = d._nextDep)
    if (d._dep._config & CONFIG_HELD && txOf(d._dep) === t) {
      if (!(d._dep._config & CONFIG_AHEAD)) return;
      guess = 1;
    }
  return guess;
};
/** A pending guess over a request that has ended is over, before its hold's seam. */
GlobalQueue._over = p => {
  const c = covers.get(p),
    h = c ? c[1] : shown.get(p),
    n = h && lags.get(liveTx(h)!);
  return (
    n &&
    !(n[4]
      ? asks.get(n[4])?.[0] === n[0]
      : (n as Computed<any>)._statusFlags & STATUS_PENDING || asks.has(n as Computed<any>))
  );
};
/** Guesses written after a flush's seam, with the frame they were written in. */
const late = new Map<Node, Transaction | null>();
const lates = (): unknown => {
  for (const n of written.keys()) late.has(n) || late.set(n, flushTransaction);
  // (A lane whose last request reader the effects unmounted shows now: F-2.)
  for (const [h, a] of stuck) if (a && liveTx(h) && !asking(h)) return 1;
  return written.size;
};
/** `n` as its newest guess has it: what a guess written now composes on. */
export const standing = (n: Signal<any>): unknown =>
  written.has(n) ? written.get(n) : covers.has(n) ? covers.get(n)![0] : n._value;
/** A flush's written guesses take their holds (installed by the first write). */
let places: (() => void) | undefined;
/** Guesses placed at this seam: what their batch staged beneath is not newer. */
const fresh = new Set<Node>();
function place(): void {
  for (const [n, v] of written) {
    // A slot already ahead of a hold: the write is over that hold too, and
    // a frame of its own entangles with it (D-33).
    const o = holdOf(n);
    // (Written after an earlier seam, by an action a cleanup or an effect
    // started: judged in that action's frame, not this flush's, #5239.)
    let h = late.has(n) ? (late.get(n) && liveTx(late.get(n)!)) || o : frame || o;
    late.delete(n);
    // A guess over its own request in flight is over that request: it shows
    // until the answer judges it (RUL-4, #2951). Before the first answer (S-56).
    // (A store's key: over its derive's request.)
    if (
      !h &&
      (n._subs !== null || (n as any)._host) &&
      ((n as any)._host?._fam?.node || n)._statusFlags & STATUS_PENDING
    ) {
      joinFuture(null);
      h = frame = flushTransaction!;
    }
    if (h) {
      if (o && o !== h && !keySet(n)) (merge(o, h), guessed.has(n) && under.add(n));
      cover(n, v, h, 1);
      written.delete(n);
      fresh.add(n);
      // (The truth it was written over is not newer than it.)
      reverts.set(n, n._pendingValue);
    }
  }
}
export function optimisticWrite<T>(n: Signal<T>, v: T | ((prev: T) => T)): T {
  if (__DEV__ && !guessed.has(n)) devWarnOptimisticWhileLoading(n as any);
  if (typeof v === "function") v = (v as (prev: T) => T)(standing(n) as T);
  written.set(n, v);
  // (A pass reading a lane writes its guess in that lane: it is nested in it.)
  const l = context && (context as any)._fn && laneOf(context as Computed<any>);
  l && late.set(n, l);
  places ||
    ((places = place),
    (GlobalQueue._late = lates),
    (note = noteGuess),
    (parks = park),
    (GlobalQueue._entangle = entangle),
    installRows());
  entangle();
  // Observe tier: the guess carries the origin it was written under.
  if (__OBSERVE__ && attrHooks !== null) attrHooks.staged(n);
  schedule();
  return v as T;
}

/** The hold `n` shows, or is about to show, ahead of. */
export const holdOf = (n: Node): Transaction | null | undefined =>
  n._config & CONFIG_COVERED
    ? liveTx(covers.get(n)![1])
    : n._config & CONFIG_AHEAD
      ? liveTx(shown.get(n)!)
      : null;
/** The lane `el` reads: that of a value it read, or the one it shows. */
function laneOf(el: Computed<any>, cur?: unknown): Transaction | null | undefined {
  let h;
  // (A lag hold waits on another: a read of that one's is the pass's lane.)
  // (`cur`: only what its last pass read, not the tail its frame keeps.)
  for (let d = el._deps; d !== null && (!h || lags.has(h)); d = d._nextDep)
    if (!cur || d._gen === el._depGen) h = holdOf(d._dep) || h;
  return (
    h ||
    (el._config & CONFIG_AHEAD ? holdOf(el) : null) ||
    bornIn(el) ||
    (led.has(el) && liveTx(led.get(el)!))
  );
}
const bornIn = (el: Computed<any>): Transaction | null | undefined => {
  const b = born.get(el);
  return b && liveTx(b[0]);
};
/** The hold whose pass made `c` and has not shown it yet (D-1). */
function maker(c: Computed<any>): Transaction | null | undefined {
  for (let k: any = c, p: any = c._parent; p; k = p, p = p._parent)
    if (
      !(k._flags & REACTIVE_ZOMBIE) &&
      (p._config & CONFIG_STAGED ||
        (p._x && (p._x._pendingFirstChild !== null || p._x._pendingDisposal !== null)))
    )
      return p._config & CONFIG_HELD ? liveTx(txOf(p)) : frame;
}
/** A lane's request for `el` is out, or its lane cannot show its answer yet (D-23, S-54). */
export const waiting = (el: Node): unknown => {
  const a = asks.get(el as Computed<any>);
  // (A request whose lane has ended is nobody's.)
  if (a && liveTx(a[1])) return true;
  const c = el._config & CONFIG_COVERED && covers.get(el),
    h = c && !c[2] && liveTx(c[1]);
  return h && asking(h);
};
/** A lane's request for `el` went out or came back: `isPending` readers of it run again over the screen (D-23). */
function wake(el: Node, n: Node = el): void {
  const pc = GlobalQueue._pc?.(el);
  // (A sync derivation of it waits on that request too: D-23.)
  for (let s = el._subs; s !== null; s = s._nextSub)
    (s._sub as any)._x?._inFlight || wake(s._sub, n);
  if (!pc) return;
  // A lane's own request shows when the lane has answered (F-6); the guess
  // that it is out shows now, in a hold of its own that lands when it is back.
  if (asks.has(n as Computed<any>) && !covers.has(pc)) {
    const g = newTransaction();
    lags.set(g, n);
    cover(pc, true, g, 1);
  } else for (let s = pc._subs; s !== null; s = s._nextSub) follow(s._sub);
}
/** A written guess is shown, or about to be, ahead of `h`. */
const guessing = (h: Transaction): unknown => {
  // (A guess its hold's truth already equals is that truth: F-11.)
  for (const n of guessed)
    if (
      holdOf(n) === h &&
      (n._pendingValue === NOT_PENDING ||
        n._config & CONFIG_STAGED_ERROR ||
        !isSame(n, n._pendingValue, covers.has(n) ? covers.get(n)![0] : n._value))
    )
      return true;
};
/** A pass of something reads `n` now: its last pass's links, or the full list of
 * one that errored (D-10: a kept tail is not a read; a pass that threw never got there). */
const read = (n: Node): boolean => {
  for (let s = n._subs; s !== null; s = s._nextSub)
    if (
      (s._gen === s._sub._depGen || (s._sub as Computed<any>)._x?._error != null) &&
      // (Behind a fallback a reader is not on screen: it holds nothing, B3.)
      !isHidden(s._sub) &&
      // (Nor under a boundary a change re-armed: its fallback answers for it.)
      !(!(s._sub._statusFlags & STATUS_UNINITIALIZED) && freshHook?.(s._sub as any)) &&
      // (Nor a guess, nor a companion, which is its node's guess: the guess is
      // what the screen has of the reader, D-34.)
      !guessed.has(s._sub) &&
      !companions.has(s._sub as Computed<any>)
    )
      return true;
  return false;
};

const asking = (h: Transaction): boolean => {
  for (const [el, a] of asks) {
    const l = liveTx(a[1]);
    if (!l) unask(el);
    // A request nothing on screen reads holds nothing (F-2, F-3).
    else if (l === h && ((el as any)._type || read(el))) return true;
  }
  return false;
};

/** `n` is held for what its hold commits beneath the lane's value of it, not as that hold's work. */
const keep = (n: Node): number => (n._config = (n._config & ~CONFIG_HELD_OWN) | CONFIG_KEPT);
/** A lane pass of `n` is its hold's too: its value is what the hold commits (F-11). */
function stage(n: Node, v: unknown, h: Transaction): void {
  const prev = n._pendingValue === NOT_PENDING ? n._value : n._pendingValue;
  n._pendingValue = v;
  n._config & CONFIG_HELD || holdNode(n, h);
  keep(n);
  settled(n as Computed<any>);
  if (!isSame(n, prev, v)) insertSubs(n);
}
/** `v` is `n`'s value in the lane of hold `h`, from now. */
function cover(
  n: Node,
  v: unknown,
  h: Transaction,
  guess?: unknown,
  saw?: unknown,
  kids?: any,
  own?: unknown
): void {
  const c = covers.get(n),
    err = (saw as number) & 8;
  // (Against an error the lane has of it, any value is a change, and so is an error.)
  const same =
    !err &&
    laneErr(n) === undefined &&
    // (Nor against an error the screen still shows of it: a recovery is a change, D-41.)
    !(!c && n._x && n._x._shownError) &&
    isSame(n, c ? c[0] : n._value, v);
  if (c) dropKids(c[4]);
  // A guess takes its slot even when it equals what shows: a later write to
  // the slot entangles with its hold (D-33). A derivation that did not change is left alone.
  else if (same && !guess && !own && !kids) return;
  covers.set(n, [
    v,
    h,
    guess || (c && c[2]),
    own ? 0 : ((saw as number) & 352) | (((saw as number) | ((c && c[3]) as number)) & 23) | err,
    kids,
    own
  ]);
  if (guess) guessed.add(n);
  n._config |= CONFIG_COVERED;
  if (own && !(n as any)._type) stage(n, v, h);
  // (A guess equal to what shows changes nothing its readers read: F-9.)
  if (!same && !((saw as number) & 128))
    for (let s = n._subs; s !== null; s = s._nextSub) follow(s._sub);
}
/** Boundary outputs an `on` pass over a lane's value armed, with that lane. */
const led = new WeakMap<Computed<any>, Transaction>();
/** A boundary's `on` that read a lane's value (a guess, `latest`) arms it in
 * that lane: the swap shows now, beside the held frame (D-17, S-21). */
GlobalQueue._lead = (on, out) => {
  const h = laneOf(on);
  if (h) (led.set(out, h), follow(out));
  return h;
};
/** `c` read a lane value: it runs over the screen. Not a reader of the truth (`until`, `refresh`). */
function follow(c: Computed<any>): void {
  if (!(c._config & CONFIG_AUTHORITATIVE)) (queue.add(c), (c._config |= CONFIG_FOLLOWS));
}
/** Holds whose guesses an action read imperatively (its body, a setter), with
 * the question it asks: a guess it writes next derives from them (#4788, D-33). */
let reads: [Transaction, number][] = [];
/** An action's read of a live guess outside any pass is noted (#4788). */
const noteGuess = (n: Node): void => {
  const h = actionDepth && guessed.has(n) && (!context || (context as any)._root) && holdOf(n);
  if (h) (reads = reads.filter(r => liveTx(r[0]))).push([h, question]);
};
/** A guess this action writes derives from the guesses it read: their holds
 * are its own, as a setter's draft read of a held write is (D-33, #4788). */
export const entangle = (): void => {
  for (const r of reads) r[1] === question && liveTx(r[0]) && joinFuture(r[0]);
};
/** A store's derive a lane reached while one of its keys shows a guess asks a
 * new question under that guess: the holds entangle and the lane waits (D-33,
 * D-34). Installed by the first written guess: before one, no key shows one. */
let parks: ((el: Computed<any>, h?: Transaction) => void) | undefined;
const park = (el: Computed<any>, l?: Transaction): void => {
  // A slot showing a guess, reached by a lane: the two holds entangle (D-33).
  if (l) {
    // (Not a companion: a lane's pass of it is its node's newest, ahead of its guess.)
    const o =
      guessed.has(el) && !companions.has(el) && el._config & CONFIG_AHEAD && liveTx(shown.get(el)!);
    if (o && o !== l) (merge(o, l), under.add(el));
    return;
  }
  const h = (el as any)._fam && !(el._flags & REACTIVE_DISPOSED) && laneOf(el);
  if (h)
    for (const n of guessed)
      if ((n as any)._host?._fam === (el as any)._fam && n._config & CONFIG_AHEAD) {
        const o = liveTx(shown.get(n)!);
        // (A lane that guessed the store itself is already that hold's: it shows.)
        if (o && o !== h) (merge(o, h), parked.set(el, h));
        break;
      }
};
/** Installed by the first written guess: before one, no action has a guess to derive from. */
let note: ((n: Node) => void) | undefined;
GlobalQueue._covered = n => {
  note && note(n);
  const c = covers.get(n);
  // Its lane pass threw: its readers meet the error (F-12).
  if (c ? (c[3] as number) & 8 : failed.has(n)) throw c ? c[0] : errs.get(n);
  // A derivation the lane did not write meets the error its frame has (D-41, #4106).
  if (!guessed.has(n) && (n as Computed<any>)._statusFlags & STATUS_ERROR) throw n._x!._error;
  return c ? c[0] : n._value;
};
/** Passes over the screen that wrote a signal: what they wrote is not what their hold commits there. */
const wrote = new WeakSet<Computed<any>>();
GlobalQueue._born = (el, pass) => {
  const h = laneOf(pass);
  if (h) (born.set(el, [h, owning]), (el._config |= CONFIG_FOLLOWS));
};
GlobalQueue._wrote = (el, v, pass) => {
  const h = laneOf(pass);
  if (!h) return NOT_PENDING;
  wrote.add(pass);
  const c = covers.get(el);
  if (typeof v === "function") v = v(c ? c[0] : el._value);
  cover(el, v, h, 0, 0, null, owning);
  return v;
};
GlobalQueue._nested = (c, el) => {
  const h = holdOf(el);
  // The landing re-derives it when what it read changes (D-9).
  if (h) ((c._config |= CONFIG_FOLLOWS), staleReader(c, h));
};
GlobalQueue._unmoved = el => {
  failed.delete(el);
  for (let d = el._deps, m; d !== null; d = d._nextDep) {
    const n = d._dep;
    if (
      owed.has(n as Computed<any>) ||
      ((n as Computed<any>)._statusFlags & STATUS_UNINITIALIZED && !failed.has(n)) ||
      ((m = companions.get(n as Computed<any>))
        ? // (A companion lands as its node does: what the node shows after.
          // With `equals: false` every commit is a change, 12-09 Q4.)
          m._config & CONFIG_STAGED_ERROR ||
          m._equals === false ||
          !isSame(n, n._value, m._pendingValue !== NOT_PENDING ? m._pendingValue : m._value)
        : moves(n))
    )
      return false;
  }
  return true;
};
GlobalQueue._outside = (el, c, tracked) => {
  let h = holdOf(el),
    g;
  const a = tracked && asks.get(el as Computed<any>);
  let t = a && liveTx(a[1]);
  if (t) {
    const fresh = !(c._config & CONFIG_FOLLOWS) && !readBy(el, c);
    // (A request of a pass that read `latest()` is its lane's question even when
    // its hold asks the same: a new reader waits for that answer, not the hold.
    // An effect over a lane value it shows already shows it as a stale reader, F-6.)
    if (a![2] && !(fresh && (!(el._config & CONFIG_AHEAD) || !(c as any)._type) && readsAhead(el)))
      mix(c, t as Transaction, el);
    // A new reader would show the node before its lane's answer (F-6), and
    // so would one of a node its hold owes a pass: no value for this frame yet (F-2).
    else if (fresh || owed.has(el as Computed<any>))
      throw (
        link(el, c),
        lags.set((t = lagOf(a)), a),
        staleReader(c, t),
        joinFuture(t),
        new NotReadyError(el)
      );
  }
  // A pass that joined this flush's hold by a plain read, then reads a guess,
  // starts over as the guess's reader (11-26, D-25).
  if (h && tracked && c === adopter && c._flags & REACTIVE_JOINED) restart(c, el);
  // A truth reader reads the truth beneath a guess, held: its hold's, unless it
  // confirms the guess, then it is the truth already (#3898, D-34).
  if (!h || c._config & CONFIG_AUTHORITATIVE) {
    // (Beneath a derivation of a guess, what its hold reverts it to is no
    // truth: the truth reader waits for its hold's own pass, D-31.)
    if (h && reverts.get(el) === el._pendingValue && !guessed.has(el))
      throw (link(el, c), new NotReadyError(el));
    return !!(
      h &&
      guessed.has(el) &&
      el._pendingValue !== NOT_PENDING &&
      (isSame(el, (g = (covers.get(el) || [el._value])[0]), el._pendingValue) ||
        // (A store row's echo: reconcile would write nothing into it.)
        (el._config & CONFIG_SLOT_NODE && GlobalQueue._echoes?.(g, el._pendingValue)))
    );
  }
  // Its hold's pass: the truth beneath, and a pass over the screen follows.
  if (
    (flushTransaction && liveTx(flushTransaction) === h) ||
    (c._config & CONFIG_HELD && txOf(c) === h)
  ) {
    // (Before a pass of a hold about to land reads it: as at the seam.)
    const ow = owed.get(el as Computed<any>);
    ow && liveTx(ow) === h && !blocked(h) && askFirst(el as Computed<any>, h);
    return (tracked && followers.push(c), false);
  }
  if (el._config & CONFIG_AHEAD) {
    // The landing re-derives it (D-9).
    if (tracked) staleReader(c, h);
    // The error its lane pass threw is what the screen has of it (F-12).
  } else {
    // Before the lane shows, its pass over the screen follows.
    if (tracked) follow(c);
    // A truth staged beneath a guess the screen has not shown reads as any staged value does:
    // to its own frame's passes it is the answer (D-34: a different one voids the guess).
    if (el._pendingValue !== NOT_PENDING) return false;
    // A node the screen has no value for — no answer yet, or an error — reads as any other.
  }
  if (tracked) laneRead.set(c, c._depGen);
  return true;
};
/** The hold readers new to `el` wait in while its lane asks: one per request (F-6, D-9). */
const lagOf = (a: any): Transaction => {
  for (const [t, s] of lags) if (s[0] === a[0] && liveTx(t)) return liveTx(t)!;
  return newTransaction();
};
/** `c` read `el` on its last pass. */
/** `el`'s pass read `latest()` or `isPending()`: its request is a lane's question. */
const readsAhead = (el: Node): unknown => {
  for (let d = (el as any)._deps; d; d = d._nextDep) if (companions.has(d._dep)) return 1;
};
const readBy = (el: Node, c: Computed<any>): unknown => {
  for (let s = el._subs; s !== null; s = s._nextSub) if (s._sub === c) return 1;
};
/** A mount that reads a value shown ahead of a hold and one that hold's lane
 * still has in flight would show before it is ready: it waits with the hold,
 * born held, and the landing re-derives it (D-1, F-6). A reader already on
 * screen keeps its tear: that is what a guess shows. (One node is one value.)
 * A first pass's links are its reads so far: either order. */
function mix(c: Computed<any>, h: Transaction, el: Node): void {
  if (c._statusFlags & STATUS_UNINITIALIZED)
    for (let d = c._deps, n; d !== null; d = d._nextDep)
      if ((n = d._dep) !== el && n._config & CONFIG_AHEAD && holdOf(n) === h)
        throw (link(el, c), staleReader(c, h), joinFuture(h), new NotReadyError(el));
}
/** Passes that read a guess as the screen's, and which of their passes (held weakly). */
const laneRead = new WeakMap<Computed<any>, number>();
/** A pass that reads a guess and a held value reads the screen's: it does not
 * join the hold, in either order. One that joined starts over as the guess's
 * reader, and the flush it would have held is its own again (11-26, D-25). */
function restart(c: Computed<any>, el?: Node): void {
  if (
    c._config & (CONFIG_FOLLOWS | CONFIG_AUTHORITATIVE) ||
    c._statusFlags & STATUS_UNINITIALIZED ||
    (c._x && c._x._inFlight)
  )
    return;
  dropFlushTx();
  el && link(el, c);
  follow(c);
  c._flags = (c._flags & ~REACTIVE_JOINED) | REACTIVE_MISSED_WAKE;
  c._loading = true;
  throw new NotReadyError(null);
}
/** Passes a probe served the screen of a held node, and which of their passes (held weakly). */
const probed = new WeakMap<Computed<any>, number>();
export const noteProbe = (c: Computed<any>): void => void probed.set(c, c._depGen);
/** Passes that start again in the hold their probe served the screen of. */
export const rejoin = new WeakSet<Computed<any>>();
GlobalQueue._join = c => {
  if (laneRead.get(c) === c._depGen) restart(c);
  // (Its pass is over: it starts again in the hold, one world per pass, D-1.)
  if (probed.get(c) === c._depGen)
    throw (rejoin.add(c), markLateLinker(c), new NotReadyError(null));
  adopt(c);
};

/** A record's key-set node: it only says the keys changed. Each key is its own
 * slot, so two holds that add different keys settle apart (D-33). */
const keySet = (n: any): boolean => n._host && n._host.k === n && !n._host.l;

/** The lane's value becomes what the screen shows of `n` (F-11). `landing`:
 * its hold lands at this seam, and the commit is the reveal. */
function reveal(
  n: Node,
  [v, , guess, saw, kids, own]: Cover,
  h: Transaction,
  landing?: unknown
): void {
  n._config &= ~CONFIG_COVERED;
  lent.delete(n as Computed<any>);
  const type = (n as any)._type,
    c = n as Computed<any>;
  // What the node shows are this pass's children. A held pass of its own keeps its lists.
  const parked =
      c._config & CONFIG_STAGED ||
      (c._x && (c._x._pendingFirstChild !== null || c._x._pendingDisposal !== null)),
    had = !guess && (kids || c._firstChild != null || c._disposal != null);
  if (had) {
    showKids(c, kids, own);
    // A held node waiting on children the lane's replaced waits on nothing
    // now: its hold asks it again before it lands (F-2).
    if (!own && c._statusFlags & STATUS_PENDING && c._config & CONFIG_HELD) {
      for (const s of c._x?._pendingSources || []) settlePendingSource(c, s);
      clearStatus(c);
      owe(c, h);
    }
  }
  const err = (saw as number) & 8;
  if (type) {
    if (err) {
      // No boundary takes it: an error its hold has not committed halts
      // nothing. The effect keeps what it shows; the landing re-derives it (D-9).
      // (A user effect's own error arm takes its error: never a halt.)
      if (type === EFFECT_RENDER && !globalQueue.notify(c, STATUS_ERROR, STATUS_ERROR, v))
        return landing ? undefined : staleReader(c, h);
      // Its pass threw: the effect is in error on the screen, as after any pass (F-12).
      (failed.add(n), errs.set(n, v));
      notifyStatus(c, STATUS_ERROR, v);
    } else {
      // (A guess is shown like a write: an effect its pass showed waits on nothing on screen.)
      if (type === EFFECT_RENDER && c._statusFlags & STATUS_UNINITIALIZED) {
        clearStatus(c, true);
        // (Nor is it its hold's mount: it shows now, and the landing re-derives it, D-9.)
        if (c._config & CONFIG_HELD) ((c._config &= ~CONFIG_HELD), (c._x!._transaction = null));
      }
      // (Unchanged, it owes no run — but its hold's landing still re-derives it, D-9.)
      if (Object.is((n as any)._prevValue, v)) {
        if (!(n as any)._modified && !((saw as number) & 64))
          return landing ? undefined : staleReader(n as Computed<any>, h);
        // Its hold's pass staged a run; the lane still shows what the effect last ran with.
        if (ran.has(n as Computed<any>)) {
          n._value = v;
          (n as any)._modified = false;
          return landing ? undefined : staleReader(n as Computed<any>, h);
        }
      }
      n._value = v;
    }
    (n as any)._modified = true;
    globalQueue.enqueue(
      type,
      ((n as any)._boundRunEffect ??= GlobalQueue._runEffect.bind(null, n as any))
    );
    // The landing re-derives it (D-9), unless its pass read nothing a hold has.
    return landing || !laneOf(n as Computed<any>, 1)
      ? undefined
      : staleReader(n as Computed<any>, h);
  }
  if (guess) {
    // What the hold commits: the value the guess reverts to, until a truth is
    // staged. A node with no answer yet reverts to having none (S-56).
    if (n._pendingValue === NOT_PENDING && !(c._statusFlags & STATUS_UNINITIALIZED))
      reverts.set(n, (n._pendingValue = n._value));
    if (!(n._config & CONFIG_HELD)) holdNode(n, h);
    // Another hold has the slot: the two entangle (D-33).
    // (Not a record's key set: each key is its own slot, D-33.)
    else if (!keySet(n)) merge(txOf(n), h);
  } else if (own) {
    // Its hold commits this pass.
    if (landing) return;
  } else {
    if (!err && !failed.has(n) && !had && isSame(n, n._value, v)) return;
    // Display work: what it shows is the screen's, and its hold has no pass of
    // it; its landing re-derives it (D-9).
    if ((saw as number) & 256) staleReader(c, h);
    // Computed against values its hold does not commit, or with children its
    // hold's pass has not made: what it is without the guess is not known (S-57).
    // (A pass of its hold's own is that answer — but not for the children it
    // shows: with the lane's in their place, its hold makes its own again.)
    else if (
      (had && !parked) ||
      ((saw as number) & 3 &&
        !((saw as number) & 16) &&
        !(n._config & CONFIG_HELD_OWN && (n._pendingValue !== NOT_PENDING || n._x!._inFlight)))
    )
      owe(c, h);
    // A derivation its hold has no value for keeps what it showed as what the
    // hold commits: an answered request outright (no second request, F-9);
    // anything else until its hold re-derives it (F-2).
    else if (!(n._config & CONFIG_HELD) || n._pendingValue === NOT_PENDING) {
      n._config & CONFIG_HELD || holdNode(n, h);
      // With no answer yet it reverts to having none.
      if (!(c._statusFlags & STATUS_UNINITIALIZED)) {
        reverts.set(n, (n._pendingValue = n._value));
        // A signal a pass wrote is written again by that pass's node, which its hold re-derives.
        if ((n as any)._fn) {
          keep(n);
          (saw as number) & 20 || owe(c, h);
        }
      }
    }
  }
  n._config |= CONFIG_AHEAD;
  shown.set(n, h);
  // A value shown ahead: a reader whose lane waits shows it now (F-6).
  for (let s = n._subs, o; s !== null; s = s._nextSub)
    (o = laneOf(s._sub)) && stuck.has(o) && (enqueueSub(s._sub), schedule());
  // An error its lane pass threw is what the screen has of it until its hold commits (F-12).
  if (err) (failed.add(n), errs.set(n, v));
  else (failed.delete(n), (n._value = v));
}

let known = 0;
GlobalQueue._show = (el, value, saw, kids) => {
  const h = laneOf(el),
    own = owning;
  saw = (saw as number) | known;
  // (Its frame's pass, if the lane took it, is owed again should the lane not show this one.)
  // (Reading nothing a hold has, it is its frame's latest pass: no stale read is left, A15.)
  if (taken.delete(el))
    laneOf(el, 1)
      ? lent.add(el)
      : ((el._flags &= ~REACTIVE_FRAME_READ), (el._config &= ~CONFIG_FOLLOWS), trimStaleDeps(el));
  // A node that is an error in its hold's world is left as it shows. A pass
  // that read what its hold does not commit is not the hold's (F-11).
  if (!h || (el._statusFlags & STATUS_ERROR && !failed.has(el)) || (own && (saw as number) & ~64)) {
    // A request of a pass that is not kept is nobody's to wait on.
    if (isThenable(value)) value.then(undefined, () => {});
    return dropKids(kids);
  }
  // A derivation that read two holds' guesses the screen does not show yet,
  // one of which cannot show yet (its hold waits on a flight), shows with
  // both: the two holds entangle. A guess already shown is the screen's
  // value and ties nothing; nor does an effect (the grouping of bindings
  // never ties holds, #3407).
  if (!(el as any)._type)
    for (let d = el._deps, o, u: Transaction | undefined; d !== null; d = d._nextDep)
      if (!(d._dep._config & CONFIG_AHEAD) && (o = holdOf(d._dep)))
        u ? o !== u && (blocked(o) || blocked(u)) && merge(o, u) : (u = o);
  // It read another frame's values before they show: the two show together (S-57).
  if (!loose.delete(el) && (saw as number) & 1 && frame && frame !== h) tied.set(frame, h);
  unask(el);
  if ((saw as number) & 8 && !(value instanceof StatusError)) value = new StatusError(el, value);
  if (isThenable(value)) {
    // The lane's own request (F-6): the lane shows when it has answered. A
    // request of a pass that is its hold's too is one the hold waits on (F-2).
    const a: [PromiseLike<unknown>, Transaction, unknown, any, any] = [value, h, own, kids, el];
    asks.set(el, a);
    wake(el);
    // (A request of its hold's own pass is the hold's: to that hold's passes the
    // node waits on it, as on a request of its own, F-2.)
    if (own && !(el as any)._type)
      (holdNode(el, h), notifyStatus(el as Computed<any>, STATUS_PENDING, new NotReadyError(el)));
    const done = (v?: unknown, ok?: unknown) => {
      if (asks.get(el) !== a) return;
      asks.delete(el);
      if (own && !(el as any)._type && el._statusFlags & STATUS_PENDING)
        (clearStatus(el as Computed<any>), settlePendingSource(el as Computed<any>));
      // A new reader that waited on this request waits on nothing now: its
      // hold's landing re-derives it (D-9).
      else
        for (let s = el._subs, r: any; s; s = s._nextSub)
          if ((r = s._sub)._x?._transaction && lags.get(txOf(r))?.[0] === value)
            r._statusFlags &= ~STATUS_PENDING;
      wake(el);
      const live = liveTx(h);
      // A failed request leaves the lane as it was.
      if (!ok || !live) dropKids(kids);
      else {
        // The answer is the hold's work too.
        if (a[2]) joinFuture(live);
        cover(el, v, live, 0, (saw as number) | 4, kids, a[2]);
      }
      schedule();
    };
    value.then(
      v => done(v, 1),
      () => done()
    );
  } else {
    // The engine's guess in this lane, or landing with it, stays its slot's value:
    // a lane pass of it does not take its place before its hold lands (F-11).
    // (A user's guess meets the truth the lane derives: D-34.)
    const g = companions.has(el) && covers.get(el),
      o = g && g[2] ? liveTx(g[1]) : null;
    if (o && (o === h || lags.get(o) === h) && !((saw as number) & 8))
      return (dropKids(kids), true);
    cover(el, value, h, 0, saw, kids, own);
  }
  return true;
};

// A lane's reader dirtied in its own hold's flush, every guess it reads
// confirmed, runs once for both (F-11). Dirtied by another frame's write it is
// not that frame's work: it runs over the screen with that frame's values (S-57).
/** Readers the seam runs over the screen as display work, with their hold. */
const displays = new Map<Computed<any>, Transaction>();
/** A node with a request out or an error showing: not display work. */
const busy = (n: any): unknown =>
  n._x?._inFlight || n._x?._shownError || n._statusFlags & (STATUS_PENDING | STATUS_ERROR);
/** A hold of a `latest()` a node `t` reads reads; `sync`: of a sync read
 * whose hold is blocked (an async pass that reads ahead asks its own question, F-6). */
const readsLatest = (t: any, sync?: unknown): any => {
  for (let d = t._deps, n: any; d; d = d._nextDep)
    if (!sync || !busy((n = d._dep)))
      for (let e = d._dep._deps, h; e; e = e._nextDep)
        if (companions.has(e._dep as any) && (h = holdOf(e._dep)) && (!sync || blocked(h)))
          return h;
};
/** A sync reader of a pass that read `latest()` is that pass's display work
 * in its hold's own flush (11-26): its hold has no pass of it. */
const displayOf = (el: Computed<any>): any =>
  !(el as any)._type && !companions.has(el) && !busy(el) && readsLatest(el, 1);

/** `el`'s hold staging is void; with `deep`, so are its held readers' in that
 * hold, derived from it: the hold re-derives them (D-9). */
function unstage(el: any, h: Transaction, deep?: unknown): void {
  const t = liveTx(txOf(el));
  el._pendingValue = NOT_PENDING;
  el._config &= ~CONFIG_HELD;
  el._x!._transaction = null;
  if (deep)
    for (let s = el._subs, r: any; s; s = s._nextSub)
      (r = s._sub)._fn &&
        !r._type &&
        !r._fam &&
        r._config & CONFIG_HELD &&
        r._pendingValue !== NOT_PENDING &&
        liveTx(txOf(r)) === t &&
        (unstage(r, h, 1), owe(r, h));
}
/** A pass of `el` read a written guess, or a value a lane shows. */
export const readsWritten = (el: any): unknown => {
  for (let d = el._deps, n: any; d; d = d._nextDep)
    if (
      (guessed.has((n = d._dep)) || n._config & CONFIG_AHEAD) &&
      !pendings.has(n) &&
      !companions.has(n)
    )
      return 1;
};
GlobalQueue._lane = el => {
  let h = laneOf(el),
    disp = displayOf(el);
  // (In its hold's own flush.)
  if (disp && flushTransaction && liveTx(flushTransaction) === disp) displays.set(el, (h = disp));
  else disp = null;
  // (A store's derive the lane cannot run stays its frame's: see the queue.)
  if (
    !h ||
    ((el as any)._fam && (parked.has(el) || el._x?._inFlight || el._statusFlags & STATUS_PENDING))
  )
    return false;
  // A derivation with no answer yet is not taken from its frame's pass: read
  // before that pass, it would have neither a value nor a wait (S-56).
  const type = (el as any)._type;
  // Its hold has a pass of its own for it — an answer or a request, not a
  // wait it only inherited: the frames overlap (D-33).
  // (A request is one still out: a landed flight stays `_inFlight` until the next pass.)
  const pass =
    el._config & CONFIG_HELD_OWN &&
    (type ||
      el._pendingValue !== NOT_PENDING ||
      (el._x!._inFlight && el._statusFlags & STATUS_PENDING));
  const b = born.get(el),
    // Created by a pass that was the lane's alone: its hold has no such node.
    lanes = b && liveTx(b[0]) === h && !b[1];
  if (flushTransaction && liveTx(flushTransaction) === h) {
    if (lanes || disp) queue.add(el);
    else {
      // (Nor one whose pass over the screen wrote signals: its hold's own pass writes them for the hold.)
      if (pass || wrote.has(el) || !(b ? confirmed(el, true) : confirmed(el))) return false;
      const c = covers.get(el),
        a = asks.get(el);
      // Its last pass was its frame's own, over stagings: the lane has no pass
      // of it to stand for its hold's (D-34).
      // A guess is not what its hold commits: the node's own pass is its truth (D-34).
      const e = laneErr(el);
      if (queue.delete(el) || (b && !a && !c)) {
        const q = globalQueue._queues;
        // What the pass mounts runs with the lane, not with the hold's stashed runs.
        globalQueue._queues = mounted;
        owning = true;
        const took = screenPass(el, h, true);
        owning = false;
        globalQueue._queues = q;
        // Not its hold's pass after all: the lane's own follows.
        if (!took) return (queue.add(el), false);
        // (The pass stood in for its frame's: owed again should the lane not show it.)
        lent.add(el);
      }
      // The lane's request is the hold's now: it waits on it (F-2).
      else if (a) a[2] = 1;
      // The error the lane's pass threw is what its hold's pass would throw (F-12, D-41).
      else if (e !== undefined) {
        if (!type) {
          el._config & CONFIG_HELD || holdNode(el, h);
          keep(el);
          settled(el);
          stageError(el, e);
        }
        c && (c[5] = 1);
      }
      // What the lane computed from these values is the hold's too.
      // (Its frame's pass is not run for it: owed again should the lane replace
      // that value and not show the new one.)
      else if (c) (type || stage(el, c[0], h), (c[5] = 1), lent.add(el));
      else if (type) {
      } else if (el._config & CONFIG_AHEAD) (stage(el, el._value, h), ownKids(el));
    }
  } else {
    // A lane that cannot show yet shows nothing of a write made beside it: the
    // write shows now, its reader over the screen, and the lane's value follows
    // (#3460) — a reader showing an earlier guess of that lane too (#4775).
    if (stuck.has(h) && !asks.has(el))
      return (structure(el) ? deferred.add(el) : (loose.add(el), queue.add(el)), false);
    if (pass && !(el._config & CONFIG_AHEAD && readsWritten(el))) return false;
    // Another frame changes what its hold would commit.
    if (el._config & CONFIG_HELD) unstage(el, h, pass);
    // An effect whose last pass was served what the screen shows has nothing new to show (D-8).
    else if (type && served(el)) {
      // (What the lane showed of it is not run yet: its run is the screen's now.)
      Object.is((el as any)._prevValue, el._value) || queueEffectRun(el);
      // (Its lane's landing re-derives it as before, D-9.)
      staleReader(el, h);
      deleteFromHeap(el, dirtyQueue);
      el._flags &= ~(REACTIVE_DIRTY | REACTIVE_CHECK);
      return true;
    }
    // What it is without the guess is not computed here: its hold asks (F-2).
    // (An effect re-derives at the landing by what it read.)
    // (A store's derive is owed without becoming a stale reader: layer44.)
    lanes || type || ((el as any)._fam ? owed.set(el, h) : owe(el, h));
    queue.add(el);
  }
  deleteFromHeap(el, dirtyQueue);
  el._flags &= ~(REACTIVE_DIRTY | REACTIVE_CHECK);
  queue.has(el) && taken.add(el);
  return true;
};

// The seam's phases (lane-hook.ts), by number.
const phases: ((t: any, s?: any) => unknown)[] = [
  ,
  ,
  show,
  waits,
  frameWake,
  // (5: `t`'s lane has it in the error its pass threw, shown or about to be.)
  erring,
  // (6: `t` is a pass whose reads of its own hold are all shown guesses.)
  shownOnly,
  // (7: `t`'s held pass outside its hold's flush stages what it committed:
  // no proposal, D-8.)
  t =>
    t._pendingValue === t._value &&
    txOf(t) !== flushTransaction &&
    !(t._statusFlags & STATUS_UNINITIALIZED || t._config & CONFIG_HELD_FRAME),
  readsLatest,
  // (9: what `t`'s lane shows ahead has no request of that lane still out.)
  t => !asking(holdOf(t)!),
  // (10: an effect `t` another hold than its source `s`'s has: a binding
  // ties no holds, #3407.)
  (t, s) => t._type && s._config & CONFIG_HELD && txOf(t) !== txOf(s),
  // (11: `t` is a `refresh()` re-ask beneath its guess, F-9, #5344.)
  t => t._config & CONFIG_AHEAD && t._flags & REACTIVE_REASK
] as any;
installAheadHook((phase, t, s) => (phase! > 1 ? phases[phase!](t, s) : seam(phase)));
/** A pending derive waits on a flight its lane shows nothing over (#5117). */
const waitsBeside = (el: Computed<any>): unknown =>
  el._statusFlags & STATUS_PENDING &&
  ![...(el._x?._pendingSources ?? [])].every(s => s._config & (CONFIG_COVERED | CONFIG_AHEAD));
/** Every value `el`'s last pass read over the screen is what the screen
 * shows now: a re-run would compute what it showed (D-8, D-9). */
function served(el: Computed<any>): boolean {
  for (let d = el._deps, c, n; d !== null; d = d._nextDep)
    if (d._gen === el._depGen) {
      n = d._dep;
      if (
        d._seenGen !== el._depGen ||
        !isSame(
          n,
          d._seen,
          (c = covers.get(n))
            ? c[0]
            : n._pendingValue !== NOT_PENDING && (!(n._config & CONFIG_HELD) || !liveTx(txOf(n)))
              ? n._pendingValue
              : n._value
        )
      )
        return false;
    }
  return true;
}
/** Companions whose guess ended at this seam. */
const ended = new Set<Computed<any>>();
/** Nodes whose first request a hold asked again over its truth. */
const asked = new WeakSet<Node>();
/** `el` read a guess written in hold `t`. */
const readsGuess = (el: any, t: Transaction): unknown => {
  for (let d = el._deps; d; d = d._nextDep)
    if (guessed.has(d._dep) && !companions.has(d._dep) && holdOf(d._dep) === t) return 1;
};
/** Before a seam: a store re-bases its lists' guesses over what landed. */
function seam(early?: number): void {
  // What a hold showed ahead ends with it: a pass of this flush reads what it committed (F-11).
  for (const [n, h] of shown)
    (liveTx(h) && n._config & CONFIG_AHEAD && !((n as any)._flags & REACTIVE_DISPOSED)) ||
      (shown.delete(n),
      companions.has(n as any) && ended.add(n as any),
      guessed.delete(n),
      under.delete(n),
      failed.delete(n),
      leftHook && leftHook(n),
      (n._config &= ~CONFIG_AHEAD),
      // Nothing was ever produced: the guess leaves no value behind.
      (n as Computed<any>)._statusFlags & STATUS_UNINITIALIZED && (n._value = undefined));
  frame = flushTransaction && liveTx(flushTransaction);
  for (const [c, n] of companions) guessCompanion(c, n);
  ended.clear();
  for (const [p, n] of pendings) guessPending(p, n, 1);
  // Placed before its hold's passes, so they find a confirmed guess (F-11).
  // (Only an app that writes guesses carries it: optimisticWrite installs it.)
  places && places();
  if (early) return;
  // A hold nothing else keeps open waits on no first request asked over its
  // own guess: that request asks again over the truth (D-34).
  for (const t of transactions)
    if (!t._open)
      for (const n of t._nodes)
        (n as Computed<any>)._statusFlags & STATUS_UNINITIALIZED &&
          (n as Computed<any>)._x?._inFlight &&
          !asked.has(n) &&
          readsGuess(n, t) &&
          (asked.add(n), askFirst(n as Computed<any>, t));
  for (let i = 0; i < 2; i++) globalQueue._queues[i].push(...mounted[i].splice(0));
  // A different truth beneath a guess that has not shown: the guess is void (D-34).
  // (Not a truth of the guess's own batch: the guess was written over it, the newer intent.)
  for (const [n, c] of covers)
    if (
      c[2] &&
      !fresh.has(n) &&
      !(n._config & CONFIG_AHEAD) &&
      n._pendingValue !== NOT_PENDING &&
      (Array.isArray(c[2]) ? c[2][0] !== n._pendingValue : !isSame(n, n._pendingValue, c[0]))
    ) {
      covers.delete(n);
      guessed.delete(n);
      n._config &= ~CONFIG_COVERED;
      for (let s = n._subs; s !== null; s = s._nextSub) follow(s._sub);
    }
  // With no frame by the seam to be optimistic over, the write never happened (D-33).
  written.clear();
  fresh.clear();
  for (const el of deferred) {
    const h = laneOf(el);
    if (!h || el._flags & REACTIVE_DISPOSED) deferred.delete(el);
    else if (!asking(h)) (deferred.delete(el), queue.add(el));
  }
  ran.clear();
  for (const c of followers.splice(0)) {
    ran.add(c);
    // A pass of its hold's ran.
    c._config & CONFIG_KEPT && (c._config ^= CONFIG_HELD);
    owed.delete(c);
    if (!confirmed(c)) {
      // The lane has its value of it, and only a guess sets it apart from its hold's: no second pass (F-9).
      // Nor a pass that reads ahead, served now what its pass over the screen
      // was: the question it would ask is the one it asked (F-9).
      if (
        (c as any)._type ||
        !(
          (c._config & (CONFIG_AHEAD | CONFIG_COVERED) && confirmed(c, false, 1)) ||
          ((c._config & (CONFIG_AHEAD | CONFIG_COVERED) || asks.has(c)) &&
            // (An error its lane pass threw is re-judged by a pass, F-12; a slot
            // that carries a guess is settled by its own rules.)
            laneErr(c) === undefined &&
            // (Only where the pass asks: a store's rows change beneath their readers.)
            c._x &&
            c._x._inFlight)
        )
      )
        queue.add(c);
    }
    // It computed what the lane already ran it with: it owes no run (D-8, F-11).
    else if ((c as any)._type && Object.is((c as any)._prevValue, c._value))
      (c as any)._modified = false;
  }
  // Sources before their readers. A derivation nothing reads asks nothing.
  while (queue.size) {
    let el!: Computed<any>;
    for (const c of queue) if (!el || c._height < el._height) el = c;
    queue.delete(el);
    parks && parks(el);
    if (
      el._flags & REACTIVE_DISPOSED ||
      // A boundary's `on` (nothing reads it; its pass arms the boundary) and a derived store's
      // derive (its pass writes the store) are not the lane's to run.
      (el._subs === null &&
        ((el._config & CONFIG_REDERIVE && !laneOf(el)) ||
          // (A store's derive under a guess of its own store waits: `parked`. One still asking, or waiting, is its frame's.)
          ((el as any)._fam && (parked.has(el) || el._x?._inFlight || waitsBeside(el))))) ||
      replaced(el)
    )
      continue;
    const d = displays.get(el),
      h = laneOf(el) || (d && liveTx(d));
    displays.delete(el);
    // A reader a held pass made is not on the screen (D-1): not the lane's to
    // pass ahead of the hold that made it, nor of any other, and the pass its frame owes
    // it is that frame's again. (What a pass over the screen made is the
    // lane's content.)
    if (
      h &&
      !born.has(el) &&
      !covers.has(el) &&
      !(el._config & CONFIG_AHEAD) &&
      (maker(el) ||
        (el._statusFlags & STATUS_UNINITIALIZED &&
          el._config & CONFIG_HELD &&
          liveTx(txOf(el)) === h))
    ) {
      el._config &= ~CONFIG_FOLLOWS;
      if (+owed.delete(el) | +taken.delete(el)) enqueueSub(el);
      continue;
    }
    if (h && structure(el) && asking(h)) {
      deferred.add(el);
      continue;
    }
    // A guess over another hold's guess is its slot's value until both settle:
    // the lane has no pass of it to show instead (D-33).
    if (h && under.has(el) && covers.has(el) && covers.get(el)![2]) continue;
    // A lane never sees its own hold's stagings (F-11); it sees another frame's (S-57).
    if (h) {
      parks && parks(el, h);
      // Its hold's pass ran in this flush: what its hold commits is known, and
      // the landing has nothing to re-derive (F-9).
      // (In a lane no guess was written in: a guess's readers settle by its own rules.)
      const r =
          frame === h &&
          !(el as any)._type &&
          (ran.has(el) ||
            (el._time === clock &&
              (el._pendingValue !== NOT_PENDING || (el._x && el._x._inFlight)))),
        k = r && !guessing(h);
      // Run over what the lane shows, that pass is the lane's too: it runs once,
      // whichever hold of this flush ran it (F-11, F-9: no second request).
      // (Not a pass that made children: what they read is each world's own. A
      // guess beside it changes no value it reads: each read is confirmed. Not
      // a store's derive: its pass writes its own world's keys.)
      // (Its hold's pass this flush, equal to what it shows, staged nothing: it ran all the same.)
      if (
        (r ||
          ran.has(el) ||
          (frame === h &&
            el._time === clock &&
            !taken.has(el) &&
            !(el._config & CONFIG_REDERIVE) &&
            !(el._statusFlags & (STATUS_PENDING | STATUS_ERROR | STATUS_UNINITIALIZED)))) &&
        !(el as any)._type &&
        !(el as any)._fam &&
        // (A staged error is an answer the lane shows by its own pass: F-12.)
        !(el._config & CONFIG_STAGED_ERROR) &&
        el._firstChild === null &&
        confirmed(el)
      ) {
        const f = el._x && el._x._inFlight,
          a: [PromiseLike<unknown>, Transaction, unknown, any, any] = [f as any, h, 1, null, el],
          done = () => {
            if (asks.get(el) !== a) return;
            asks.delete(el);
            const live = liveTx(h);
            if (live && el._pendingValue !== NOT_PENDING && !(el._config & CONFIG_STAGED_ERROR))
              cover(el, el._pendingValue, live, 0, 4, null, 1);
            schedule();
          };
        unask(el);
        if (isThenable(f)) (asks.set(el, a), f.then(done, done));
        else if (el._pendingValue !== NOT_PENDING && !(el._config & CONFIG_STAGED_ERROR))
          cover(el, el._pendingValue, h, 0, 0, null, 1);
        continue;
      }
      // Its hold's pass ran and the hold lands this flush: a lane pass of it is never
      // shown when every reader stopped reading it (G2, #3494), or when a guess of the
      // lane hands over in that commit (G). (Not a verdict reader's under a guess: what
      // it answers the screen still shows.)
      if (
        (k
          ? el._subs && !read(el)
          : frame === h && ran.has(el) && guessing(h) && !(el as any)._type) &&
        !blocked(h)
      )
        continue;
      if (k) known = 16;
      // (Display work: its hold has no pass of it.)
      if (d) known |= 256;
      // A store's derive run by the lane writes lane values: what the store is
      // without them is its hold's to ask before it lands (F-2).
      // (Not as a stale reader: served the committed answer of a request still
      // out, its pass would settle what its readers wait on, F-4.)
      if ((el as any)._fam) owed.set(el, h);
      screenPass(el, frame === h ? undefined : frame);
      // An effect whose commit computed what the lane already ran it with owes no run (D-8, F-11).
      (el as any)._type &&
        Object.is((el as any)._prevValue, el._value) &&
        ((el as any)._modified = false);
      known = 0;
      if (k) settled(el);
    }
    // Nothing it reads is shown ahead: it leaves the lane, and its links are its other pass's again.
    else {
      const c = covers.get(el);
      el._config &= ~(CONFIG_FOLLOWS | CONFIG_COVERED);
      if (c) (covers.delete(el), dropKids(c[4]));
      unask(el);
      // The pass a frame owed it while it was the lane's is that frame's again.
      if (+owed.delete(el) | +taken.delete(el)) enqueueSub(el);
    }
  }
  // A flush whose stagings a waiting lane read waits with it, as a frame.
  // An effect a pass over the screen mounted waits as its lane's, not as the
  // frame's: it is not parked with the hold (F-6).
  // A hold about to land first asks what its lane's nodes are without the guess (F-2).
  if (owed.size) {
    const k = followers.length;
    for (const [n, hold] of owed) {
      const h = liveTx(hold);
      (h && (h !== frame || blocked(h))) || askFirst(n, h);
    }
    followers.length = k;
  }
}
function show(): void {
  // A lane waits for its own requests (F-6) and for the frames it read (S-57).
  const wait = new Set<Transaction>();
  stuck.clear();
  for (const [x, hold] of tied) {
    const lx = liveTx(x),
      h = liveTx(hold);
    if (!lx || !h) tied.delete(x);
    // (Merged since, only what the lane itself covered still waits: the frame's own guesses show.)
    else if (!asking(h) && blocked(lx)) wait.add(lx === h ? hold : h);
  }
  // Another hold's lane asked a new question under a shown guess: its answer
  // waits for the guess's hold (D-34). (The guess's own hold re-asking replaces it: S-55.)
  for (const [d, x] of parked) {
    const h = liveTx(x);
    if (!h || d._flags & REACTIVE_DISPOSED) parked.delete(d);
    else wait.add(h);
  }
  for (const [n, c] of covers)
    if (!c[2] && n._config & CONFIG_AHEAD && under.has(n as any)) {
      const h = liveTx(c[1]);
      h && wait.add(h);
    }
  for (const [n, c] of covers) {
    const h = liveTx(c[1]);
    // A hold that lands at this seam leaves nothing to show ahead of (D-33):
    // only the passes that are its own land with it.
    const held = h && blocked(h),
      a = held && asking(h);
    if (held && (a || wait.has(h) || wait.has(c[1]))) {
      stuck.set(h, a);
      continue;
    }
    covers.delete(n);
    if (h && (held || c[5]) && !((n as any)._flags & REACTIVE_DISPOSED)) reveal(n, c, h, !held);
    else {
      (guessed.delete(n), (n._config &= ~CONFIG_COVERED), dropKids(c[4]));
      // Never shown: the pass the lane took from its frame is that frame's again (F-11).
      if (lent.delete(n as Computed<any>) && !((n as any)._flags & REACTIVE_DISPOSED))
        (enqueueSub(n as Computed<any>), schedule());
    }
  }
  for (const [n, h] of shown) {
    const l = liveTx(h);
    // A guess its landing hold reverts changes the screen: a reader another
    // lane still shows runs again in that lane (F-11, D-33).
    if (
      l &&
      !blocked(l) &&
      guessed.has(n) &&
      n._pendingValue !== NOT_PENDING &&
      !isSame(n, n._value, n._pendingValue)
    )
      for (let s = n._subs; s !== null; s = s._nextSub) {
        const o = laneOf(s._sub);
        // (Not a store's derive: a lane's pass of it writes over what its hold committed.
        // Nor a reader a hold made that the screen has not shown: that hold re-derives it.)
        o && o !== l && (enqueueSub(s._sub), schedule());
      }
  }
  // A hold about to land re-derives its stale readers on the landed world
  // (D-9). Not one another hold made that the screen has not shown: that hold
  // re-derives it — run in this landing's round its pass would join that hold
  // and park the landing's other readers with it (D-33). One that hold lists
  // only for a wait that is over, with nothing staged, leaves it: it
  // re-derives now, and a pass that reads that hold's values joins it again (D-1).
  for (const u of transactions)
    if (!blocked(u))
      for (let i = u._reruns.length; i--; ) {
        const r = u._reruns[i],
          o = r._config & CONFIG_HELD && liveTx(txOf(r));
        if (o && o !== u)
          r._statusFlags & STATUS_UNINITIALIZED
            ? (u._reruns.splice(i, 1), staleReader(r, o))
            : (r as any)._type ||
              r._statusFlags & STATUS_PENDING ||
              r._pendingValue !== NOT_PENDING ||
              ((r._config &= ~CONFIG_HELD), (r._x!._transaction = null));
      }
}
// A frame a lane read waits for that lane's requests: they show together (S-57).
// A hold waits for the lane requests that are its own (F-2, F-11).
function waits(t: Transaction): unknown {
  // A companion's hold lands with the lane whose answer it shows.
  const s = lags.get(t);
  if (s) {
    if (
      "_nodes" in s
        ? // (A lane merged into it is its own work: it waits on nothing more.)
          t !== liveTx(s) && liveTx(s)
        : s[4]
          ? // (A new reader waits on that request alone, F-6.)
            asks.get(s[4])?.[0] === s[0]
          : (s as Computed<any>)._statusFlags & STATUS_PENDING || asks.has(s as Computed<any>)
    )
      return true;
    lags.delete(t);
  }
  // (The hold's own pass asks: it waits as for any held flight, on a reader on screen, D-9.)
  // (Its readers all removals the hold stages: it lands without it, and its
  // landing re-derives it, D-9.)
  for (const [e, a] of asks)
    if (a[2] && liveTx(a[1]) === t) {
      if (!e._subs || shows(e, t)) return true;
      (unask(e), staleReader(e, t));
    }
  // A guess reverts when its hold lands, so the landing shows: the hold waits
  // for the request beneath the guess (D-7). (A store key's is its derive's.)
  for (const n of guessed) {
    const s = ((n as any)._host?._fam?.node || n) as Computed<any>;
    if (
      holdOf(n) === t &&
      // (A store's request still out, whoever asked: the family's flight has
      // not landed, nor failed.)
      (((n as any)._host?._fam?._woke && s._statusFlags & STATUS_PENDING) ||
        (s._statusFlags & STATUS_PENDING && s._config & CONFIG_HELD && txOf(s) === t))
    )
      return true;
  }
  // A pending companion's guess is over its node's question: the hold waits for it (D-23).
  for (const [p, n] of pendings)
    // (One no reader reads holds nothing: a probe is no observer.)
    if (
      p._subs &&
      holdOf(p) === t &&
      ((n as Computed<any>)._statusFlags & STATUS_PENDING || waiting(n))
    )
      return true;
}
/** A reader on screen reads `e` for `t`: not a zombie `t` removes, nor under a
 * boundary the hold re-armed (it answers for its subtree, B3, F-4); a memo
 * through its own readers. */
function shows(e: Computed<any>, t: Transaction): unknown {
  for (let s = e._subs, r; s !== null; s = s._nextSub)
    if (
      !((r = s._sub)._flags & REACTIVE_ZOMBIE && removalStagedBy(r, t)) &&
      !(!(r._statusFlags & STATUS_UNINITIALIZED) && freshHook?.(r)) &&
      ((r as any)._type || r._config & CONFIG_REDERIVE || shows(r, t))
    )
      return true;
}

if (__OBSERVE__) {
  // (A companion's guess is the engine's: no one wrote it.)
  GlobalQueue._guess = n => guessed.has(n) && !companions.has(n as any) && !pendings.has(n as any);
  GlobalQueue._laneGuesses = t => {
    const out: Node[] = [];
    for (const n of guessed) {
      // (A companion's guess is the engine's, read as `latest`/`isPending`.)
      if (companions.has(n as any) || pendings.has(n as any)) continue;
      const h = holdOf(n);
      if (h && liveTx(h) === liveTx(t)) out.push(n);
    }
    return out;
  };
}
