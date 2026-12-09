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
  REACTIVE_CHECK,
  REACTIVE_DIRTY,
  REACTIVE_DISPOSED,
  REACTIVE_IN_HEAP,
  REACTIVE_JOINED,
  REACTIVE_MANUAL_WRITE,
  REACTIVE_MISSED_WAKE,
  REACTIVE_PROBING,
  STATUS_PENDING,
  STATUS_UNINITIALIZED
} from "./constants.js";
import {
  computed,
  context,
  isSame,
  read,
  setContextInternal,
  frameWake,
  screening,
  signal,
  snapshotCaptureActive,
  tickBase,
  tracking,
  unflushedValue
} from "./core.js";
import { NotReadyError } from "./error.js";
import { installStageMark } from "./async.js";
import { link } from "./graph.js";
import {
  companions,
  guessPending,
  pendings,
  corrected,
  erredOn,
  guessCompanion,
  guessOn,
  readAhead,
  waiting
} from "./guesses.js";
import { deleteFromHeap } from "./heap.js";
import { installProbe, installQuiet, probe, probed, quiet, setProbe } from "./lane-hook.js";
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
const inside2 = false;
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
    // (A first answer still held is a load, not a new question: A19.)
    !(el._statusFlags & STATUS_UNINITIALIZED) &&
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
    // It answers as if it had always been there (#3041).
    if (!(n._statusFlags & STATUS_UNINITIALIZED))
      ((c._value = n._value), (c._statusFlags &= ~STATUS_UNINITIALIZED));
    comps.set(n, c);
    companions.set(c, n);
    // Its truth is its frame's, even made by a pass over the screen (D-22).
    if (screening()) frameWake(c);
    guessCompanion(c, n);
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
    p = signal(false);
    setContextInternal(o);
    pcomps.set(n, p);
    pendings.set(p, n);
    guessPending(p, n);
  }
  return p;
}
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
installProbe(
  (el, c, screen, pre) => {
    if (c !== scope) return NOT_PENDING;
    if (probe === 1 && !inside && c) {
      // (A lane's node is its own newest value: read as any read.)
      if (el._config & (CONFIG_COVERED | CONFIG_AHEAD)) return NOT_PENDING;
      const p = setProbe(0);
      try {
        return read(companion(el));
      } finally {
        setProbe(p);
      }
    }
    if (probe === 2 && c && tracking && !inside2) {
      const p = setProbe(0);
      try {
        const pc = pendingCompanion(el);
        // (In the world of the hold that answers it, the question is out too.)
        // (Its own request out is a question in every world, the hold's own included.)
        if (read(pc) || flying(el)) found = true;
      } finally {
        setProbe(p);
      }
      // (A node with no answer at all is read as any read: it waits, D-22.)
      if (!(el._statusFlags & STATUS_UNINITIALIZED) || staged(el))
        return staged(el) && !(el._config & CONFIG_STAGED_ERROR) ? el._value : el._value;
      if (pre) return NOT_PENDING;
    }
    if (pre) return NOT_PENDING;
    if (c && tracking) {
      // A first probing pass that already adopted a hold by a plain read
      // starts over as the reader ahead it is: its plain reads are the
      // screen's in either order (D-25, #4777). (Not an asker: S-51.)
      if (
        !screen &&
        c === adopter &&
        c._flags & REACTIVE_JOINED &&
        !probed!.has(c) &&
        !(c._statusFlags & STATUS_UNINITIALIZED) &&
        !(c._x && c._x._inFlight)
      ) {
        dropFlushTx();
        probed!.add(c);
        readAhead(c, el);
        c._flags = (c._flags & ~REACTIVE_JOINED) | REACTIVE_MISSED_WAKE;
        c._loading = true;
        throw new NotReadyError(null);
      }
      c._flags |= REACTIVE_PROBING;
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
    if (probe === 1 && inside && flying(el)) ((found = true), c && tracking && readAhead(c, el));
    if (screen) {
      // A pass over the screen: the newest value, where a plain read is served the screen's.
      if (c) probed!.add(c);
      // What a lane has of it is its value here; the question is whether that lane can show it (S-54).
      if (el._config & (CONFIG_COVERED | CONFIG_AHEAD)) {
        // `latest` of a value its lane has not shown: read ahead of that lane (D-22, S-33).
        if (probe === 1) el._config & CONFIG_COVERED && c && readAhead(c, el, 1);
        else if (flying(el) || corrected(el)) ((found = true), c && readAhead(c, el, 1));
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
        ((guessOn(el) && flying(el)) ||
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
    if (tracking) probed!.add(c);
    if (probe === 2 && unanswered(el, own)) found = true;
    // Something of it may show ahead of its hold: a pass over the screen follows.
    if (tracking && (staged(el) || el._statusFlags & STATUS_PENDING)) readAhead(c, el);
    // (A node with no answer at all is read as any read: it waits, D-22.)
    if (!own && (staged(el) || !(el._statusFlags & STATUS_UNINITIALIZED))) {
      // Another hold's: read, not joined (D-25). Its landing re-derives the reader (D-9).
      if (tracking) (link(el, c), staleReader(c, t!));
      if (failedIn(el)) throw el._pendingValue;
      return staged(el) ? el._pendingValue : el._value;
    }
    // A signal's newest value in its own frame's pass, read as what it is: a
    // read ahead, not a plain read of the frame's staging (S-49 tells them apart).
    // (Inside a flush only: before it, a write is not visible and the plain read
    // marks the reader for the flush that carries it, F-10.)
    if (
      !el._fn &&
      globalQueue._running &&
      !snapshotCaptureActive &&
      el._x?._snapshotValue === undefined
    ) {
      if (tracking) link(el, c);
      return staged(el) ? el._pendingValue : el._value;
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
/** An `affects()` mark on a store record with no node (store/affects.ts). */
GlobalQueue._witnessMark = () => {
  if (probe === 2) found = true;
};
