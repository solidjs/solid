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
  CONFIG_IN_SNAPSHOT_SCOPE,
  CONFIG_AHEAD,
  CONFIG_COVERED,
  CONFIG_HELD,
  CONFIG_STAGED_ERROR,
  CONFIG_VERDICT,
  NOT_PENDING,
  REACTIVE_CHECK,
  REACTIVE_DIRTY,
  REACTIVE_DISPOSED,
  REACTIVE_IN_HEAP,
  REACTIVE_JOINED,
  REACTIVE_MANUAL_WRITE,
  REACTIVE_MISSED_WAKE,
  REACTIVE_SNAPSHOT_STALE,
  REACTIVE_STAGED_READ,
  STATUS_PENDING,
  STATUS_UNINITIALIZED
} from "./constants.js";
import {
  computed,
  context,
  isSame,
  read,
  setContextInternal,
  snapshotCaptureActive,
  tickBase,
  tracking,
  unflushedValue,
  untrack,
  markLateLinker
} from "./core.js";
import { NotReadyError } from "./error.js";
import { installStageMark } from "./async.js";
import { link, unobserved } from "./graph.js";
import { corrected, erredOn, readAhead, waiting } from "./guesses.js";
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
const here = (): unknown => {
  const c: any = context;
  return c && c._root ? c._parentComputed : c;
};

