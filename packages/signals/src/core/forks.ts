import {
  CONFIG_AUTO_DISPOSE,
  CONFIG_CHILDREN_FORBIDDEN,
  CONFIG_DISPLAY,
  CONFIG_FORKED,
  CONFIG_GUESS,
  CONFIG_HELD,
  CONFIG_HELD_FRAME,
  CONFIG_INPUTS_PUBLISHED,
  CONFIG_PROBES,
  CONFIG_REDERIVE,
  CONFIG_STAGED,
  CONFIG_STAGED_ERROR,
  EFFECT_RENDER,
  EFFECT_TRACKED,
  NOT_PENDING,
  REACTIVE_DIRTY,
  REACTIVE_DISPOSED,
  REACTIVE_IN_HEAP,
  STATUS_ERROR,
  STATUS_PENDING,
  STATUS_UNINITIALIZED
} from "./constants.js";
import {
  context,
  ext,
  isSame,
  read,
  prepareComputed,
  pullComputed,
  recompute,
  setWindowRead,
  spectating,
  tracking,
  windowRead
} from "./core.js";
import { deleteFromHeap, enqueueSub, runHeap } from "./heap.js";
import { NotReadyError } from "./error.js";
import { isThenable } from "./async.js";
import { link } from "./graph.js";
import { dispose, linkChild } from "./owner.js";
import {
  commitPendingNode,
  dirtyQueue,
  flushTransaction,
  globalQueue,
  GlobalQueue,
  hiddenHook,
  holdNode,
  unhold,
  installAheadHooks,
  merge,
  nextQuestion,
  pendingNodes,
  question,
  resolveTx,
  schedule,
  setFlushTransaction,
  transactions,
  txOf,
  liveTx,
  type QueueItem,
  type Transaction
} from "./scheduler.js";
import type { Computed, Signal } from "./types.js";

/**
 * The base graph always computes the landing state: what the screen shows once
 * the holds that touched a node land. A node whose display differs meanwhile (a
 * guess, `isPending`, or anything derived from one) gets one second execution,
 * its fork: an ordinary computed with its own value, dependencies, request,
 * children and cleanups. Forks run after the frame's verdict, when every base
 * node is committed or held, so a fork's pass reads one world: the screen. The
 * fork is dropped when nothing it read differs any more.
 */
type Node = Computed<any>;
type Probes = Map<Node, number> & { gen: number };
type Fork = Node & {
  _base: Node;
  _hold?: Transaction | null;
  _ran?: boolean;
  /** `prev` of its last pass. */
  _from?: unknown;
  _asked?: number;
  _void?: boolean;
};

const PENDING = 1,
  LATEST = 2,
  SAID = 4,
  FLIGHT = 8,
  SAID_FLIGHT = 16,
  PLAIN = 32;

const forks = new Set<Fork>();
/** Every live node whose last pass opened a window. */
const probers = new Map<Node, Probes>();
/** What the display phase owes a look, by base node: true when what it reads on
 * screen changed. */
const due = new Map<Node, boolean>();
/** Display work waiting on a request: staged or pending nodes and effect runs. */
let waiting: { nodes: Set<Node>; runs: Node[] }[] = [];
/** Effects whose last run was their fork's: the same value again is no change. */
const handed = new WeakSet<Node>();
/** Base nodes that show ahead of their hold and still wait on a request. */
let published = new Set<Node>();
let staged: Node[] = [];
let runs: Node[] = [];
const guesses: [Node, unknown, Transaction | null, number][] = [];
let probing = false;
let latestOn = false;
let found = false;

const forkOf = (n: any): Fork | null => (n._config & CONFIG_FORKED ? n._x._fork : null);
const isDisplay = (c: any): boolean => (c._config & CONFIG_DISPLAY) !== 0;
const newest = (n: Node): any => (n._pendingValue !== NOT_PENDING ? n._pendingValue : n._value);
const quiet = (el: Node): boolean => {
  const s = el._x?._pendingSources;
  return s ? [...s].every(p => p._x?._reask) : !!el._x?._reask;
};

