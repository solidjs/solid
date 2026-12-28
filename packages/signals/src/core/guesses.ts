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
  CONFIG_STAGED,
  NOT_PENDING,
  REACTIVE_LANE_READ,
  REACTIVE_CHECK,
  REACTIVE_OWNER_READS,
  REACTIVE_ZOMBIE,
  STATUS_PENDING,
  STATUS_UNINITIALIZED
} from "./constants.js";
import { attrHooks } from "./attribution-hooks.js";
import { creatorPass, ext } from "./core.js";
import { devWarnOptimisticWhileLoading } from "./dev.js";
import { enqueueSub, markNode } from "./heap.js";
import { covers, latestOf, underOf } from "./truth.js";
import {
  armGuessing,
  clock,
  flushTransaction,
  GlobalQueue,
  globalQueue,
  holdFrame,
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
  question,
  reasks,
  resolveTx,
  schedule,
  staleReader,
  transactions,
  txOf,
  type Transaction
} from "./scheduler.js";
import {
  armGuessed,
  askStaged,
  dissolveLane,
  guessFlights,
  inFlight,
  installGuessLayer,
  isVerdict,
  landBeneath,
  lanes,
  marked,
  markJudged,
  newLane,
  readGuesses,
  setLaneValue
} from "./lanes.js";
import type { Computed, Signal } from "./types.js";

/** Guesses written since the last seam, as `[node, value, question, …]`.
 * Applied at the seam: only then is it known whether there is a hold to
 * guess over (D-33). */
const pendingGuesses: any[] = [];
/** How many guesses wait for the seam (a setter that wrote none: store/optimistic.ts). */
export const guessesWaiting = (): number => pendingGuesses.length;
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
  // A shown guess a correction kept (D-34) is one too: an equal guess joins its
  // hold, so the slot reverts only when the last of them settles (D-33, #5472).
  if (n._equals && n._equals(prev, v) && !(n._config & CONFIG_GUESS || marked.has(n))) return v;
  pendingGuesses.push(n, v, question || nextQuestion());
  if (__OBSERVE__ && attrHooks !== null) attrHooks.staged(n);
  // A guess written after reading another hold's guess entangles the holds (D-33).
  for (let i = 0; i < readGuesses.length; i += 2)
    if (readGuesses[i + 1] === question && lanes.includes(readGuesses[i] as Transaction))
      joinFuture((readGuesses[i] as Transaction)._parent);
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
        // What `latest` derived is the truth beneath the guess (F-11, #5118).
        if (!isVerdict(txOf(n))) n._pendingValue = NOT_PENDING;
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
      if (n._config & CONFIG_HELD) {
        holder = txOf(n);
        // An earlier guess may have moved `n` to its own lane; lanes never nest.
        if (holder._lane) holder = resolveTx(holder._parent!);
        l = newLane(holder);
      } else {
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
  if (pendingGuesses.length !== 0) applyGuesses(parent);
  // Keep reads of live lanes: the reading action may guess after a yield.
  let k = 0;
  for (let i = 0; i < readGuesses.length; i += 2)
    if (lanes.includes(readGuesses[i] as Transaction))
      ((readGuesses[k++] = readGuesses[i]), (readGuesses[k++] = readGuesses[i + 1]));
  readGuesses.length = k;
};

/** `n`'s guess was corrected: its readers re-derive. A pass `latest` served
 * the shown guess keeps it until the commit (D-34) and re-runs at the landing
 * (`endLanes`): now, it would ask an answered question again (F-9). */
function corrected(n: Signal<any> | Computed<any>): void {
  if (!marked.has(n)) return insertSubs(n);
  for (let s = n._subs; s; s = s._nextSub)
    if (s._keptGen !== s._sub._depGen) {
      enqueueSub(s._sub);
      if (s._sub._flags & REACTIVE_OWNER_READS)
        markNode(s._sub._parent as Computed<any>, REACTIVE_CHECK);
    }
}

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
    // The hold's other `latest` readers do not derive from the guess (F-6, #5118).
    if (!isVerdict(l)) dissolveLane(l, parent, n);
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
    corrected(n);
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
export function guessWrite(el: Signal<any> | Computed<any>, v: unknown): void {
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
function laneOutcome(
  el: Computed<any>,
  value: unknown,
  errored: boolean,
  refreshed: number
): boolean {
  // An input change under a guess holds with the guess's hold; a refresh does not (D-34).
  if (!refreshed) joinFuture(txOf(el)._parent);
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

installGuessLayer(guessWrite, corrected);
// One waiting only on re-asks follows the guess (D-34, F-1, #5723).
GlobalQueue._follow = (c, l) => {
  if (
    !(c._config & CONFIG_OVERRIDE) &&
    (c._statusFlags & (STATUS_PENDING | STATUS_UNINITIALIZED)) === STATUS_PENDING &&
    reasks(c)
  )
    list(c, l);
};
installGuessHooks(
  laneOutcome,
  j => {
    applyGuessesAt(j);
    // A render effect's run that waits with the frame holds what its pass
    // built, as a held memo's frame is: a guess re-running it later does
    // not carry it out to the screen (F-7, #5531: a lowered `<Show>`).
    // The run of one another hold built, kept out of a guess's lane, is that
    // hold's: here it would wait with this one while that lands (F-7, #5543),
    // or, with no hold here, show at once (#5577).
    if (j ? !j._lane : transactions.length)
      for (let i = 0; i < 2; i++)
        globalQueue._queues[i] = globalQueue._queues[i].filter(e => {
          const c = e as Computed<any>;
          if (!c._fn) return true;
          if (
            c._config & CONFIG_HELD &&
            (c._flags & REACTIVE_LANE_READ || c._config & CONFIG_HELD_FRAME)
          )
            return void txOf(c)._queues[i].push(e);
          if (!j) return true;
          // A first run waiting here, of an effect a held pass mounted, is
          // the hold's too: a list's rows are not under the list's own node,
          // where `holdFrame` finds them (D-25, #5546).
          if (c._depGen === 1 && !(c._config & CONFIG_HELD))
            for (let p: Computed<any> | null = c; (p = creatorPass(p._parent)); )
              if (p._config & (CONFIG_HELD | CONFIG_STAGED)) {
                holdNode(c, resolveTx(j));
                c._config |= CONFIG_HELD_FRAME;
                break;
              }
          holdFrame(c, resolveTx(j));
          return true;
        });
  },
  () => lanes.length !== 0 && (askStaged(), laneCorrections())
);
