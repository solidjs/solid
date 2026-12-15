// `latest` and `isPending` (F-6, D-22, D-23, D-25).
//
// A node has the value the screen shows and, while a hold is out, the newest
// one it has produced. A plain read is served the first; a read inside
// `latest` the second; one inside `isPending` reports whether there is a
// second. Reading ahead joins nothing: the reader follows the hold it read
// ahead of, as a reader of a guess does (guesses.ts) — its pass over the
// screen shows now, and its hold's landing settles it.
//
// The module also installs D-8 netting, as it did: a bundle without these two
// does not pay for it.
import {
  CONFIG_AHEAD,
  CONFIG_COVERED,
  CONFIG_HELD,
  CONFIG_STAGED_ERROR,
  CONFIG_VERDICT,
  NOT_PENDING,
  $REFRESH,
  REACTIVE_CHECK,
  REACTIVE_DIRTY,
  REACTIVE_IN_HEAP,
  REACTIVE_JOINED,
  REACTIVE_MANUAL_WRITE,
  REACTIVE_MISSED_WAKE,
  STATUS_PENDING,
  STATUS_UNINITIALIZED
} from "./constants.js";
import {
  context,
  ext,
  isSame,
  read,
  snapshotCaptureActive,
  tickBase,
  spectate,
  tracking,
  untrack,
  unflushedValue,
  markLateLinker
} from "./core.js";
import { NotReadyError } from "./error.js";
import { installStageMark } from "./async.js";
import { link, unlinkSubs } from "./graph.js";
import { corrected, erredOn, follow, installPublish, readAhead, waiting } from "./guesses.js";
import { deleteFromHeap } from "./heap.js";
import { installProbe, probe, readsAhead, setProbe } from "./lane-hook.js";
import {
  actionDepth,
  adopter,
  bumpNotifyEpoch,
  clock,
  dirtyQueue,
  dropFlushTx,
  flushTransaction,
  GlobalQueue,
  globalQueue,
  heldRewrites,
  installNetHook,
  joinFuture,
  liveTx,
  pendingNodes,
  reasks,
  staleReader,
  txOf
} from "./scheduler.js";
import type { Computed, Signal } from "./types.js";

/** A read inside the running `isPending` found a question with no answer on the screen. */
let found = false;
/** `isPending` is running: a `latest` inside it asks only whether the node's own request is out (S-27). */
let inside = false;
/** The read being served is a frame's own pass's: a lane's request is the screen's question, not that frame's. */
let framed = false;

/** The pass whose thunk is running: a pass that thunk pulls reads as its own pass does (#4429). */
let scope: unknown = null;
/** The signal of an `isPending(accessor)`: read through its pending channel alone. */
let direct: unknown;
const here = (): unknown => {
  const c: any = context;
  return c && c._root ? c._parentComputed : c;
};

/** The newest answer `fn`'s reads have produced (D-22). */
export function latest<T>(fn: () => T): T {
  const was = setProbe(1),
    outer = scope,
    wasIn = inside;
  scope = here();
  // (Only the `isPending` thunk's own `latest` asks its question, not a pass it pulls.)
  if (scope !== outer) inside = false;
  try {
    return fn();
  } finally {
    setProbe(was);
    scope = outer;
    inside = wasIn;
  }
}
/** Whether anything `fn` reads has a new question the screen has no answer to (D-23). */
export function isPending(fn: () => any): boolean {
  const was = setProbe(2),
    outer = found,
    wasIn = inside,
    wasScope = scope,
    wasDirect = direct;
  // (A thunk's reads steer what it reads next: they are tracked as reads.)
  direct = (fn as any)[$REFRESH];
  found = false;
  inside = true;
  scope = here();
  let wait: unknown;
  try {
    fn();
  } catch (e) {
    // A node with no answer has no verdict: owned, the probe waits as a read
    // would; unowned it reads false. A real error is swallowed (S-51).
    if (e instanceof NotReadyError && context) wait = e;
  }
  setProbe(was);
  inside = wasIn;
  scope = wasScope;
  direct = wasDirect;
  const f = found;
  found = outer;
  // (Once a question is found the verdict is in: a later wait in the thunk does not unsay it.)
  if (wait && !f) throw wait;
  return f;
}