/** Whether the screen shows `el` as pending: its next answer is on its way. */
function pendingNow(el: Node, flight?: unknown): boolean {
  if (GlobalQueue._marked?.(el)) return true;
  const f = forkOf(el);
  if (f && !(f._config & CONFIG_GUESS)) return pendingNow(f, flight);
  if (el._flags & REACTIVE_DISPOSED) return false;
  if (el._statusFlags & STATUS_PENDING)
    return !(el._statusFlags & STATUS_UNINITIALIZED) && !quiet(el);
  return (
    !flight &&
    el._pendingValue !== NOT_PENDING &&
    (!!(el._config & CONFIG_HELD) || waiting.some(w => w.nodes.has(el))) &&
    !(el._statusFlags & STATUS_UNINITIALIZED) &&
    !el._x?._reask &&
    (isDisplay(el) || !isSame(el, f ? newest(f) : el._value, el._pendingValue))
  );
}

// ---- reads ---------------------------------------------------------------

/** core.ts `read`: display work and the outside read the fork. */
function redirect(el: any, c: Node | null): any {
  if (c !== null && c._config & CONFIG_PROBES && tracking) {
    const p = probesOf(c);
    if (p?.has(el)) p.set(el, p.get(el)! | PLAIN);
  }
  const f = forkOf(el);
  if (c === null || isDisplay(c)) {
    if (f) return f;
    if (c === null && (el._config & CONFIG_PROBES || due.has(el))) return demand(el) ?? el;
  } else if (f && tracking) due.has(c) || due.set(c, false);
  return el;
}

/** A probe's reader is needed on screen before a flush can fork it: a read from
 * outside, or an effect's synchronous first run. */
function demand(n: Node): Fork | null {
  (n as any)._fn && prepareComputed(n, false);
  if (!forkable(n) || agrees(n)) return null;
  const f = fork(n);
  recompute(f, true);
  return f;
}
/** Whether a probe of kind `k` finds `el` pending on screen. */
const says = (k: number, el: Node): unknown =>
  (k & PENDING && pendingNow(el)) || (k & FLIGHT && pendingNow(el, 1));
function note(c: Node, el: Node, kind: number, plain: boolean): void {
  let p = probesOf(c);
  if (p === null) {
    p = new Map() as Probes;
    p.gen = c._depGen;
    probers.set(c, p);
    c._config |= CONFIG_PROBES;
  }
  p.set(el, (p.has(el) ? p.get(el)! : plain ? PLAIN : 0) | kind);
}
/** Whether `c`'s running pass already reads `el`. */
function linked(c: Node, el: Node): boolean {
  for (let d = c._deps; d !== null && d._gen === c._depGen; d = d._nextDep)
    if (d._dep === el) return true;
  return false;
}
/** The windows `c`'s last pass opened, by the node read. */
function probesOf(c: Node): Probes | null {
  const p = c._config & CONFIG_PROBES ? probers.get(c) : undefined;
  return p && p.gen === c._depGen ? p : null;
}

function windowed(el: any, c: Node | null): unknown {
  const wasProbing = probing,
    wasLatest = latestOn,
    prev = windowRead;
  probing = latestOn = false;
  setWindowRead(null);
  const tracked = c !== null && tracking,
    display = c === null || isDisplay(c);
  const follow = (n: Node): void => {
    if ((n as any)._fn) prepareComputed(n, false);
    if (!tracked) return;
    const plain = linked(c, n);
    link(n, c);
    if ((n as any)._fn) pullComputed(n, c);
    if (c._config & CONFIG_CHILDREN_FORBIDDEN) return;
    let kind = LATEST;
    if (wasProbing) {
      const said = display && pendingNow(n, wasLatest);
      kind = wasLatest ? FLIGHT | (said ? SAID_FLIGHT : 0) : PENDING | (said ? SAID : 0);
    }
    note(c, n, kind, plain);
  };
  try {
    follow(el);
    const f = display ? forkOf(el) : null;
    if (f !== null) {
      follow(f);
      if (wasProbing) found ||= pendingNow(el, wasLatest);
      if (f._statusFlags & STATUS_ERROR) throw f._x!._error;
      if (f._statusFlags & STATUS_PENDING && f._statusFlags & STATUS_UNINITIALIZED)
        throw f._x!._error;
      return newest(f);
    }
    if (wasProbing && display) found ||= pendingNow(el, wasLatest);
    if (el._config & CONFIG_STAGED_ERROR && !wasProbing) throw el._pendingValue;
    if (el._statusFlags & STATUS_PENDING && el._statusFlags & STATUS_UNINITIALIZED) {
      if (c !== null && !tracking && !spectating && el !== c) link(el, c);
      throw el._x!._error;
    }
    if ((el as any)._fn && el._statusFlags & STATUS_ERROR) throw el._x!._error;
    if (el._pendingValue !== NOT_PENDING) {
      // The base pass and `latest` see the proposal; a probe on screen sees the screen.
      if (el._statusFlags & STATUS_UNINITIALIZED) return el._pendingValue;
      if (el._config & CONFIG_HELD || globalQueue._running)
        return wasProbing && display && !wasLatest ? el._value : el._pendingValue;
    }
    return el._value;
  } finally {
    probing = wasProbing;
    latestOn = wasLatest;
    setWindowRead(prev);
  }
}

