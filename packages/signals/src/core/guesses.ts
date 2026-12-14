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
  CONFIG_VERDICT,
  EFFECT_RENDER,
  NOT_PENDING,
  REACTIVE_CHECK,
  REACTIVE_MISSED_WAKE,
  REACTIVE_REASK,
  REACTIVE_DIRTY,
  REACTIVE_IN_HEAP,
  REACTIVE_DISPOSED,
  REACTIVE_FRAME_READ,
  REACTIVE_STAGED_READ,
  REACTIVE_ZOMBIE,
  STATUS_ERROR,
  STATUS_PENDING,
  STATUS_UNINITIALIZED
} from "./constants.js";
import { clearStatus, isThenable, notifyStatus, stageError } from "./async.js";
import { StatusError } from "./error.js";
import { attrHooks } from "./attribution-hooks.js";
import {
  context,
  creatorReads,
  displayPass,
  dropKids,
  followers,
  isSame,
  ownKids,
  recompute,
  frameWake,
  screenPass,
  showKids
} from "./core.js";
import { deleteFromHeap, enqueueSub } from "./heap.js";
import { trimStaleDeps, unlinkSubs } from "./graph.js";
import {
  installAheadHook,
  leftHook,
  probeHook,
  readsAhead,
  setProbe,
  stillHook
} from "./lane-hook.js";
import {
  actionDepth,
  blocked,
  clock,
  deferredZombies,
  dirtyQueue,
  flushTransaction,
  GlobalQueue,
  globalQueue,
  holdNode,
  insertSubs,
  isHidden,
  freshHook,
  joinFuture,
  joinPassTx,
  liveTx,
  merge,
  pendingNodes,
  question,
  schedule,
  staleReader,
  transactions,
  txOf,
  type Transaction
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
export const covers = new Map<Node, Cover>();
/** The hold each node showing a lane's value shows ahead of (CONFIG_AHEAD). */
const shown = new Map<Node, Transaction>();
/** Lane nodes whose value for their hold is not known: another frame changed
 * what they read. Their hold asks it before it lands (F-2). */
const owed = new Map<Computed<any>, Transaction>();
/** Requests made by passes over the screen, still out; `own`: the hold's too. */
const asks = new Map<
  Computed<any>,
  [flight: PromiseLike<unknown>, hold: Transaction, own: unknown, kids: any]
>();
/** Frames whose values a lane read before they reached the screen, with that lane's hold (S-57). */
const tied = new Map<Transaction, Transaction>();
/** Frames a lane read that do not wait for it. */
const free = new Set<Transaction>();
/** Lanes that read this flush's own stagings, when the flush has no frame yet. */
const sawFlush = new Set<Transaction>();
/** The readers to run over the screen at the next seam. */
const queue = new Set<Computed<any>>();
/** Lanes that could not show at the last seam: a request of theirs is out, or a frame they read is. */
const stuck = new Set<Transaction>();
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
/** Slots showing a guess that another hold's lane reached (D-33). */
export const under = new WeakSet<Node>();
/** Store derives a lane reached under a shown guess, with the lane's hold. */
const parked = new Map<Computed<any>, Transaction>();
/** The runs of what a lane pass made in the heap mounted: first in the round's effect phase. */
const mounted: [any[], any[]] = [[], []];
/** The nodes whose own pass ran in this flush, at its seam. */
const ran = new Set<Computed<any>>();
/** The frame this flush joined, at the seam. */
let frame: Transaction | null = null;
/** Written guesses (guess.ts), installed by createOptimistic and the optimistic
 * store: pages that only read ahead carry none of it. At the seam, `placed`
 * covers each written guess in its frame; `voided` drops a guess a different
 * truth landed beneath; `guessHeld` keeps a hold waiting on what is beneath its
 * guesses; `noted` records an action's read of a guess. */
let placed: ((f: Transaction | null, early?: number) => Transaction | null) | undefined,
  voided: (() => void) | undefined,
  guessHeld: ((t: Transaction) => unknown) | undefined,
  noted: ((n: Node) => void) | undefined,
  revealed: ((n: Node, h: Transaction) => void) | undefined,
  fixed: ((n: Node) => Transaction | null | undefined | false) | undefined,
  over: WeakMap<Node, unknown> | undefined;
export function installGuesses(
  p: typeof placed,
  v: typeof voided,
  h: typeof guessHeld,
  n: typeof noted,
  r: typeof revealed,
  f: typeof fixed,
  o: WeakMap<Node, unknown>
): void {
  ((placed = p),
    (voided = v),
    (guessHeld = h),
    (noted = n),
    (revealed = r),
    (fixed = f),
    (over = o));
}
/** The running pass over the screen is its hold's too. */
let owning: unknown;

function owe(n: Computed<any>, h: Transaction): void {
  owed.set(n, h);
  // Should the hold land without its pass, the landing re-derives it (D-9).
  staleReader(n, h);
}
/** A hold about to land first asks what `n` is without the guess (F-2). */
function askFirst(n: Computed<any>, h: Transaction | null): void {
  // An effect re-derives at the landing instead (D-9).
  if ((n as any)._type) return;
  owed.delete(n);
  // (A store's derive that reads a request still out is that request's
  // frame's to run: its truth is not in, and its readers keep waiting, F-4.)
  if (h && !(n._flags & REACTIVE_DISPOSED) && !((n as any)._fam && awaits(n))) recompute(n);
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
/** An effect the screen shows in the error its lane pass threw, with no lane
 * left to show its recovery, re-derives on the screen (F-12). */
const back = (el: Computed<any>): unknown =>
  (el as any)._type && failed.delete(el) && (clearStatus(el), enqueueSub(el), schedule());
/** The error the lane shows of `c` is `el`'s. */
export const erredOn = (c: Computed<any>, el: Node): unknown => {
  const e: any = laneErr(c);
  return e && e.source === el;
};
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
/** The last `confirmed` shared a write read only through `latest`: not its hold's wait. */
let shared: unknown;
function confirmed(el: Computed<any>, lax?: boolean, guesses?: unknown, own?: unknown): boolean {
  let any = !!lax;
  shared = 0;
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
      // (Read through its own derivation, it read it ahead: not its hold's wait, F-6.)
      if ((n as any).$of === el) shared = true;
    } else if (n._pendingValue !== NOT_PENDING) {
      // (`own`: in its frame's own flush, a write it read only through
      // `latest` is the lane's value too: one question, G2.)
      if (
        !own ||
        (n as Computed<any>)._fn ||
        n._config & CONFIG_HELD ||
        el._flags & REACTIVE_STAGED_READ ||
        el._config & CONFIG_VERDICT
      )
        return false;
      any = shared = true;
    }
  }
  return any;
}