const staged = (el: any): boolean =>
  el._pendingValue !== NOT_PENDING && !(el._config & CONFIG_STAGED_ERROR);
/** An error a hold has staged is its newest answer (D-22, D-41). */
const failedIn = (el: any): boolean =>
  probe === 1 && el._pendingValue !== NOT_PENDING && !!(el._config & CONFIG_STAGED_ERROR);
/** `el` has a question the screen has no answer to: a value a hold has not
 * shown, or a request of its own for a new question (a re-ask is quiet). A
 * guess is not a question. `own`: asked by a pass of the frame that staged it. */
const unanswered = (el: any, own?: unknown): unknown =>
  (!own &&
    !(el._config & (CONFIG_COVERED | CONFIG_AHEAD)) &&
    el._pendingValue !== NOT_PENDING &&
    // (A first answer still held is a load, not a new question: A19. A re-ask's
    // staging answers the question asked before: quiet, F-9.)
    !(el._statusFlags & STATUS_UNINITIALIZED) &&
    !el._x?._reask &&
    // (An error a hold has staged is an answer it has not shown, D-41.)
    (el._config & CONFIG_STAGED_ERROR || !isSame(el, el._value, el._pendingValue))) ||
  (!framed && !(el._statusFlags & STATUS_UNINITIALIZED) && waiting(el)) ||
  (el._fn &&
    // (A first answer this flush staged, out of any hold, and re-asked in it
    // is an answer: the re-ask is a new question, D-22, #4495.)
    el._statusFlags & STATUS_PENDING &&
    (!(el._statusFlags & STATUS_UNINITIALIZED) || (staged(el) && !(el._config & CONFIG_HELD))) &&
    (!(el._x && reasks(el)) || asked(el, own)));
/** A request for `el` is out: its own for a new question, or a lane's. */
const flying = (el: any): unknown =>
  (!framed && !(el._statusFlags & STATUS_UNINITIALIZED) && waiting(el)) ||
  (el._fn &&
    (el._statusFlags & (STATUS_PENDING | STATUS_UNINITIALIZED)) === STATUS_PENDING &&
    !(el._x && reasks(el)));
/** `el`'s derivation has a new question out: its own, or (a store's key) its derive's. */
const asksNew = (el: any, f?: any): unknown =>
  flying(el) || ((f = el._host?._fam?.node) && f._fn && flying(f));
/** A waiting derivation reads something with a question of its own: its question is new too. */
function asked(el: any, own: unknown): unknown {
  for (let d = el._deps; d !== null; d = d._nextDep) if (unanswered(d._dep, own)) return true;
}

/** What each read ahead of a pass over the screen was served: its newest
 * value, and whether it had a question. By the pass that read (F-9). */
const served = new WeakMap<object, [pass: number, reads: Map<any, unknown[]>]>();
/** What a read ahead of `el` is decided by. `isPending` (2): whether it has a
 * question. `latest` (1): its values and its status too (an error a hold has
 * staged is an answer, D-41). */
const state = (el: any, how: number): unknown[] =>
  how & 1
    ? [
        how,
        !!unanswered(el),
        el._value,
        el._pendingValue,
        el._statusFlags,
        el._config & CONFIG_STAGED_ERROR
      ]
    : [how, !!unanswered(el)];
installStageMark();
/** `c`'s link to `el`, just made or kept by this pass. */
export const linkOf = (el: any, c: any): any => {
  const l: any = c._depsTail && c._depsTail._dep === el ? c._depsTail : el._subsTail;
  return l && l._sub === c ? l : null;
};
/** `c` read `el` ahead in this pass: recorded on its link (lane-hook `readsAhead`). */
function mark(el: any, c: any): void {
  const l = linkOf(el, c);
  // (A new pass's mark drops what the last one recorded.)
  if (l && l._ahead !== l._gen) ((l._ahead = l._gen), (l._led = l._newer = undefined));
  // (`isPending` of it: a question it gets is one this pass asked about.)
  if (l && probe === 2) l._pend = l._gen;
}
/** The node's answer, read without a link: its reader's link is the channel. */
// (One with no answer yet is waited on as any read, D-22. One with an answer
// needs no read: its channel carries what changes.)
const pass = (el: any): unknown =>
  el._statusFlags & STATUS_UNINITIALIZED && !staged(el) ? untrack(() => read(el)) : el._value;