export function latest<T>(fn: () => T): T {
  const was = latestOn,
    prev = windowRead;
  latestOn = true;
  setWindowRead(windowed);
  try {
    return fn();
  } finally {
    latestOn = was;
    setWindowRead(prev);
  }
}

export function isPending(fn: () => unknown): boolean {
  const wasProbing = probing,
    wasFound = found,
    prev = windowRead;
  probing = true;
  found = false;
  setWindowRead(windowed);
  try {
    fn();
    return found;
  } catch (e) {
    if (e instanceof NotReadyError && !found && context !== null) throw e;
    return found;
  } finally {
    probing = wasProbing;
    found = wasFound;
    setWindowRead(prev);
  }
}

// ---- guesses -------------------------------------------------------------

export function optimisticWrite<T>(n: Signal<T> | Computed<T>, v: T | ((p: T) => T)): T {
  const el = n as Node;
  let prev = forkOf(el) ? newest(forkOf(el)!) : el._value;
  for (const g of guesses) if (g[0] === el) prev = g[1];
  if (typeof v === "function") v = (v as (p: T) => T)(prev);
  if (!forkOf(el) && !guesses.some(g => g[0] === el) && isSame(el, prev, v)) return v as T;
  guesses.push([el, v, flushTransaction, question || nextQuestion()]);
  schedule();
  return v as T;
}

function applyGuesses(t: Transaction | null): void {
  for (const [n, v, at, q] of guesses.splice(0)) {
    let hold = at ? liveTx(at) : t && liveTx(t);
    if (n._config & CONFIG_HELD) {
      if (hold) merge(hold, txOf(n));
      hold = txOf(n);
    }
    // Nothing to be optimistic over: the frame committed.
    if (!hold && !(n._statusFlags & STATUS_PENDING)) continue;
    if (!forkable(n)) continue;
    const f = forkOf(n) ?? fork(n);
    if (f._hold && hold && resolveTx(f._hold) !== hold) merge(hold, resolveTx(f._hold));
    f._hold = hold;
    f._asked = q;
    due.delete(n);
    if ((n as any)._fn) f._fn = truth.bind(null, f);
    f._config |= CONFIG_GUESS;
    n._config |= CONFIG_GUESS;
    if (isSame(n, newest(f), v)) continue;
    // The guess is the slot's value at once; its readers may still wait.
    f._value = v;
    f._statusFlags = 0;
    pendingNodes.push(f);
    differs(f);
    for (let s = f._subs; s !== null; s = s._nextSub) enqueueSub(s._sub);
  }
}

/** A guess's own derivation on screen, over another guess: it stands until that
 * answers, and an answer that differs replaces it (F-11). */
function truth(f: Fork, guess: any): unknown {
  const n = f._base;
  // Its own request is the base graph's.
  if (n._x?._q) return guess;
  try {
    const v = n._fn(guess);
    if (isThenable(v) || isSame(n, guess, v)) return guess;
    f._fn = n._fn;
    f._config &= ~CONFIG_GUESS;
    n._config &= ~CONFIG_GUESS;
    return v;
  } catch (e) {
    if (e instanceof NotReadyError) return guess;
    throw e;
  }
}

// ---- forks ---------------------------------------------------------------