/** `el` reads a derivation with a request out. */
function awaits(el: Computed<any>): unknown {
  for (let d = el._deps; d !== null; d = d._nextDep)
    if (
      ((d._dep as Computed<any>)._statusFlags & (STATUS_PENDING | STATUS_UNINITIALIZED)) ===
      STATUS_PENDING
    )
      return true;
}
/** A truth other than the one its guess was written over waits beneath the guess `n` shows. */
export const corrected = (n: Node): Transaction | null | undefined | false => !!fixed && fixed(n);
/** `n` shows, or is about to show, a written guess of a live hold. */
export const guessOn = (n: Node): unknown => guessed.has(n) && holdOf(n);
/** The hold `n` shows, or is about to show, ahead of. */
export const holdOf = (n: Node): Transaction | null | undefined =>
  n._config & CONFIG_COVERED
    ? liveTx(covers.get(n)![1])
    : n._config & CONFIG_AHEAD
      ? liveTx(shown.get(n)!)
      : null;
/** The lane `el` reads: that of a value it read, or the one it shows. */
function laneOf(el: Computed<any>): Transaction | null | undefined {
  let h;
  for (let d = el._deps; d !== null && !h; d = d._nextDep) h = holdOf(d._dep);
  // (A lane's request it asks about, by a pass that reads ahead: D-23.)
  if (!h && probeHook && readsAhead(el))
    for (let d = el._deps; d !== null && !h; d = d._nextDep) h = askOf(d._dep);
  return h || (el._config & CONFIG_AHEAD ? holdOf(el) : null) || bornIn(el) || ledIn(el);
}
/** `el` read a guess the screen shows, or is about to. */
function readsGuess(el: Computed<any>): unknown {
  for (let d = el._deps; d !== null; d = d._nextDep)
    if (guessed.has(d._dep as any)) return covers.get(d._dep) || d._dep._value;
}
/** The guess a boundary's `on` last armed on. */
const onSaw = new WeakMap<Computed<any>, unknown>();
/** Readers the seam runs over the screen as display work (seat). */
const displays = new Set<Computed<any>>();
/** A reader of a pass that reads ahead is that pass's display work (seat). */
function displayOf(el: Computed<any>): Transaction | null | undefined {
  let h;
  if (probeHook && !readsAhead(el))
    for (let d = el._deps; d !== null && !h; d = d._nextDep)
      // (A sync one: an async pass that reads ahead asks its own question, F-6.)
      if (
        readsAhead(d._dep as any) &&
        !(d._dep as any)._x?._inFlight &&
        !((d._dep as any)._statusFlags & (STATUS_PENDING | STATUS_ERROR))
      )
        h = ledIn(d._dep as any);
  return h;
}
/** The live lane asking for `n`, or for a request it derives from (D-23). */
function askOf(n: any): Transaction | null | undefined {
  const a = asks.get(n);
  let h = a && liveTx(a[1]);
  if (!h && n._fn && !(n._config & (CONFIG_COVERED | CONFIG_AHEAD)))
    for (let d = n._deps; d !== null && !h; d = d._nextDep) h = askOf(d._dep);
  return h;
}
const bornIn = (el: Computed<any>): Transaction | null | undefined => {
  const b = born.get(el);
  return b && liveTx(b[0]);
};
/** The hold `c` reads ahead of (`latest`, `isPending`), as recorded on the links
 * it read through (`_led` beside its pass's `_ahead` mark; the first hold a pass read ahead of; false:
 * a pass with no screen to show ahead on; null: this flush's frame, if it gets
 * one), or as a boundary leads its output (`_lead` on the node, B2). */
