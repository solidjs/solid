// Written guesses (createOptimistic, the optimistic store). The lane engine
// in guesses.ts covers, shows and reverts them; this module only places what
// was written at the seam and judges it. A page that only reads ahead
// (latest, isPending) never imports it.
import {
  CONFIG_AHEAD,
  CONFIG_COVERED,
  CONFIG_HELD,
  NOT_PENDING,
  REACTIVE_DISPOSED,
  REACTIVE_IN_HEAP,
  STATUS_PENDING,
  STATUS_UNINITIALIZED
} from "./constants.js";
import { attrHooks } from "./attribution-hooks.js";
import { context, isSame } from "./core.js";
import { setProbe } from "./lane-hook.js";
import { cover, covers, follow, guessed, holdOf, installGuesses, keySet, under } from "./guesses.js";
import {
  actionDepth,
  flushTransaction,
  GlobalQueue,
  holdNode,
  joinFuture,
  liveTx,
  merge,
  question,
  schedule,
  txOf,
  type Transaction
} from "./scheduler.js";
import type { Computed, Signal } from "./types.js";

type Node = Signal<any> | Computed<any>;

/** Guesses written since the last flush: nothing shows them before it (F-10). */
const written = new Map<Signal<any>, unknown>();
/** Holds opened by a guess made before its node's first answer, with that node (S-56). */
const firsts = new Map<Transaction, Computed<any>>();
/** Guesses written after a flush's seam, with the frame they were written in. */
const late = new Map<Node, Transaction | null>();
/** `n` as its newest guess has it: what a guess written now composes on. */
export const standing = (n: Signal<any>): unknown =>
  written.has(n) ? written.get(n) : covers.has(n) ? covers.get(n)![0] : n._value;
export function optimisticWrite<T>(n: Signal<T>, v: T | ((prev: T) => T)): T {
  // (Every guess comes through here: the engine learns of written guesses with the first.)
  GlobalQueue._entangle ||
    (installGuesses(placed, voided, held, noteGuess, revealed, corrected, over),
    (GlobalQueue._late = () => {
      for (const n of written.keys()) late.has(n) || late.set(n, flushTransaction);
      return written.size;
    }),
    (GlobalQueue._base = n => over.has(n) && over.get(n) === n._pendingValue),
      (GlobalQueue._entangle = entangle));
  if (typeof v === "function") v = (v as (prev: T) => T)(standing(n) as T);
  written.set(n, v);
  entangle();
  // Observe tier: the guess carries the origin it was written under.
  if (__OBSERVE__ && attrHooks !== null) attrHooks.staged(n);
  schedule();
  return v as T;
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

/** The truth a shown guess was written over (D-23: a different one waiting beneath it is an answer not shown). */
const over = new WeakMap<Node, unknown>();
/** A truth other than the one its guess was written over waits beneath the guess `n` shows. */
function corrected(n: Node): Transaction | null | undefined | false {
  // (A re-ask's answer is quiet: the same question, answered again, F-9.)
  if (!over.has(n) || !guessed.has(n) || ((n as any)._host?._fam?.node || n)._x?._reask) return false;
  // (A chained store's comparator reads through its chain: not as the probe.)
  const p = setProbe(0),
    r =
      !isSame(n, over.get(n), n._pendingValue) &&
      // (The guess itself, confirmed: what shows is what its hold commits.)
      !isSame(n, n._value, n._pendingValue);
  setProbe(p);
  return r && holdOf(n);
}
/** A guess shows: what its hold commits is the value it reverts to, until a
 * truth is staged. A node with no answer yet reverts to having none (S-56). */
function revealed(n: Node, h: Transaction): void {
  if (n._pendingValue === NOT_PENDING && !((n as Computed<any>)._statusFlags & STATUS_UNINITIALIZED))
    n._pendingValue = n._value;
  over.has(n) || n._pendingValue === NOT_PENDING || over.set(n, n._pendingValue);
  // (Held for what its hold commits beneath the guess, not as that hold's
  // question: a refresh of it re-asks the same one, F-9.)
  if (!(n._config & CONFIG_HELD)) holdNode(n, h);
  // Another hold has the slot: the two entangle (D-33).
  // (Not a record's key set: each key is its own slot, D-33.)
  else if (!keySet(n)) merge(txOf(n), h);
}
/** Placed before its hold's passes, so they find a confirmed guess (F-11). */
function placed(frame: Transaction | null, early?: number): Transaction | null {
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
      (n as any)._statusFlags & STATUS_UNINITIALIZED && firsts.set(h, n as any);
    }
    if (h) {
      if (o && o !== h && !keySet(n)) (merge(o, h), guessed.has(n) && under.add(n));
      // (Over a truth already staged: that truth is its base, not a later one, D-34, X7.
      // One this flush is about to re-derive: the base is what that pass stages.)
      cover(
        n,
        v,
        h,
        (n as any)._fn && (n as Computed<any>)._flags & REACTIVE_IN_HEAP
          ? []
          : n._pendingValue !== NOT_PENDING
            ? [n._pendingValue]
            : 1
      );
      written.delete(n);
    }
  }
  // With no frame by the seam to be optimistic over, the write never happened (D-33).
  early || written.clear();
  return frame;
}
/** A different truth beneath a guess that has not shown: the guess is void (D-34). */
function voided(): void {
  for (const [n, c] of covers) {
    // (A base this flush's pass was to stage is what it staged, if anything.)
    if (Array.isArray(c[2]) && !c[2].length)
      c[2] = n._pendingValue !== NOT_PENDING ? [n._pendingValue] : 1;
    if (
      c[2] &&
      !(n._config & CONFIG_AHEAD) &&
      n._pendingValue !== NOT_PENDING &&
      (Array.isArray(c[2]) ? c[2][0] !== n._pendingValue : !isSame(n, n._pendingValue, c[0]))
    ) {
      covers.delete(n);
      guessed.delete(n);
      n._config &= ~CONFIG_COVERED;
      for (let s = n._subs; s !== null; s = s._nextSub) follow(s._sub);
    }
  }
}
function held(t: Transaction): unknown {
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
  // A hold a guess opened over a first load ends with that load (S-56).
  for (const [x, n] of firsts)
    if (
      !liveTx(x) ||
      !(n._statusFlags & STATUS_PENDING) ||
      n._flags & REACTIVE_DISPOSED ||
      n._subs === null
    )
      firsts.delete(x);
    else if (liveTx(x) === t) return true;
}