/** The computed whose pass created `n`. */
function creator(n: any): Node | null {
  while ((n = n._root ? n._parentComputed : n._parent) && !n._fn);
  return n ?? null;
}
/** Whether `n` was created by a pass its hold still keeps. */
const mounting = (n: Node): boolean =>
  !!(n._config & CONFIG_HELD_FRAME && creator(n)?._config! & CONFIG_HELD);

const forkable = (n: Node): boolean =>
  !isDisplay(n) &&
  !(n._flags & REACTIVE_DISPOSED) &&
  !(n._config & CONFIG_REDERIVE) &&
  !mounting(n) &&
  (n as any)._type !== EFFECT_TRACKED &&
  !(n as any)._fam;

function fork(n: Node): Fork {
  let f = forkOf(n);
  if (f === null) {
    f = {
      ...n,
      _base: n,
      _parent: n._parent ?? null,
      _deps: null,
      _depsTail: null,
      _depGen: 0,
      _subs: null,
      _subsTail: null,
      _firstChild: null,
      _disposal: null,
      _nextSibling: null,
      _prevSibling: null,
      _childCount: 0,
      _nextHeap: undefined,
      _pendingValue: NOT_PENDING,
      _modified: false,
      _cleanup: undefined,
      _x: null,
      _flags: 0,
      _statusFlags: (n._statusFlags || 0) & STATUS_UNINITIALIZED,
      _config:
        (n._config &
          ~(
            CONFIG_HELD |
            CONFIG_STAGED |
            CONFIG_HELD_FRAME |
            CONFIG_INPUTS_PUBLISHED |
            CONFIG_STAGED_ERROR |
            CONFIG_PROBES |
            CONFIG_GUESS |
            CONFIG_AUTO_DISPOSE
          )) |
        CONFIG_DISPLAY
    } as any as Fork;
    f._prevHeap = f;
    if ((n as any)._fn && n._parent) linkChild(n._parent, f);
    (ext(n) as any)._fork = f;
    n._config |= CONFIG_FORKED;
    forks.add(f);
  }
  return f;
}

/** What the screen reads for `el` changed: its readers' passes are looked at. */
function differs(el: any): void {
  for (let s = (el._base ?? el)._subs; s !== null; s = s._nextSub)
    if ((s._gen === s._sub._depGen || s._sub._statusFlags & STATUS_PENDING) && !isDisplay(s._sub))
      due.set(s._sub, true);
}

/** The live nodes `n`'s last pass created, `n` first. */
function subtree(n: Node, out: Node[] = [n]): Node[] {
  for (let o: any = n._firstChild; o; o = o._nextSibling) {
    if (o._fn) out.push(o);
    subtree(o, out);
  }
  return out;
}

const heldPlain = (el: Node): boolean =>
  !!(el._config & CONFIG_HELD) &&
  (!!(el._statusFlags & (STATUS_PENDING | STATUS_UNINITIALIZED)) ||
    (el._pendingValue !== NOT_PENDING && !isSame(el, el._value, el._pendingValue)));

/** Whether `n`'s pass read what the screen shows, so it is the display's own
 * too: 1. 2: it did, but it opened on `latest` and what it created reads a held
 * value: it shows with the hold (S-46). */
function agrees(n: Node): 0 | 1 | 2 {
  const p = probesOf(n),
    mine = subtree(n);
  for (let d = n._deps; d !== null && d._gen === n._depGen; d = d._nextDep) {
    const el = d._dep as Node,
      k = p?.get(el),
      f = forkOf(el);
    if (k && says(k, el)) return 0;
    if (k && !(k & (PLAIN | LATEST))) continue;
    if (mine.includes(el)) {
      if (agrees(el) !== 1) return 0;
    } else if (f !== null) {
      if (
        (f._statusFlags | el._statusFlags) & (STATUS_PENDING | STATUS_ERROR) ||
        !isSame(el, newest(f), newest(el))
      )
        return 0;
    } else if ((!k || k & PLAIN) && heldPlain(el)) return 0;
  }
  if (n._config & CONFIG_HELD && mine.length > 1 && from(n, null, new Set()))
    for (const c of mine)
      if (c !== n)
        for (let d = c._deps; d !== null && d._gen === c._depGen; d = d._nextDep) {
          const el = d._dep as Node,
            k = probesOf(c)?.get(el);
          if (!mine.includes(el) && !forkOf(el) && (!k || k & PLAIN) && heldPlain(el)) return 2;
        }
  return 1;
}