function ledIn(c: Computed<any>): Transaction | null | undefined {
  let t: Transaction | null | false | undefined,
    nul = 0;
  for (let d: any = c._deps; d !== null; d = d._nextDep)
    if (d._led !== undefined && d._ahead === c._depGen) {
      if (d._led === false) return null;
      if (d._led === null) nul = 1;
      else t ||= d._led;
    }
  if (t) return liveTx(t);
  if (nul) return frame;
  // (Through a derivation its own pass made and read: lane-hook `readsAhead`.)
  for (let d: any = c._deps, h; d !== null; d = d._nextDep)
    if ((d._dep._parent === c || d._dep.$of === c) && d._dep._fn && (h = ledIn(d._dep))) return h;
  const q = (c as any)._lead;
  return q ? liveTx(q) : q === null ? frame : null;
}
GlobalQueue._lead = el => {
  (el as any)._lead = flushTransaction;
  el._config |= CONFIG_FOLLOWS;
  // (Listed with the passes of this flush: the seam names its frame and queues it.)
  followers.push(el);
};
/** `c` read `el`'s newest value, not the screen's: it follows the hold that has it (F-6, D-25). */
/** `c` was made by a pass its hold has not shown yet: it is not on the screen (D-1). */
function unshown(c: Computed<any>): unknown {
  for (let k: any = c, p: any = c._parent; p; k = p, p = p._parent)
    if (
      !(k._flags & REACTIVE_ZOMBIE) &&
      (p._config & CONFIG_STAGED ||
        (p._x && (p._x._pendingFirstChild !== null || p._x._pendingDisposal !== null)))
    )
      return true;
}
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
export const waiting = (el: Node, seen?: Set<Node>): unknown => {
  const a = asks.get(el as Computed<any>);
  // (A request whose lane has ended is nobody's.)
  if (a && liveTx(a[1])) return true;
  const c = el._config & CONFIG_COVERED && covers.get(el),
    h = c && !c[2] && liveTx(c[1]);
  if (h && asking(h, 1)) return true;
  // (A derivation of one waits with it: its question is new too, D-23.)
  if (!c && (el as any)._fn && (seen ||= new Set()).size < seen.add(el).size)
    for (let d = (el as Computed<any>)._deps; d !== null; d = d._nextDep)
      if (waiting(d._dep, seen)) return true;
};
/** Probing readers of `el` run again over the screen: what they asked about changed. */
function wake(el: Node, seen: Set<Node> = new Set()): void {
  if (probeHook && seen.size < seen.add(el).size)
    for (let s = el._subs; s !== null; s = s._nextSub)
      readsAhead(s._sub)
        ? // (Through this link: one that asks through a derivation of its own is woken by that one's answer.)
          (s as any)._ahead >= (s._sub as any)._depGen - 1 && follow(s._sub)
        : (s._sub as any)._type || wake(s._sub, seen);
}
/** The running pass over the screen asked about a request of the lane it is in,
 * or read a value that did: what it shows does not wait for that lane (D-23). */
/** `c` read ahead of hold `v` through its link to `el` (`ledIn`). */
const ledSet = (c: any, el: any, v: Transaction | null | false): void => {
  let k: any = c._deps;
  while (k !== null && k._dep !== el) k = k._nextDep;
  if (!k) return;
  // (One hold a pass: the first it read ahead of; false sticks.)
  k._ahead !== k._gen && ((k._ahead = k._gen), (k._newer = undefined));
  k._led = v;
};
let early = 0;
export function readAhead(c: Computed<any>, el: Node, lane?: unknown): void {
  // A pass made by one that read a hold's values, or born into a hold, has no
  // screen to show ahead on: it shows with the frame that made it (D-1, #4341).
  // (Nor has a derivation with no answer yet: its first one shows when it lands.)
  // (A derivation answering for a pass has that pass's screen: verdict.ts `$of`.)
  const o: Computed<any> = (c as any).$of || c;
  if (
    creatorReads(o, 0) ||
    unshown(o) ||
    (o._statusFlags & STATUS_UNINITIALIZED && !(o as any)._type) ||
    (o._config & CONFIG_HELD && o._config & CONFIG_HELD_FRAME)
  )
    return void ledSet(c, el, false);
  const // The hold that has its value, or waits on its request.
    a = asks.get(el as Computed<any>),
    t =
      holdOf(el) ||
      (a && liveTx(a[1])) ||
      (el._x && el._x._transaction && liveTx(el._x._transaction));
  // (One hold a pass: the first it read ahead of.)
  ledSet(c, el, t || flushTransaction);
  c._config |= CONFIG_FOLLOWS;
  o._config |= CONFIG_FOLLOWS;
  // Its readers are display work too (seat): they follow. (Those of the pass it answers for.)
  if (!(o as any)._type)
    for (let s = o._subs; s !== null; s = s._nextSub) s._sub._config |= CONFIG_FOLLOWS;
  if (lane || waiting(el)) early = 32;
}
/** A written guess is shown, or about to be, ahead of `h`. */
const guessing = (h: Transaction): unknown => {
  for (const n of guessed) if (holdOf(n) === h) return true;
};
/** A pass of something reads `n` now: its last pass's links, or the full list of
 * one that errored (A30: a kept tail is not a read; a pass that threw never got there). */
const read = (n: Node, guess?: 1): boolean => {
  for (let s = n._subs; s !== null; s = s._nextSub)
    if (
      (s._gen === s._sub._depGen || (s._sub as Computed<any>)._x?._error != null) &&
      !(guess && guessed.has(s._sub as any)) &&
      // (Behind a fallback a reader is not on screen: it holds nothing, B3.)
      !isHidden(s._sub) &&
      // (Nor under a boundary a change re-armed: its fallback answers for it.)
      !(freshHook && !(s._sub._statusFlags & STATUS_UNINITIALIZED) && freshHook(s._sub as any))
    )
      return true;
  return false;
};