/** Drops `c`'s link to `el` from an earlier pass (`pass`: a wait's link). */
function unwait(el: any, c: any): void {
  for (let d = c._deps, prev: any = null; d !== null; prev = d, d = d._nextDep)
    if (d._dep === el && d._gen !== c._depGen) {
      unlinkSubs(d);
      prev ? (prev._nextDep = d._nextDep) : (c._deps = d._nextDep);
      if (c._depsTail === d) c._depsTail = prev;
      return;
    }
}
/** A read for its answer alone: what links its reader is its pending channel. */
function quiet(el: any): unknown {
  const was = setProbe(0);
  try {
    return pass(el);
  } finally {
    setProbe(was);
  }
}
/** A read in `isPending`/`latest`: what it is for its pass (D-22, D-23). */
function probed(el: any, c: any, screen: boolean): unknown {
  // (Another pass's read inside the probe: an ordinary read of it.)
  if (c !== scope) return (screen && c && tracking && link(el, c), NOT_PENDING);
  // `isPending` of a signal, or of the node an accessor reads: its reader
  // subscribes to that node's pending channel, not to its value (`publish`).
  const p =
      probe === 2 &&
      c &&
      (!el._fn || el === direct) &&
      ((ext(el) as any)._pc ||= { _subs: null, _subsTail: null }),
    e = p || el;
  // (A thunk's reads steer what it reads next: they are tracked as reads too.)
  if (c && tracking) (p && el !== direct && link(el, c), link(e, c));
  // (The link its wait for a first answer made ends with the wait: D-22.)
  if (p && el === direct && tracking && !(el._statusFlags & STATUS_UNINITIALIZED && !staged(el)))
    unwait(el, c);
  if (c && tracking) {
    // A first probing pass that already adopted a hold by a plain read
    // starts over as the reader ahead it is: its plain reads are the
    // screen's in either order (D-25, #4777). (Not an asker: S-51.)
    if (
      !screen &&
      c === adopter &&
      c._flags & REACTIVE_JOINED &&
      !readsAhead(c) &&
      !(c._statusFlags & STATUS_UNINITIALIZED) &&
      !(c._x && c._x._inFlight)
    ) {
      dropFlushTx();
      mark(e, c);
      readAhead(c, el);
      c._flags = (c._flags & ~REACTIVE_JOINED) | REACTIVE_MISSED_WAKE;
      c._loading = true;
      throw new NotReadyError(null);
    }
    mark(e, c);
  }
  // Observe tier: the windows entered (1 `isPending`, 2 `latest`; attribution.ts).
  if (__OBSERVE__ && c && tracking) (c as any)._devWindows |= probe === 2 ? 1 : 2;
  framed = !screen && !!c;
  if (screen && c) {
    let r = served.get(c);
    if (!r || r[0] !== c._depGen) served.set(c, (r = [c._depGen, new Map()]));
    const was = r[1].get(el);
    r[1].set(el, state(el, probe | ((was ? was[0] : 0) as number)));
  }
  if (probe === 2) {
    // A mark's start and end re-derive its verdict readers (affects-marks.ts `repoll`).
    if (c && tracking) c._config |= CONFIG_VERDICT;
    // An `affects()` mark is a declared new question (F-9). Its reader shows
    // it now: a mark holds nothing.
    if (GlobalQueue._marked?.(el)) ((found = true), c && tracking && readAhead(c, el));
  }
  // `isPending(() => latest(x))`: the newest answer is read, and the question is x's request alone.
  // (A declared mark is its request too, F-9.)
  if (probe === 1 && inside && (flying(el) || GlobalQueue._marked?.(el)))
    ((found = true), c && tracking && readAhead(c, el));
  if (screen) {
    // A pass over the screen: the newest value, where a plain read is served the screen's.
    // What a lane has of it is its value here; the question is whether that lane can show it (S-54).
    if (el._config & (CONFIG_COVERED | CONFIG_AHEAD)) {
      // `latest` of a value its lane has not shown: read ahead of that lane (D-22, S-33).
      if (probe === 1) el._config & CONFIG_COVERED && c && readAhead(c, el, 1);
      else if (asksNew(el) || corrected(el)) ((found = true), c && readAhead(c, el, 1));
      return NOT_PENDING;
    }
    if (probe === 2) {
      if (unanswered(el)) {
        found = true;
        c && readAhead(c, el);
        // The screen's value, read knowing a newer one is held: not a plain read of it.
        // (An answer a hold has is an answer, shown or not: nothing to wait for, D-22.)
        if (staged(el)) return el._value;
      }
      return p ? el._value : NOT_PENDING;
    }
    if (failedIn(el)) throw (c && readAhead(c, el), el._pendingValue);
    // Its hold asks again after the error this pass shows: nothing newer yet (D-41).
    if (c && el._config & CONFIG_HELD && el._statusFlags & STATUS_PENDING && erredOn(c, el))
      throw new NotReadyError(el);
    if (!staged(el)) return NOT_PENDING;
    c && readAhead(c, el);
    return el._pendingValue;
  }
  // A guess is its slot's newest value, and no question (D-22, D-23): read as any read.
  // (A new question asked beneath it is one, D-34.)
  if (el._config & (CONFIG_COVERED | CONFIG_AHEAD)) {
    // (What it found ends with the guess's hold: the landing re-derives it, D-9.
    // Not to that hold's own pass: its frame's staging is no question to it.)
    if (
      probe === 2 &&
      // (A derivation's new question under a guess is one too: only the guessed slot is inert.)
      (asksNew(el) ||
        (corrected(el) && !(flushTransaction && liveTx(flushTransaction) === corrected(el))))
    )
      ((found = true), c && tracking && readAhead(c, el, 1));
    return NOT_PENDING;
  }
  const t = el._config & CONFIG_HELD ? liveTx(txOf(el)) : null,
    // Its frame's own pass reads its frame's world, as any read does.
    own = !t || (flushTransaction && liveTx(flushTransaction) === t);
  if (!c) {
    // An action body that reads a hold's value is tied to it: the two settle
    // as one (X4, A15).
    if (probe === 1 && t && !own && actionDepth) joinFuture(t);
    // No pass: a write is visible from the flush that carries it (F-10, S-25).
    if (!t) {
      if (probe === 2 && el._fn && unanswered(el, true)) found = true;
      return NOT_PENDING;
    }
    if (probe === 2 && unanswered(el)) found = true;
    const u = unflushedValue(el);
    if (u === NOT_PENDING && failedIn(el)) throw el._pendingValue;
    return u !== NOT_PENDING ? u : staged(el) ? el._pendingValue : NOT_PENDING;
  }
  // Its reads' requests are not its own wait: a status reaching it re-derives it (D-23).
  if (probe === 2 && unanswered(el, own)) found = true;
  // Something of it may show ahead of its hold: a pass over the screen follows.
  if (tracking && (staged(el) || el._statusFlags & STATUS_PENDING))
    (readAhead(c, el), staged(el) && ((linkOf(e, c) || {})._newer = 1));
  // (A node with no answer at all is read as any read: it waits, D-22.)
  if (!own && (staged(el) || !(el._statusFlags & STATUS_UNINITIALIZED))) {
    // Another hold's: read, not joined (D-25). Its landing re-derives the reader (D-9),
    // unless this pass read its flight ahead: a display-ahead reader never holds it, and
    // the answer reaches it (F-6).
    if (tracking) {
      link(e, c);
      const l = linkOf(e, c);
      (l && l._ahead === l._gen && l._led && !staged(el)) || staleReader(c, t!);
    }
    if (failedIn(el)) throw el._pendingValue;
    return staged(el) ? el._pendingValue : el._value;
  }
  // A signal's newest value in its own frame's pass, read as what it is: a
  // read ahead, not a plain read of the frame's staging (S-49 tells them apart).
  // (Before a flush, a rewrite is not visible: the reader is served the flushed
  // staging and woken by the flush that carries the rewrite, F-10, X5.)
  if (!el._fn && !snapshotCaptureActive && el._x?._snapshotValue === undefined) {
    if (tracking) link(e, c);
    const u = unflushedValue(el);
    return u !== NOT_PENDING ? (markLateLinker(c), u) : staged(el) ? el._pendingValue : el._value;
  }
  const was = setProbe(0);
  try {
    // (Through its pending channel: its value is not this reader's dependency.)
    return p ? pass(el) : read(el);
  } catch (e) {
    // A request out for a node that has an answer: the answer (D-22).
    if (
      !(e instanceof NotReadyError) ||
      (el._statusFlags & STATUS_UNINITIALIZED && !staged(el)) ||
      !el._fn
    )
      throw e;
    return staged(el) ? el._pendingValue : el._value;
  } finally {
    setProbe(was);
  }
}
installProbe(
  (el, c, screen) => {
    const v = probed(el, c, screen);
    return v === NOT_PENDING && c && c === scope && el === direct ? quiet(el) : v;
  },
  c => {
    const r = served.get(c);
    if (!r) return false;
    for (const [el, was] of r[1])
      if (state(el, was[0] as number).some((v, i) => v !== was[i])) return false;
    return true;
  }
);