/** `n`'s pass is the display's too: it leaves its hold and shows now (D-25). */
function publish(n: Node): void {
  const t = n._config & CONFIG_HELD ? txOf(n) : null,
    type = (n as any)._type;
  let shows = t !== null;
  if (type)
    for (const qs of t ? [t._queues, own] : [own])
      if (remove(qs[type - 1], n)) shows = !!globalQueue._queues[type - 1].push(n);
  if (!shows) return;
  if (t !== null) {
    remove(t._nodes, n);
    unhold(n);
    n._config &= ~CONFIG_HELD_FRAME;
    pendingNodes.push(n);
  }
  published.add(n);
  differs(n);
  for (const o of subtree(n)) if (o !== n && !due.has(o)) due.set(o, false);
}
function remove(list: any[], n: Node): boolean {
  const i = list.indexOf(n);
  if (i >= 0) list.splice(i, 1);
  return i >= 0;
}

/** A guess stands while the hold it was written under is open, or while the
 * node's own next answer is still coming, in whichever hold that is (F-11). */
const live = (f: Fork): boolean =>
  !f._void &&
  (!!(f._hold && liveTx(f._hold)) ||
    !!(f._base._statusFlags & STATUS_PENDING || f._base._config & CONFIG_HELD));

/** Decides what the screen shows of `n`: its own pass, or its fork's. */
function look(n: Node, changed: boolean): void {
  let f = forkOf(n);
  if (n._flags & REACTIVE_DISPOSED) return void (f && drop(f));
  if (isDisplay(n)) return void (changed && recompute(n));
  if (f !== null && f._config & CONFIG_GUESS) {
    if (!live(f)) drop(f);
    else {
      if (changed && f._deps !== null) recompute(f);
      return;
    }
    f = null;
  }
  // A mount is decided with the pass that created it.
  if (mounting(n)) {
    const c = creator(n)!;
    if (!isDisplay(c) && !due.has(c) && agrees(c) === 1) due.set(c, false);
    return;
  }
  const same = (n as any)._fn ? agrees(n) : 1;
  if (same !== 1 && published.delete(n))
    for (let d = n._deps; d !== null; d = d._nextDep)
      if (d._dep._config & CONFIG_HELD) holdNode(n, txOf(d._dep));
  if (same) {
    if (f !== null) drop(f);
    if (same === 1) publish(n);
  } else if (forkable(n) && (changed || f === null)) recompute(f ?? fork(n));
}

/** `f` is not needed any more: its readers read its base. */
function drop(f: Fork): void {
  const n = f._base as any,
    e = f as any,
    same = !(f._statusFlags & (STATUS_PENDING | STATUS_ERROR)) && isSame(n, newest(f), newest(n));
  forks.delete(f);
  n._config &= ~(CONFIG_FORKED | CONFIG_GUESS);
  n._x._fork = null;
  for (let s = f._subs; s !== null; ) {
    const next = s._nextSub;
    s._dep = n;
    s._nextSub = null;
    s._prevSub = n._subsTail;
    if (n._subsTail === null) n._subs = s;
    else n._subsTail._nextSub = s;
    n._subsTail = s;
    const sub = s._sub as any;
    if (!sub._base) due.set(sub, !same || !!due.get(sub));
    s = next;
  }
  f._subs = f._subsTail = null;
  if (!same) differs(n);
  if (n._type && !(n._flags & REACTIVE_DISPOSED)) {
    if (e._ran) {
      n._cleanup = e._cleanup;
      e._cleanup = undefined;
      n._prevValue = e._prevValue;
      handed.add(n);
      if (Object.is(n._value, e._prevValue)) n._modified = false;
      else if (!(n._flags & (REACTIVE_DIRTY | REACTIVE_IN_HEAP))) n._modified = true;
    }
    if (n._modified) globalQueue.enqueue(n._type, n);
  }
  deleteFromHeap(f, dirtyQueue);
  probers.delete(f);
  due.delete(n);
  dispose(f);
}