const asking = (h: Transaction, guess?: 1): boolean => {
  for (const [el, a] of asks) {
    const l = liveTx(a[1]);
    if (!l) unask(el);
    // A request nothing on screen reads holds nothing (F-2, F-3). (`guess`: a
    // verdict's, which a request only guesses read is not: they stand in for it, A17.)
    else if (l === h && ((el as any)._type || read(el, guess))) return true;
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
export function cover(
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
  if (!same || guess) for (let s = n._subs; s !== null; s = s._nextSub) follow(s._sub);
}
/** `c` derives from a verdict the lane shows: what it answers the screen still shows. */
function overVerdict(c: Computed<any>, seen: Set<unknown> = new Set()): unknown {
  for (let d = c._deps; d !== null; d = d._nextDep)
    if (
      covers.has(d._dep) &&
      !guessed.has(d._dep) &&
      !seen.has(d._dep) &&
      (readsAhead(d._dep) || overVerdict(seen.add(d._dep) && (d._dep as Computed<any>), seen))
    )
      return true;
}
/** `c` read a lane value: it runs over the screen. Not a reader of the truth (`until`, `refresh`). */
export function follow(c: Computed<any>): void {
  if (!(c._config & CONFIG_AUTHORITATIVE)) (queue.add(c), (c._config |= CONFIG_FOLLOWS));
}
GlobalQueue._covered = (n, plain) => {
  noted && noted(n);
  const c = covers.get(n);
  // A plain read in a pass shown ahead of its lane: the screen's, unless the
  // lane's value is itself a read ahead (memo or inline alike, D-25).
  if (plain && c && !((c[3] as number) & 32)) return n._value;
  if (c && (c[3] as number) & 32) early = 32;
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
  if (h && !(c._config & CONFIG_AUTHORITATIVE)) ((c._config |= CONFIG_FOLLOWS), staleReader(c, h));
};
const asker = new WeakSet<Computed<any>>();
GlobalQueue._unmoved = el => {
  failed.delete(el);
  // What a pass that reads ahead showed ends with the hold, whatever the hold commits.
  if (+asker.delete(el) | +!!(probeHook && readsAhead(el))) return false;
  if (owed.delete(el)) return false;
  for (let d = el._deps; d !== null; d = d._nextDep) {
    const n = d._dep;
    if (
      owed.has(n as Computed<any>) ||
      ((n as Computed<any>)._statusFlags & STATUS_UNINITIALIZED && !failed.has(n)) ||
      moves(n)
    )
      return false;
    // (Past what its last pass read: a tail it kept for the lane, which ends here, A30.)
    if (d === el._depsTail && !el._x?._error) {
      for (let k = d._nextDep; k !== null; ) k = unlinkSubs(k);
      d._nextDep = null;
      break;
    }
  }
  return true;
};
GlobalQueue._outside = (el, c, tracked) => {
  let h = holdOf(el),
    g;
  // A truth reader reads the truth beneath a guess, held: its hold's, unless it
  // confirms the guess, then it is the truth already (#3898, D-34).
  if (!h || c._config & CONFIG_AUTHORITATIVE)
    return !!(
      h &&
      guessed.has(el) &&
      el._pendingValue !== NOT_PENDING &&
      (isSame(el, (g = (covers.get(el) || [el._value])[0]), el._pendingValue) ||
        // (A store row's echo: reconcile would write nothing into it.)
        (el._config & CONFIG_SLOT_NODE && GlobalQueue._echoes?.(g, el._pendingValue)))
    );
  // Its hold's pass: the truth beneath, and a pass over the screen follows.
  if (
    (flushTransaction && liveTx(flushTransaction) === h) ||
    (c._config & CONFIG_HELD && txOf(c) === h) ||
    // (A pass that reads ahead reads a request its lane asks as the lane does, X5.)
    (probeHook && readsAhead(c) && asks.has(el as any))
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
    if (failed.has(el)) throw errs.get(el);
  } else {
    // Before the lane shows, its pass over the screen follows.
    if (tracked) follow(c);
    // A truth staged beneath a guess the screen has not shown reads as any staged value does:
    // to its own frame's passes it is the answer (D-34: a different one voids the guess).
    if (el._pendingValue !== NOT_PENDING) return false;
    // A node the screen has no value for — no answer yet, or an error — reads as any other.
    if ((el as any)._statusFlags & (STATUS_UNINITIALIZED | STATUS_ERROR)) return false;
  }
  return true;
};

/** A record's key-set node: it only says the keys changed. Each key is its own
 * slot, so two holds that add different keys settle apart (D-33). */
export const keySet = (n: any): boolean => n._host && n._host.k === n && !n._host.l;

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
  if (had) showKids(c, kids, own);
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
      if (failed.delete(n)) clearStatus(c);
      // (Unchanged, it owes no run — but its hold's landing still re-derives it, D-9.)
      if (Object.is((n as any)._prevValue, v)) {
        if (!(n as any)._modified && !((saw as number) & 64))
          return landing ? undefined : staleReader(n as Computed<any>, h);
        // Its hold's pass staged a run; the lane still shows what the effect last ran with.
        if (ran.has(n as Computed<any>) && !(probeHook && readsAhead(n))) {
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
    // The landing re-derives it (D-9).
    return landing ? undefined : staleReader(n as Computed<any>, h);
  }
  if (guess) revealed!(n, h);
  else if (own) {
    // Its hold commits this pass.
    if (landing) return;
  } else {
    if (!err && !failed.has(n) && !had && isSame(n, n._value, v)) return;
    // Display work: what it shows is the screen's, and its hold has no pass of it (seat).
    // (Its landing re-derives it, D-9.)
    if ((saw as number) & 256) staleReader(c, h);
    else if (
      (had && !parked) ||
      ((saw as number) & 3 &&
        !((saw as number) & 16) &&
        !(n._config & CONFIG_HELD_OWN && (n._pendingValue !== NOT_PENDING || n._x!._inFlight)))
    )
      // Computed against values its hold does not commit, or with children its
      // hold's pass has not made: what it is without the guess is not known (S-57).
      // (A pass of its hold's own is that answer — but not for the children it
      // shows: with the lane's in their place, its hold makes its own again.)
      owe(c, h);
    // A derivation its hold has no value for keeps what it showed as what the
    // hold commits: an answered request outright (no second request, F-9);
    // anything else until its hold re-derives it (F-2).
    else if (!(n._config & CONFIG_HELD) || n._pendingValue === NOT_PENDING) {
      n._config & CONFIG_HELD || holdNode(n, h);
      // With no answer yet it reverts to having none.
      if (!(c._statusFlags & STATUS_UNINITIALIZED)) {
        n._pendingValue = n._value;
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
  // An error its lane pass threw is what the screen has of it until its hold commits (F-12).
  if (err) (failed.add(n), errs.set(n, v));
  else (failed.delete(n), (n._value = v));
}

let known = 0,
  redo = 0;
GlobalQueue._show = (el, value, saw, kids) => {
  const h = laneOf(el),
    own = owning;
  saw = (saw as number) | known | early;
  // What it asked about ends with the lane: the landing re-derives it (D-9).
  // (A pass that asked nothing ahead shows what it read: an earlier ask is over.)
  early && (el as any)._type ? asker.add(el) : asker.delete(el);
  early = 0;
  // (Its frame's pass, if the lane took it, is owed again should the lane not show this one.)
  if (taken.delete(el)) lent.add(el);
  // A node that is an error in its hold's world is left as it shows. A pass
  // that read what its hold does not commit is not the hold's (F-11).
  if (
    !h ||
    (el._statusFlags & STATUS_ERROR && !failed.has(el)) ||
    (own && (saw as number) & ~192)
  ) {
    if (!h && !((saw as number) & 8)) back(el);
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
  if ((saw as number) & 1) {
    if (!loose.delete(el))
      frame ? frame !== h && (tied.set(frame, h), free.delete(frame)) : sawFlush.add(h);
    // The lane shows what it read of the frame no sooner than the frame does.
    else if (frame && frame !== h && !tied.has(frame)) (tied.set(frame, h), free.add(frame));
  } else loose.delete(el);
  // It shows ahead of a lane that cannot show yet, and read that lane's values
  // plainly: those reads are the screen's in the pass that shows (11-26, #4284).
  if (
    (saw as number) & 32 &&
    (saw as number) & 128 &&
    !own &&
    !redo &&
    blocked(h) &&
    asking(h) &&
    !isThenable(value)
  ) {
    dropKids(kids);
    redo = 1;
    try {
      return displayPass(el);
    } finally {
      redo = 0;
    }
  }
  unask(el);
  // The pass is kept: its links replace those of the pass over the screen kept before it (graph.ts).
  if (!((saw as number) & 8)) (((el as any)._kgen = el._depGen), trimStaleDeps(el));
  if ((saw as number) & 8 && !(value instanceof StatusError)) value = new StatusError(el, value);
  if (isThenable(value)) {
    // The lane's own request (F-6): the lane shows when it has answered. A
    // request of a pass that is its hold's too is one the hold waits on (F-2).
    const a: [PromiseLike<unknown>, Transaction, unknown, any] = [value, h, own, kids];
    asks.set(el, a);
    wake(el);
    const done = (v?: unknown, ok?: unknown) => {
      if (asks.get(el) !== a) return;
      asks.delete(el);
      // What the lane could not show while it waited may show now. (Not the
      // pass that asked: its answer is this, over what it read, G2.)
      const q = queue.has(el);
      for (const [n, c] of covers) liveTx(c[1]) === liveTx(h) && wake(n);
      q || queue.delete(el);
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
  } else cover(el, value, h, 0, saw, kids, own);
  return true;
};

// A lane's reader dirtied in its own hold's flush, every guess it reads
// confirmed, runs once for both (F-11). Dirtied by another frame's write it is
// not that frame's work: it runs over the screen with that frame's values (S-57).
GlobalQueue._mine = (n, pass) => {
  const h = laneOf(pass),
    t = n._config & CONFIG_HELD ? txOf(n) : flushTransaction;
  return !!h && !!t && liveTx(t) === h;
};
/** A pass that asks reads `el`, itself or through the memos between (D-22). */
function asked(el: Computed<any>, seen: Set<unknown> = new Set()): unknown {
  for (let s = el._subs; s !== null; s = s._nextSub) {
    const r = s._sub as any;
    // (Each memo between is walked once: a diamond is not walked per path.)
    if (!r._type && !seen.has(r) && ((r._x && r._x._inFlight) || asked(seen.add(r) && r, seen)))
      return true;
  }
}
/** A frame's pass ran: the links it read through are its frame's (`_f`), and no
 * others once it ran whole (D-10: a pass that stopped at a wait leaves its frame
 * the links it had). `_fsg`: the pass stamped, so a pass the seam never saw is known. */
function frames(c: any): void {
  const g = c._depGen,
    known = c._fsg === (c._sgen === g - 1 ? c._fgen : g - 1),
    // (A request it made is an answer on its way; a wait it stopped at is not.)
    whole =
      !(c._statusFlags & STATUS_ERROR) &&
      !(c._config & CONFIG_STAGED_ERROR) &&
      (!(c._statusFlags & STATUS_PENDING) || (c._x && c._x._inFlight));
  for (let d: any = c._deps, tail = 0; d !== null; d = d._nextDep) {
    if (!tail) d._f = 1;
    else if (whole) d._f = 0;
    else d._f ??= +!known;
    if (d === c._depsTail) tail = 1;
  }
  c._fsg = g;
}
/** A change of this flush reaches `el` through a link one of its passes reads. With
 * its frame committed and nothing of it shown ahead, the frame's links are all it
 * reads: one a pass over the screen left behind is nobody's (F-9). */
const skipped = new Set<unknown>();
function reached(el: any): unknown {
  // (Its last pass its frame's: that pass's links are the frame's. A pass over the
  // screen since: the ones `frames` stamped.)
  const scr = el._sgen === el._depGen;
  // (A refresh asks again: quiet, not optional, F-9.)
  if (
    el._type ||
    (scr && el._fsg !== el._fgen) ||
    el._flags & (REACTIVE_MISSED_WAKE | REACTIVE_REASK)
  )
    return true;
  // (Its request out in its hold: an unchanged question is not asked again, F-9.)
  const out =
    el._config & CONFIG_HELD &&
    el._x &&
    el._x._inFlight &&
    (el._statusFlags & STATUS_PENDING || el._pendingValue !== NOT_PENDING);
  if (
    !out &&
    (el._config & (CONFIG_HELD | CONFIG_AHEAD) ||
      // (A pass that stopped at a wait left its frame the links it had, D-10.)
      el._statusFlags & (STATUS_PENDING | STATUS_ERROR) ||
      el._pendingValue !== NOT_PENDING ||
      covers.has(el) ||
      asks.has(el))
  )
    return true;
  let any = 0;
  for (let d: any = el._deps; d !== null; d = d._nextDep) {
    const n = d._dep;
    if (
      n._fn
        ? n._time === clock || n._flags & (REACTIVE_DIRTY | REACTIVE_CHECK)
        : n._pendingValue !== NOT_PENDING &&
          (!(n._config & CONFIG_HELD) || (n._x && n._x._flushedAt === clock))
    ) {
      if (scr ? d._f : d._gen === el._depGen) return true;
      any = 1;
    }
  }
  // (Woken by no link's change: by the engine.)
  if (!any) return true;
  // The write reached a held pass through what its committed frame read: it joins
  // the hold (D-10, S-12), and the pass's question stands.
  if (out) (joinPassTx(txOf(el)), followers.push(el), skipped.add(el));
  return false;
}
GlobalQueue._lane = el => {
  if (reached(el)) return lane(el);
  // A change that came through links neither pass reads any more is no change to it.
  deleteFromHeap(el, dirtyQueue);
  el._flags &= ~(REACTIVE_DIRTY | REACTIVE_CHECK);
  return true;
};
const lane = (el: Computed<any>): boolean => {
  let h = laneOf(el),
    disp: unknown;
  // (In its own frame's flush, a reader of a pass that reads ahead runs over the screen: seat.)
  if (
    !h &&
    flushTransaction &&
    !(el as any)._type &&
    !(el._config & CONFIG_REDERIVE) &&
    !el._x?._inFlight &&
    !(el._statusFlags & (STATUS_PENDING | STATUS_ERROR))
  ) {
    const d = displayOf(el);
    // (Not one a pass that asks reads: that pass asks its frame's question of it at the write, F-2.)
    if (d && liveTx(flushTransaction) === d && blocked(d) && !asked(el))
      ((h = d), (disp = displays.add(el)));
  }
  // (A store's derive the lane cannot run stays its frame's: see the queue.)
  if (
    !h ||
    ((el as any)._fam && (parked.has(el) || el._x?._inFlight || el._statusFlags & STATUS_PENDING))
  )
    return false;
  // A derivation with no answer yet is not taken from its frame's pass: read
  // before that pass, it would have neither a value nor a wait (S-56).
  if (el._statusFlags & STATUS_UNINITIALIZED && !(el as any)._type) return false;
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
      if (!c && !a && !b && el._flags & REACTIVE_STAGED_READ && !(el._config & CONFIG_AHEAD))
        return false;
      // A guess is not what its hold commits: the node's own pass is its truth (D-34).
      if (c && c[2]) return false;
      const e = laneErr(el);
      if (queue.delete(el) || (b && !a && !c)) {
        const q = globalQueue._queues;
        // What the pass mounts runs with the lane, not with the hold's stashed runs.
        globalQueue._queues = mounted;
        owning = true;
        early = 0;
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
    if (stuck.has(h) && !(el._config & CONFIG_KEPT) && !asks.has(el))
      return (structure(el) ? deferred.add(el) : (loose.add(el), queue.add(el)), false);
    if (pass) return false;
    if (el._config & CONFIG_HELD) {
      // Another frame changes what its hold would commit.
      el._pendingValue = NOT_PENDING;
      el._config &= ~CONFIG_HELD;
      el._x!._transaction = null;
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

installAheadHook((phase, t) =>
  // (5: `t`'s lane has it in the error its pass threw, shown or about to be.
  // 7: `t` lost its last reader.)
  phase === 7
    ? asks.has(t as any) && schedule()
    : phase === 5
      ? erring(t as any)
      : phase === 4
        ? frameWake(t as any)
        : phase === 3
          ? waits(t!)
          : phase === 2
            ? show()
            : seam(phase)
);
/** Before a seam: a store re-bases its lists' guesses over what landed. */
function seam(early?: number): void {
  // What a hold showed ahead ends with it: a pass of this flush reads what it committed (F-11).
  for (const [n, h] of shown)
    (liveTx(h) && n._config & CONFIG_AHEAD && !((n as any)._flags & REACTIVE_DISPOSED)) ||
      (shown.delete(n),
      over && over.delete(n),
      guessed.delete(n),
      under.delete(n),
      failed.delete(n),
      leftHook && leftHook(n),
      (n._config &= ~CONFIG_AHEAD),
      // Nothing was ever produced: the guess leaves no value behind.
      (n as Computed<any>)._statusFlags & STATUS_UNINITIALIZED && (n._value = undefined));
  frame = flushTransaction && liveTx(flushTransaction);
  if (placed) frame = placed(frame, early);
  if (early) return;
  for (let i = 0; i < 2; i++) globalQueue._queues[i].push(...mounted[i].splice(0));
  voided && voided();
  for (const el of deferred) {
    const h = laneOf(el);
    if (!h || el._flags & REACTIVE_DISPOSED) deferred.delete(el);
    else if (!asking(h)) (deferred.delete(el), queue.add(el));
  }
  // A reader its hold is about to remove is on the screen until then: what
  // it reads ahead it shows (D-25).
  if (probeHook) for (const z of deferredZombies) readsAhead(z) && followers.push(z);
  ran.clear();
  for (const c of followers.splice(0)) {
    ran.add(c);
    skipped.delete(c) || frames(c);
    // A pass of its hold's ran.
    c._config & CONFIG_KEPT && (c._config ^= CONFIG_HELD);
    // What it read ahead of was this flush's: it follows this flush's frame, if there is one.
    let l: unknown;
    for (let d: any = c._deps; d !== null; d = d._nextDep)
      d._led !== undefined &&
        d._ahead === c._depGen &&
        ((l = 1), d._led === null && (d._led = frame || undefined));
    const q = (c as any)._lead;
    if (q === null) (c as any)._lead = frame || undefined;
    // A pass that reads ahead and stopped at a wait before it did follows this frame (D-25).
    else if (
      frame &&
      probeHook &&
      readsAhead(c) &&
      !l &&
      !(c._statusFlags & STATUS_UNINITIALIZED) &&
      !unshown(c)
    )
      // (On the links it read ahead through last time: they still lead it, A30.)
      for (let d: any = c._deps; d !== null; d = d._nextDep)
        d._ahead !== undefined &&
          d._ahead >= d._gen - 1 &&
          ((d._ahead = c._depGen), (d._led = frame));
    owed.delete(c);
    if (!confirmed(c)) {
      // The lane has its value of it, and only a guess sets it apart from its hold's: no second pass (F-9).
      // Nor a pass that reads ahead, served now what its pass over the screen
      // was: the question it would ask is the one it asked (F-9).
      // (An effect's pass in a flush no hold owns ran over the screen: it is the lane's pass, F-9.)
      if (
        (c as any)._type
          ? frame
          : !(
              (c._config & (CONFIG_AHEAD | CONFIG_COVERED) && confirmed(c, false, 1)) ||
              ((c._config & (CONFIG_AHEAD | CONFIG_COVERED) || asks.has(c)) &&
                // (An error its lane pass threw is re-judged by a pass, F-12; a slot
                // that carries a guess is settled by its own rules.)
                laneErr(c) === undefined &&
                !guessed.has(c) &&
                probeHook &&
                // (One that reads ahead of nothing itself is served lane values
                // alone, and a change of one of those queues it. Only where the
                // pass asks: a store's rows change beneath their readers.)
                (readsAhead(c) ? stillHook!(c) : c._x && c._x._inFlight))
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
    // A store's derive a lane reached while one of its keys shows a guess asks a
    // new question under that guess: the holds entangle and the lane waits (D-33, D-34).
    if ((el as any)._fam && !(el._flags & REACTIVE_DISPOSED)) {
      const h = laneOf(el);
      if (h)
        for (const n of guessed)
          if ((n as any)._host?._fam === (el as any)._fam && n._config & CONFIG_AHEAD) {
            const o = liveTx(shown.get(n)!);
            // (A lane that guessed the store itself is already that hold's: it shows.)
            if (o && o !== h) (merge(o, h), parked.set(el, h));
            break;
          }
    }
    if (
      el._flags & REACTIVE_DISPOSED ||
      (probeHook &&
        readsAhead(el) &&
        !covers.has(el) &&
        !(el._config & CONFIG_AHEAD) &&
        unshown(el)) ||
      // A boundary's `on` (nothing reads it; its pass arms the boundary) and a derived store's
      // derive (its pass writes the store) are not the lane's to run.
      (el._subs === null &&
        (el._config & CONFIG_REDERIVE ||
          // (A store's derive under a guess of its own store waits: `parked`. One still asking, or
          // waiting on the screen, is its frame's; one a hold keeps waiting runs over the screen.)
          ((el as any)._fam &&
            (parked.has(el) ||
              el._x?._inFlight ||
              (el._statusFlags & STATUS_PENDING && !(el._config & CONFIG_HELD)))))) ||
      replaced(el)
    ) {
      // (A boundary's `on` reading a guess: the guess is a change it reads;
      // its pass arms the boundary, whose swap shows ahead with it, B2.)
      if (
        el._subs === null &&
        el._config & CONFIG_REDERIVE &&
        !(el._flags & REACTIVE_DISPOSED) &&
        readsGuess(el) !== onSaw.get(el)
      )
        (onSaw.set(el, readsGuess(el)), recompute(el));
      continue;
    }
    const d = displays.delete(el),
      h = laneOf(el) || (d ? displayOf(el) : null);
    // A reader a held pass made is not on the screen (D-1): not the lane's to
    // pass ahead of the very hold that made it, and the pass its frame owes
    // it is that frame's again. (What a pass over the screen made is the
    // lane's content.)
    if (h && !born.has(el) && !covers.has(el) && !(el._config & CONFIG_AHEAD) && maker(el) === h) {
      el._config &= ~CONFIG_FOLLOWS;
      (el as any)._cgen = undefined;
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
      // A slot showing a guess, reached by a lane: the two holds entangle (D-33).
      const o = guessed.has(el) && el._config & CONFIG_AHEAD && liveTx(shown.get(el)!);
      if (o && o !== h) (merge(o, h), under.add(el));
      // Its hold's pass ran in this flush: what its hold commits is known, and
      // the landing has nothing to re-derive (F-9).
      // (In a lane no guess was written in: a guess's readers settle by its own rules.)
      const k =
        frame === h &&
        !(el as any)._type &&
        !guessing(h) &&
        (ran.has(el) ||
          (el._time === clock && (el._pendingValue !== NOT_PENDING || (el._x && el._x._inFlight))));
      // Run over what the lane shows, that pass is the lane's too: it runs once (F-11, F-9).
      // (Not a pass that made children: what they read is each world's own.)
      if (
        k &&
        // (A staged error is an answer the lane shows by its own pass: F-12.)
        !(el._config & CONFIG_STAGED_ERROR) &&
        el._firstChild === null &&
        !(el._x && el._x._pendingFirstChild) &&
        confirmed(el, false, 0, 1)
      ) {
        const o = !shared,
          f = el._x && el._x._inFlight,
          a: [PromiseLike<unknown>, Transaction, unknown, any] = [f as any, h, o, null],
          done = () => {
            if (asks.get(el) !== a) return;
            asks.delete(el);
            const live = liveTx(h);
            if (live && el._pendingValue !== NOT_PENDING && !(el._config & CONFIG_STAGED_ERROR))
              cover(el, el._pendingValue, live, 0, 4, null, o);
            schedule();
          };
        unask(el);
        if (isThenable(f)) (asks.set(el, a), f.then(done, done));
        else if (el._pendingValue !== NOT_PENDING && !(el._config & CONFIG_STAGED_ERROR))
          cover(el, el._pendingValue, h, 0, 0, null, o);
        continue;
      }
      // Its hold's pass ran and the hold lands this flush: a lane pass of it is never
      // shown when every reader stopped reading it (G2, #3494), or when a guess of the
      // lane hands over in that commit (G). (Not a verdict reader's under a guess: what
      // it answers the screen still shows.)
      if (
        (k
          ? el._subs && !read(el)
          : frame === h &&
            ran.has(el) &&
            guessing(h) &&
            !(el as any)._type &&
            !(probeHook && (readsAhead(el) || overVerdict(el)))) &&
        !blocked(h)
      )
        continue;
      if (k) known = 16;
      // (Display work: the hold has no pass of it, seat.)
      if (d) known |= 256;
      early = 0;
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
      (el as any)._cgen = undefined;
      if (c) (covers.delete(el), dropKids(c[4]));
      unask(el);
      // The pass a frame owed it while it was the lane's is that frame's again.
      if (+owed.delete(el) | +taken.delete(el)) enqueueSub(el);
      back(el);
    }
  }
  // A flush whose stagings a waiting lane read waits with it, as a frame.
  for (const h of sawFlush)
    if (asking(h)) {
      joinFuture(null);
      tied.set(flushTransaction!, h);
    }
  sawFlush.clear();
  // An effect a pass over the screen mounted waits as its lane's, not as the
  // frame's: it is not parked with the hold (F-6).
  for (let i = pendingNodes.length; i--; ) {
    const n = pendingNodes[i] as Computed<any>;
    (n as any)._type &&
      n._statusFlags & STATUS_PENDING &&
      born.has(n) &&
      !(n._config & CONFIG_HELD) &&
      pendingNodes.splice(i, 1);
  }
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
    if (!lx || !h) (tied.delete(x), free.delete(x));
    else if (!asking(h) && blocked(lx)) wait.add(h);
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
    const held = h && blocked(h);
    if (held && (asking(h) || wait.has(h)) && !((c[3] as number) & 32)) {
      stuck.add(h);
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
        o &&
          o !== l &&
          !(s._sub as any)._fam &&
          !(s._sub._config & CONFIG_HELD && s._sub._statusFlags & STATUS_UNINITIALIZED) &&
          // (Not a link its last pass dropped: it no longer shows the guess.)
          s._gen === s._sub._depGen &&
          (enqueueSub(s._sub), schedule());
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
  // A reader still waiting when its lane ended is its frame's to run.
  for (const el of taken)
    if (!laneOf(el))
      (taken.delete(el), el._flags & REACTIVE_DISPOSED || (enqueueSub(el), schedule()));
}
// A frame a lane read waits for that lane's requests: they show together (S-57).
// A hold waits for the lane requests that are its own (F-2, F-11).
function waits(t: Transaction): unknown {
  const l = tied.has(t) && !free.has(t) && liveTx(tied.get(t)!);
  if (l && asking(l)) return true;
  for (const [, a] of asks) if (a[2] && liveTx(a[1]) === t) return true;
  return guessHeld && guessHeld(t);
}

if (__OBSERVE__) {
  GlobalQueue._guess = n => guessed.has(n);
  GlobalQueue._laneGuesses = t => {
    const out: Node[] = [];
    for (const n of guessed) {
      const h = holdOf(n);
      if (h && liveTx(h) === liveTx(t)) out.push(n);
    }
    return out;
  };
}
