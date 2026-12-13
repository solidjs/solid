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
  CONFIG_STAGED,
  REACTIVE_LAZY,
  CONFIG_AHEAD,
  CONFIG_COVERED,
  CONFIG_HELD,
  CONFIG_STAGED_ERROR,
  NOT_PENDING,
  REACTIVE_CHECK,
  REACTIVE_DIRTY,
  REACTIVE_DISPOSED,
  REACTIVE_IN_HEAP,
  REACTIVE_MANUAL_WRITE,
  REACTIVE_MISSED_WAKE,
  STATUS_ERROR,
  CONFIG_IN_SNAPSHOT_SCOPE,
  STATUS_PENDING,
  STATUS_UNINITIALIZED,
  REACTIVE_JOINED,
  EFFECT_USER,
  CONFIG_SLOT_NODE
} from "./constants.js";
import {
  computed,
  prepareComputed,
  context,
  isSame,
  read,
  setContextInternal,
  screening,
  signal,
  snapshotCaptureActive,
  tickBase,
  tracking,
  unflushedValue,
  joinPass
} from "./core.js";
import { NotReadyError } from "./error.js";
import { installStageMark } from "./async.js";
import { dormantNodes, link } from "./graph.js";
import {
  companions,
  reverts,
  guessed,
  guessPending,
  pendings,
  guessCompanion,
  waiting,
  noteProbe,
  readsWritten,
  rejoin
} from "./guesses.js";
import { deleteFromHeap } from "./heap.js";
import { installProbe, installQuiet, probe, quiet, setProbe } from "./lane-hook.js";
import {
  actionDepth,
  bumpNotifyEpoch,
  clock,
  dirtyQueue,
  flushTransaction,
  GlobalQueue,
  globalQueue,
  heldRewrites,
  holdNode,
  queuePendingNode,
  installNetHook,
  joinFuture,
  liveTx,
  pendingNodes,
  reasks,
  schedule,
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
export function latest<T>(fn: () => T): T {
  const was = setProbe(1),
    outer = scope;
  scope = here();
  try {
    return fn();
  } finally {
    setProbe(was);
    scope = outer;
  }
}
/** Whether anything `fn` reads has a new question the screen has no answer to (D-23). */
/** The probe was called tracked: what it consults is its reader's to hear from. */
let heard = false;
export function isPending(fn: () => any): boolean {
  const was = setProbe(2),
    outer = found,
    wasIn = inside,
    wasScope = scope,
    wasHeard = heard;
  found = false;
  inside = true;
  scope = here();
  heard = tracking;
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
  heard = wasHeard;
  const f = found;
  found = outer;
  // (Once a question is found the verdict is in: a later wait in the thunk does not unsay it.)
  if (wait && !f) throw wait;
  return f;
}

/** A lane's value waiting only on a question upstream of its guess has none of its own (D-23). */
function under(el: any): unknown {
  if (
    !(el._config & (CONFIG_COVERED | CONFIG_AHEAD)) ||
    guessed.has(el) ||
    el._x?._pendingSources?.has(el)
  )
    return;
  for (let d = el._deps; d !== null; d = d._nextDep)
    if (d._dep._statusFlags & STATUS_PENDING && !guessed.has(d._dep)) return;
  return 1;
}
const staged = (el: any): boolean =>
  el._pendingValue !== NOT_PENDING && !(el._config & CONFIG_STAGED_ERROR);
/** An error a hold has staged is its newest answer (D-22, D-41). */
const failedIn = (el: any): boolean =>
  el._pendingValue !== NOT_PENDING && !!(el._config & CONFIG_STAGED_ERROR);
/** `el` has a question the screen has no answer to: a value a hold has not
 * shown, or a request of its own for a new question (a re-ask is quiet). A
 * guess is not a question. `own`: asked by a pass of the frame that staged it. */
const unanswered = (el: any, own?: unknown): unknown =>
  (!own &&
    // (A different truth staged beneath a guess is a question it does not answer, D-34.)
    (!(el._config & (CONFIG_COVERED | CONFIG_AHEAD)) ||
      (reverts.get(el) !== el._pendingValue && el._config & CONFIG_HELD)) &&
    el._pendingValue !== NOT_PENDING &&
    // (A quiet re-ask's held answer asks nothing new, unless a source does: F-9.)
    (!el._x?._reask || newBeneath(el)) &&
    // (A write no flush has carried asks nothing yet: F-10.)
    (el._config & CONFIG_HELD || unflushedValue(el) === NOT_PENDING) &&
    // (A first answer still held is a load, not a new question: F-9.)
    !(el._statusFlags & STATUS_UNINITIALIZED) &&
    // (An error a hold has staged is an answer it has not shown, and so is a
    // value staged over a shown error, D-41.)
    (el._config & CONFIG_STAGED_ERROR ||
      el._x?._shownError ||
      (!isSame(el, el._value, el._pendingValue) &&
        // (A store row's echo: reconcile would write nothing into it, D-8.)
        !(el._config & CONFIG_SLOT_NODE && GlobalQueue._echoes?.(el._value, el._pendingValue))))) ||
  (!framed && !(el._statusFlags & STATUS_UNINITIALIZED) && waiting(el)) ||
  (el._fn &&
    // (A first answer this flush staged, out of any hold, and re-asked in it
    // is an answer: the re-ask is a new question, D-22, #4495.)
    el._statusFlags & STATUS_PENDING &&
    (!(el._statusFlags & STATUS_UNINITIALIZED) || (staged(el) && !(el._config & CONFIG_HELD))) &&
    !under(el) &&
    (!(el._x && reasks(el)) || asked(el, own)));
/** A source of `el` holds a staged change that is not a re-ask's (F-9). */
const newBeneath = (el: any): unknown => {
  for (let d = el._deps; d; d = d._nextDep) {
    const p = d._dep;
    if (p._pendingValue !== NOT_PENDING && !p._x?._reask && !isSame(p, p._value, p._pendingValue))
      return true;
  }
};
/** A request for `el` is out: its own for a new question, or a lane's. */
const flying = (el: any): unknown =>
  (!framed && !(el._statusFlags & STATUS_UNINITIALIZED) && waiting(el)) ||
  (el._fn &&
    (el._statusFlags & (STATUS_PENDING | STATUS_UNINITIALIZED)) === STATUS_PENDING &&
    !under(el) &&
    !(el._x && reasks(el)));
/** A waiting derivation reads something with a question of its own: its question is new too. */
function asked(el: any, own: unknown): unknown {
  for (let d = el._deps; d !== null; d = d._nextDep) if (unanswered(d._dep, own)) return true;
}

/** Each node's companion: an optimistic node whose guess is the node's newest
 * value, read by `latest` in its place (F-6, 11-26). Lazy, unowned. */
const comps = new WeakMap<object, Computed<any>>();
function companion(n: any): Computed<any> {
  let c = comps.get(n);
  if (!c || c._flags & REACTIVE_DISPOSED) {
    const o = context;
    setContextInternal(null);
    c = computed(
      () => {
        try {
          return read(n);
        } catch (e) {
          if (!(e instanceof NotReadyError)) throw e;
          // A derivation waiting on a question upstream: its newest answer
          // derives from its sources' newest (D-22).
          if (n._fn && e.source !== n)
            try {
              return latest(() => n._fn(n._value));
            } catch (f) {
              if (!(f instanceof NotReadyError)) throw f;
            }
          // The last answer stands while a question is out, a staged one
          // included: it exists from when it resolved (D-22).
          if (staged(n)) return n._pendingValue;
          if (!(n._statusFlags & STATUS_UNINITIALIZED)) return n._value;
          throw e;
        }
      },
      // (A mirror: the same value is no change.)
      { lazy: true, equals: (a, b) => Object.is(a, b) || (n._equals !== false && n._equals(a, b)) }
    );
    setContextInternal(o);
    // Its last answer stands while a question is out (D-22).
    quiet!.add(c);
    // It is born as the node is now, as if it had always been there: the
    // value the screen shows, and what a hold or this flush has staged, in
    // that hold (#3041). Only a node with no answer computes: it waits.
    if (n._fn) prepareComputed(n, false);
    // (A node with no answer but one a hold staged: that answer is its newest,
    // D-22. A rewrite no flush carried yet is not its newest, F-10.)
    const s = staged(n),
      u = n._config & CONFIG_HELD ? unflushedValue(n) : NOT_PENDING,
      none = n._statusFlags & STATUS_UNINITIALIZED;
    if (!(n._statusFlags & STATUS_ERROR) && (s || !none)) {
      c._flags &= ~REACTIVE_LAZY;
      link(n, c);
      c._height = (n._height ?? 0) + 1;
      c._statusFlags = 0;
      c._value = none ? n._pendingValue : u !== NOT_PENDING ? u : n._value;
      if (s && !none && u === NOT_PENDING) {
        c._pendingValue = n._pendingValue;
        c._config |= CONFIG_STAGED;
        n._config & CONFIG_HELD ? holdNode(c as any, txOf(n)!) : queuePendingNode(c as any);
      }
    }
    comps.set(n, c);
    companions.set(c, n);
    guessCompanion(c, n, 1);
  }
  return c;
}
/** Each node's pending companion: an optimistic node, false on the screen,
 * that the engine guesses true ahead of the hold that answers a question the
 * node has out. `isPending` reads it in the node's place (D-23, 11-26). */
const pcomps = new WeakMap<object, Signal<boolean>>();
function pendingCompanion(n: any): Signal<boolean> {
  let p = pcomps.get(n);
  if (!p) {
    const o = context;
    setContextInternal(null);
    // (Its last reader gone, the node may sleep again.)
    p = signal(false, {
      unobserved: () => n._fn && (dormantNodes.add(n), schedule())
    });
    setContextInternal(o);
    pcomps.set(n, p);
    pendings.set(p, n);
    guessPending(p, n, 0);
  }
  return p;
}
GlobalQueue._pc = n => pcomps.get(n);
GlobalQueue._flying = n => flying(n);
GlobalQueue._sees = (c, n) => {
  if (
    c._type !== EFFECT_USER ||
    c._statusFlags & STATUS_ERROR ||
    // (A node whose screen shows an error has no value to show beside it.)
    n._x?._shownError ||
    flushTransaction ||
    n._statusFlags & STATUS_UNINITIALIZED ||
    n._config & CONFIG_HELD
  )
    return;
  for (let s = pcomps.get(n)?._subs; s; s = s._nextSub) if (s._sub === c) return 1;
};
if (__OBSERVE__) GlobalQueue._lc = n => comps.get(n);
GlobalQueue._question = n => {
  const was = framed;
  framed = false;
  try {
    return !!unanswered(n) || !!GlobalQueue._marked?.(n);
  } finally {
    framed = was;
  }
};
installStageMark();
installQuiet();
installProbe((el, c) => {
  if (c !== scope) return NOT_PENDING;
  // (A pass whose probe served the screen, then joined the hold, starts again in it, D-1.)
  if (c && el._config & CONFIG_HELD && rejoin.delete(c as Computed<any>))
    joinPass(c as Computed<any>, el);
  const p = setProbe(0);
  try {
    if (p === 1 && !inside) {
      // (A lane's node is its own newest value: read as any read.)
      if (el._config & CONFIG_AHEAD) return NOT_PENDING;
      // A tracked `latest` reads the node's companion in its place (D-22).
      // (A hydration claim reads the server's value either way, D-22 at release.)
      if (c && tracking)
        return snapshotCaptureActive &&
          c._config & CONFIG_IN_SNAPSHOT_SCOPE &&
          el._x?._snapshotValue !== undefined
          ? NOT_PENDING
          : read(companion(el));
      if (!c) {
        const t = el._config & CONFIG_HELD ? liveTx(txOf(el)) : null;
        // An action body that reads a hold's value is tied to it (D-7).
        if (t && actionDepth && !(flushTransaction && liveTx(flushTransaction) === t))
          joinFuture(t);
        // No pass: a write is visible from the flush that carries it (F-10, S-25).
        if (!t) return NOT_PENDING;
        const u = unflushedValue(el);
        if (u !== NOT_PENDING) return u;
      }
      if (failedIn(el)) throw el._pendingValue;
      return staged(el) && !readsWritten(el) ? el._pendingValue : NOT_PENDING;
    }
    // `isPending` reads its pending companion; `isPending(() => latest(x))` asks
    // only whether x's own request is out (S-27). A mark is a declared question (F-9).
    // (Read either way: its readers hear the request go out and come back.)
    const pc = pendingCompanion(el),
      g = read(pc) && !GlobalQueue._over!(pc);
    // (A tracked probe hears from every node it consults, one a store's pull
    // reads untracked included: D-23.)
    if (c && heard && !tracking) link(pc, c as Computed<any>);
    // (A lane's request is the screen's question, not a frame's own pass's.)
    framed = !screening() && !!c;
    if (
      (p === 2 &&
        g &&
        // (A value its lane shows is no question unless a new one waits beneath it, D-23.)
        (!(el._config & (CONFIG_COVERED | CONFIG_AHEAD)) || unanswered(el))) ||
      flying(el) ||
      GlobalQueue._marked?.(el)
    )
      found = true;
    framed = false;
  } finally {
    setProbe(p);
  }
  // (A node with no answer at all is read as any read: it waits, D-22.)
  // (An error is an answer, and no question: nothing to wait for or link, D-23.)
  // (A first load out is waited on through the companion, not a link to the
  // node: its error is an answer, not the reader's, D-23.)
  // (So is a first answer still held: the reader waits with its hold, D-22.)
  if (el._statusFlags & STATUS_UNINITIALIZED && el._config & CONFIG_HELD) return NOT_PENDING;
  if (el._statusFlags & STATUS_UNINITIALIZED && !staged(el))
    return el._statusFlags & STATUS_ERROR
      ? el._value
      : el._statusFlags & STATUS_PENDING
        ? context
          ? (() => {
              throw new NotReadyError(el);
            })()
          : el._value
        : NOT_PENDING;
  // (An error it settled on is what it is: read as any read.)
  if ((el._statusFlags & (STATUS_ERROR | STATUS_PENDING)) === STATUS_ERROR) throw el._x._error;
  // The value of the world the pass sees, read for its question alone: no link (D-23).
  const t = el._config & CONFIG_HELD ? liveTx(txOf(el)) : null;
  if (
    staged(el) &&
    globalQueue._running &&
    (!t || (flushTransaction && liveTx(flushTransaction) === t))
  )
    return el._pendingValue;
  // (A pass served the screen here that then joins the hold runs again in it, D-1.)
  if (c && t && !((c as Computed<any>)._flags & REACTIVE_JOINED)) noteProbe(c as Computed<any>);
  return el._value;
});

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