/** core.ts `recompute`: a base pass that asks what its fork already asked takes
 * the fork's execution, its request and what it created with it (F-9). */
function run(el: any, prev: any): any {
  if (el._base) {
    el._from = prev;
    return el._fn(prev);
  }
  const f: any = forkOf(el);
  return f !== null && adoptable(el, f, prev) ? adopt(el, f) : el._fn(prev);
}
function adoptable(n: Node, f: any, prev: unknown): boolean {
  if (
    f._config & CONFIG_GUESS ||
    !("_from" in f) ||
    !Object.is(f._from, prev) ||
    due.get(n) ||
    f._flags & (REACTIVE_DIRTY | REACTIVE_IN_HEAP) ||
    f._statusFlags & STATUS_ERROR ||
    (f._statusFlags & STATUS_PENDING && !isThenable(f._x._inFlight))
  )
    return false;
  const p = probesOf(f),
    mine = subtree(f);
  for (let d = f._deps; d !== null && d._gen === f._depGen; d = d._nextDep) {
    const seen = d._dep as any,
      b = seen._base ?? seen,
      k = p?.get(seen) ?? 0;
    if (mine.includes(seen)) continue;
    if (isDisplay(b) || k & (SAID | SAID_FLIGHT)) return false;
    if (b._fn) pullComputed(b, n);
    if (b._statusFlags & (STATUS_PENDING | STATUS_ERROR | STATUS_UNINITIALIZED)) return false;
    if ((!k || k & PLAIN) && !isSame(b, seen === b ? b._value : newest(seen), newest(b)))
      return false;
    if (k & LATEST && seen !== b && !isSame(b, newest(seen), newest(b))) return false;
  }
  return true;
}
function adopt(n: Node, f: any): any {
  const p = probesOf(f),
    mine = subtree(f);
  for (let d = f._deps; d !== null && d._gen === f._depGen; d = d._nextDep) {
    const seen = d._dep as any,
      b = seen._base ?? seen,
      k = p?.get(seen);
    if (mine.includes(seen)) continue;
    if (k) {
      const plain = linked(n, b);
      link(b, n);
      note(n, b, k, plain);
    }
    if (!k || k & PLAIN) read(b);
  }
  for (const o of mine) if (o !== f) o._config &= ~CONFIG_DISPLAY;
  for (let o = f._firstChild; o; o = o._nextSibling) o._parent = n;
  n._firstChild = f._firstChild;
  n._disposal = f._disposal;
  n._childCount = f._childCount;
  f._firstChild = f._disposal = null;
  return f._statusFlags & STATUS_PENDING ? f._x._inFlight : newest(f);
}

/** A guess's truth arrived differing: a guess the screen never showed is void;
 * one it shows stays until the truth can show (F-11, D-34). */
function answered(n: Node): void {
  const f = forkOf(n)!;
  if (
    n._pendingValue !== NOT_PENDING &&
    !(n._x && n._x._q && n._x._q < f._asked!) &&
    !isSame(n, newest(f), n._pendingValue) &&
    waiting.some(w => w.nodes.has(f))
  )
    f._void = true;
}

/** GlobalQueue._update: display work waits for the frame's verdict. */
function defer(el: Node): boolean {
  if (!isDisplay(el)) return false;
  deleteFromHeap(el, dirtyQueue);
  due.set((el as Fork)._base ?? el, true);
  return true;
}

/** Before the frame's verdict: display work is not the frame's. */
function opening(): void {
  const mine = (n: any): boolean => isDisplay(n) || published.has(n);
  let k = 0;
  for (const n of pendingNodes as Node[]) {
    n._config & CONFIG_GUESS && answered(n);
    mine(n) ? staged.push(n) : (pendingNodes[k++] = n);
  }
  pendingNodes.length = k;
  for (const q of globalQueue._queues) {
    k = 0;
    for (const n of q) mine(n) ? runs.push(n as Node) : (q[k++] = n);
    q.length = k;
  }
}

/** The runs of the frame that parked. */
let own: QueueItem[][] = [];