/** At the flush: writes that net to the tick's start made no change (D-8), so
 * readers with every source unchanged leave the heap and ask nothing (F-9).
 * Here rather than per write: an extra arm in the setter cost it its inlining. */
function net(): void {
  for (const n of pendingNodes)
    // Netting writes are staged as the committed value itself, so only those
    // reach the comparator. A derivation's staging is an answer, not a write.
    if (
      n._pendingValue === n._value &&
      (!(n as Partial<Computed<any>>)._fn || (n as Computed<any>)._flags & REACTIVE_MANUAL_WRITE)
    )
      unwake(n);
  if (heldRewrites.length !== 0) for (const n of heldRewrites.splice(0)) unwake(n);
}
function unwake(n: Signal<any>): void {
  if (n._pendingValue === NOT_PENDING || !isSame(n, tickBase(n), n._pendingValue)) return;
  for (let s = n._subs; s !== null; s = s._nextSub) {
    const sub = s._sub;
    // A reader that reads ahead nets like any other: a batch that nets is no change (X8, #4485).
    if (!(sub._flags & REACTIVE_IN_HEAP) || sub._flags & REACTIVE_MISSED_WAKE) continue;
    let same: unknown = true;
    for (let d = sub._deps; d !== null && same; d = d._nextDep) {
      const dep = d._dep as Computed<any>;
      const fn = (dep as Partial<Computed<any>>)._fn !== undefined;
      // A derivation that answered this tick is a change the reader has not
      // read. A user write on one counts as a written source (#4991).
      same =
        !(fn && dep._flags & (REACTIVE_IN_HEAP | REACTIVE_DIRTY | REACTIVE_CHECK)) &&
        (fn && !(dep._flags & REACTIVE_MANUAL_WRITE)
          ? dep._time !== clock
          : dep._pendingValue === NOT_PENDING || isSame(dep, tickBase(dep), dep._pendingValue));
    }
    if (same) {
      deleteFromHeap(sub, dirtyQueue);
      sub._flags &= ~(REACTIVE_DIRTY | REACTIVE_CHECK);
      // The setter skips a staged rewrite's walk while its readers are still marked.
      bumpNotifyEpoch();
    }
  }
}
installNetHook(net);
// At the seam, the flush's writes go to the hold it found (an action's, or one a
// suspending derivation opened): the readers of their pending channels run over the screen (F-6).
installPublish(t => {
  for (const n of pendingNodes) {
    // (A held one is held already: its readers were told.)
    // (Nor one whose writes net: it is not held, D-8.)
    // (A derivation tells them when it asks a new question: a re-ask is quiet, F-9.)
    const p =
      (n._x as any)?._pc &&
      ((n as any)._fn
        ? // (A first load is no question: its readers wait on it, D-22.)
          n._x!._inFlight && !n._x!._reask && !((n as any)._statusFlags & STATUS_UNINITIALIZED)
        : !(n._config & CONFIG_HELD) && !isSame(n, n._value, n._pendingValue));
    if (p)
      for (let s = (n._x as any)._pc._subs; s !== null; s = s._nextSub) {
        // (A derivation's question this hold told it of already, not run since.)
        if ((n as any)._fn && s._led === t && s._ahead === s._gen) continue;
        s._ahead = s._gen;
        s._led = t;
        follow(s._sub);
        staleReader(s._sub, t);
      }
  }
});
/** An `affects()` mark on a store record with no node (store/affects.ts). */
GlobalQueue._witnessMark = () => {
  if (probe === 2) found = true;
};