/** The newest answer `fn`'s reads have produced (D-22). */
function newest<T>(fn: () => T): T {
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
/** A verdict a pass asks for is a derivation of its own: the pass is woken when
 * the verdict changes, not when what the thunk reads does. Each run of the pass
 * makes its own: none is kept for a later run's thunk. */
/** Passes that read plainly what they also ask about: woken by its every change, they ask inline. */
const mixed = new WeakSet<object>();
const NONE = {};
/** A derivation its pass has replaced answers nothing more, and is owed nothing. */
const end = (x: any): void => (unobserved(x), void (x._flags |= REACTIVE_DISPOSED));
/** `c`'s pass adopted a hold by a plain read and has not read ahead before. (Not an asker: S-51.) */
const joinedFirst = (c: any): unknown =>
  c === adopter &&
  c._flags & REACTIVE_JOINED &&
  !readsAhead(c) &&
  !(c._statusFlags & STATUS_UNINITIALIZED) &&
  !(c._x && c._x._inFlight);
/** Such a pass starts over as the reader ahead of `el` it is: its plain reads
 * are the screen's in either order (D-25, #4777). */
function startOver(c: any, el: any): never {
  dropFlushTx();
  readAhead(c, el);
  c._flags = (c._flags & ~REACTIVE_JOINED) | REACTIVE_MISSED_WAKE;
  c._loading = true;
  throw new NotReadyError(null);
}
function slot(fn: () => any, body: (fn: () => any) => any): any {
  const c: any = here();
  if (c && tracking && c._fn && !c.$of && !mixed.has(c)) {
    // (A pass that adopted a hold by a plain read before its first read ahead: below.)
    const first = joinedFirst(c);
    const o = context;
    setContextInternal(null);
    // (It lives as long as its pass's link to it does: graph.ts `trimStaleDeps`.)
    const m: any = computed(
      () => {
        try {
          return body(fn);
        } finally {
          // A delegated read acquires no hold through its representation: made in the
          // pass, the derivation would be born held by what its first pass read, and
          // its reader would join that hold by reading it (#5240). A later pass of
          // it joins as any derivation's does.
          if (m._statusFlags & STATUS_UNINITIALIZED) m._flags &= ~REACTIVE_JOINED;
        }
      },
      { lazy: true, equals: Object.is } as any
    );
    setContextInternal(o);
    m.$of = c;
    // (Its thunk reads in its reader's snapshot scope, #4570.)
    m._config |= c._config & CONFIG_IN_SNAPSHOT_SCOPE;
    const was = setProbe(0);
    try {
      // (What it asks about is known once it ran; the pass subscribes with that read.)
      // (Unlinked first: a pass that turns out to read its source plainly too keeps no link to it.)
      if (body === verdict) {
        untrack(() => read(m));
        for (let d = m._deps; d !== null; d = d._nextDep)
          for (let k: any = c._deps; k !== null; k = k._nextDep)
            if (k._dep === d._dep && k._gen >= c._depGen - 1) mixed.add(c);
      }
      if (!mixed.has(c)) {
        const v = read(m);
        // The delegated read made it a reader ahead: it starts over as one, as
        // for a read ahead of its own (the probe hook below, D-25, #4777).
        if (first && readsAhead(c)) startOver(c, m);
        return v;
      }
      // (Its verdicts are its own pass's from here: the derivations go.)
      for (let d: any = c._deps; d !== null; d = d._nextDep) d._dep.$of === c && end(d._dep);
      end(m);
    } finally {
      setProbe(was);
      // What it read of this flush's stagings, or of a snapshot since replaced, its pass read
      // (core.ts `stagedRead`, `releaseSubtree`).
      c._flags |= m._flags & (REACTIVE_STAGED_READ | REACTIVE_SNAPSHOT_STALE);
    }
  }
  return NONE;
}
export function isPending(fn: () => any): boolean {
  const v = slot(fn, verdict);
  return v === NONE ? verdict(fn) : v;
}
/** The newest answer `fn`'s reads have produced (D-22). */
export function latest<T>(fn: () => T): T {
  const v = slot(fn, newest);
  return v === NONE ? newest(fn) : v;
}
function verdict(fn: () => any): boolean {
  const was = setProbe(2),
    outer = found,
    wasIn = inside,
    wasScope = scope;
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
installProbe(
  (el, c, screen) => {
    if (c !== scope) return NOT_PENDING;
    if (c && tracking) link(el, c);
    if (c && tracking) {
      // A first probing pass that already adopted a hold by a plain read
      // starts over as the reader ahead it is: its plain reads are the
      // screen's in either order (D-25, #4777). (Not an asker: S-51.)
      if (!screen && joinedFirst(c)) (mark(el, c), startOver(c, el));
      mark(el, c);
    }
    // Observe tier: the windows entered (1 `isPending`, 2 `latest`; attribution.ts).
    if (__OBSERVE__ && c && tracking) (c as any)._devWindows |= probe === 2 ? 1 : 2;
    framed = !screen && !!c;
    if (screen && c) {
      // What the read was served, on its link: whether it had a question (F-9). `latest`'s is its values: always asked again.
      const l = tracking && linkOf(el, c);
      if (l) l._was = probe === 2 && l._was !== 2 ? !!unanswered(el) : 2;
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
        return NOT_PENDING;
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
      (readAhead(c, el), staged(el) && ((linkOf(el, c) || {})._newer = 1));
    // (A node with no answer at all is read as any read: it waits, D-22.)
    if (!own && (staged(el) || !(el._statusFlags & STATUS_UNINITIALIZED))) {
      // Another hold's: read, not joined (D-25). Its landing re-derives the reader (D-9),
      // unless this pass read its flight ahead: a display-ahead reader never holds it, and
      // the answer reaches it (F-6).
      if (tracking) {
        link(el, c);
        const l = linkOf(el, c);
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
      if (tracking) link(el, c);
      const u = unflushedValue(el);
      return u !== NOT_PENDING ? (markLateLinker(c), u) : staged(el) ? el._pendingValue : el._value;
    }
    const was = setProbe(0);
    try {
      return read(el);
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
  },
  c => {
    // (What it asks through a derivation of its own reaches it when that one's answer changes.)
    // (By the links its last pass read through: a link an earlier pass left behind asks nothing.)
    for (let d: any = c._deps; d !== null; d = d._nextDep)
      if (
        d._gen === (c as any)._depGen &&
        (d._pend === d._gen || d._ahead === d._gen) &&
        d._was !== !!unanswered(d._dep)
      )
        return false;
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
/** An `affects()` mark on a store record with no node (store/affects.ts). */
GlobalQueue._witnessMark = () => {
  if (probe === 2) found = true;
};