/** After the frame's verdict and the landings: the display phase. */
function display(t: Transaction | null, queue: QueueItem[][]): QueueItem[][] | null {
  let out: [QueueItem[], QueueItem[]] | null = null;
  const queues = globalQueue._queues,
    outer = flushTransaction;
  own = t && liveTx(t) ? queue : [[], []];
  // A round's commits can change what a probe answers: ask again until it holds.
  for (let n = 0; owed(n === 0); ) {
    if (++n > 50) throw new Error("display phase does not settle");
    if (dirtyQueue._max >= dirtyQueue._min) {
      schedule();
      break;
    }
    out ??= [[], []];
    globalQueue._queues = out;
    setFlushTransaction(null);
    for (const w of waiting) (staged.push(...w.nodes), runs.push(...w.runs));
    pendingNodes.push(...new Set(staged));
    staged = [];
    for (const n of runs) out[(n as any)._type - 1].push(n);
    runs = [];
    applyGuesses(t);
    // Sources before readers, forks and bases alike.
    for (;;) {
      runHeap(dirtyQueue, GlobalQueue._update);
      let next: Node | null = null;
      for (const n of due.keys()) if (next === null || n._height < next._height) next = n;
      if (next === null) break;
      const changed = due.get(next)!;
      due.delete(next);
      look(next, changed);
    }
    // A pending display effect opened a transaction; its wait is `waiting`'s.
    const opened = flushTransaction;
    if (opened && !opened._open && !opened._nodes.length)
      transactions.splice(transactions.indexOf(opened), 1);
    settleDisplay(out);
    published = new Set([...published].filter(n => waiting.some(w => w.nodes.has(n))));
    globalQueue._queues = queues;
    setFlushTransaction(outer);
  }
  return out;
}

/** Collects the display work this seam owes; false when there is none. */
function owed(first: boolean): boolean {
  if (first) {
    for (const f of forks) due.set(f._base, !!due.get(f._base));
    for (const n of published) due.set(n, !!due.get(n));
  }
  for (const [c, p] of probers) {
    if (c._flags & REACTIVE_DISPOSED) probers.delete(c);
    else if (p.gen !== c._depGen || due.has(c)) continue;
    else if (isDisplay(c)) {
      for (const [el, k] of p)
        if (
          (k & PENDING && pendingNow(el) !== !!(k & SAID)) ||
          (k & FLIGHT && pendingNow(el, 1) !== !!(k & SAID_FLIGHT))
        )
          due.set((c as Fork)._base ?? c, true);
    } else if (!forkOf(c) && forkable(c))
      for (const [el, k] of p)
        if (says(k, el) || (first && k & LATEST && el._config & CONFIG_HELD)) due.set(c, false);
  }
  return !!(due.size || guesses.length || staged.length || runs.length);
}

/** Display work connected to an unanswered request waits for it as one frame
 * (F-1); the rest shows now. */
function settleDisplay(out: [QueueItem[], QueueItem[]]): void {
  const all = new Set<Node>();
  for (const n of pendingNodes.splice(0) as Node[]) if (!(n._flags & REACTIVE_DISPOSED)) all.add(n);
  for (let i = 0; i < 2; i++) out[i] = [...new Set(out[i])];
  const queued = [...out[0], ...out[1]].filter(n => (n as any)._fn) as any as Node[];
  for (const n of queued) all.add(n);
  for (const n of all) if (n._config & CONFIG_HELD) all.delete(n);
  const taken = new Set<Node>();
  // Until here a probe answered by the last round's wait.
  waiting = [];
  for (const seed of all) {
    if (
      taken.has(seed) ||
      (seed as any)._type !== EFFECT_RENDER ||
      !(seed._statusFlags & STATUS_PENDING) ||
      hiddenHook?.(seed)
    )
      continue;
    const nodes = new Set<Node>([seed]);
    for (const n of nodes) {
      const p = probesOf(n);
      // A pass that threw at a request kept the links it did not reach.
      for (let d = n._deps; d !== null; d = d._nextDep) {
        if (d._gen !== n._depGen && !(n._statusFlags & STATUS_PENDING)) break;
        const el = d._dep as Node,
          k = p?.get(el);
        // `latest` of display work follows it alone; `latest` of a held node is
        // one proposal for everything on screen that shows it.
        if (!k || k & PLAIN) all.has(el) && nodes.add(el);
        else if (k! & LATEST && !all.has(el))
          for (let s = el._subs; s !== null; s = s._nextSub)
            if (all.has(s._sub) && probesOf(s._sub)?.get(el)! & LATEST) nodes.add(s._sub);
      }
      for (let s = n._subs; s !== null; s = s._nextSub)
        if (
          (s._gen === s._sub._depGen || s._sub._statusFlags & STATUS_PENDING) &&
          all.has(s._sub) &&
          !probesOf(s._sub)?.has(n)
        )
          nodes.add(s._sub);
      // A mount and what it created appear together (F-2).
      const c = creator((n as Fork)._base ?? n);
      if (c !== null) for (const o of [c, forkOf(c)]) if (o && all.has(o)) nodes.add(o);
      for (const o of subtree(n)) if (all.has(o)) nodes.add(o);
    }
    for (const n of nodes) taken.add(n);
    // Reads from outside see the newest; the screen shows it with the rest.
    for (const n of nodes)
      if (isDisplay(n) && !(n as any)._type && n._pendingValue !== NOT_PENDING)
        n._value = n._pendingValue;
    waiting.push({ nodes, runs: queued.filter(n => nodes.has(n)) });
  }
  for (const n of all) if (!taken.has(n)) commitPendingNode(n);
  for (const q of out) {
    const keep = q.filter(n => !taken.has(n as any));
    q.length = 0;
    q.push(...keep);
  }
}

/** F-6: a hold waits for what the screen derives ahead from it. */
function blocksHold(t: Transaction): boolean {
  const seen = new Set<Node>(),
    on = (n: Node) => !(n._flags & REACTIVE_DISPOSED) && from(n, t, seen);
  return (
    waiting.some(w => [...w.nodes].some(on)) ||
    // Published this flush, not settled yet.
    staged.some(
      n =>
        (n as any)._type === EFFECT_RENDER &&
        n._statusFlags & STATUS_PENDING &&
        !hiddenHook?.(n) &&
        on(n)
    )
  );
}
/** Whether `n` derives, through a window or as `t`'s own work shown ahead, from work `t` (or any hold) keeps. */
function from(n: Node, t: Transaction | null, seen: Set<Node>): boolean {
  if (seen.has(n)) return false;
  seen.add(n);
  const p = probesOf(n);
  for (let d = n._deps; d !== null && d._gen === n._depGen; d = d._nextDep) {
    const el = d._dep as Node;
    if (el._config & CONFIG_HELD) {
      if (t === null ? p?.has(el) : (p?.has(el) || !isDisplay(n)) && txOf(el) === t) return true;
    } else if ((el as any)._fn && from(el, t, seen)) return true;
  }
  return false;
}

/** effect.ts: a forked effect's screen is its fork's; what it owns waits with it. */
function withheld(node: any, type: number): boolean {
  const n = node._base;
  if (n && !node._ran) {
    node._ran = true;
    node._cleanup = n._cleanup;
    node._prevValue = n._prevValue;
    n._cleanup = undefined;
  }
  if (!type && (node._config & CONFIG_PROBES || due.has(node)) && !forkOf(node)) {
    const f = demand(node);
    if (f) {
      GlobalQueue._runEffect(f, 0);
      return true;
    }
  }
  // A fork still waiting has shown nothing: the screen is the base's.
  if (forkOf(node)?._ran) return true;
  return (
    handed.delete(node) &&
    !(node._statusFlags & STATUS_ERROR) &&
    Object.is(node._value, node._prevValue) &&
    !(node._modified = false)
  );
}

installAheadHooks({
  redirect,
  defer,
  opening,
  display,
  blocksHold,
  withheld,
  window: (c, el, status) => {
    const k = probesOf(c)?.get(el as Node);
    return (
      !!k &&
      !(k & PLAIN) &&
      (status === STATUS_PENDING
        ? !((el as Node)._statusFlags & STATUS_UNINITIALIZED)
        : !(k & LATEST))
    );
  },
  run,
  differs,
  parked: n => isDisplay(n) || staged.includes(n) || waiting.some(w => w.nodes.has(n))
});
