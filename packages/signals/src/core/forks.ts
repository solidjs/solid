import {
  CONFIG_CHILDREN_FORBIDDEN,
  CONFIG_DISPLAY,
  CONFIG_FORKED,
  CONFIG_FRAME,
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
/** Display work waiting for the display phase. */
let deferred = new Set<Node>();
/** Display work waiting on a request: staged or pending nodes and effect runs. */
let waiting: { nodes: Set<Node>; runs: Node[] }[] = [];
/** Work of the base phase the screen may show although the flush parked. */
let published = new Set<Node>();
let staged: Node[] = [];
let runs: Node[] = [];
const guesses: [Node, unknown, Transaction | null, number][] = [];
let phase = false;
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
  if (c === null || isDisplay(c)) {
    const f = forkOf(el);
    if (f) return f;
    if (c === null && el._config & CONFIG_PROBES) return demand(el) ?? el;
  }
  return el;
}

/** A probe's reader is needed on screen before a flush can fork it: a read from
 * outside, or an effect's synchronous first run. */
function demand(n: Node): Fork | null {
  (n as any)._fn && prepareComputed(n, false);
  if (!wants(n)) return null;
  const f = fork(n);
  if (f === null) return null;
  deleteFromHeap(f, dirtyQueue);
  recompute(f, true);
  return f;
}
/** Whether a probe of kind `k` finds `el` pending on screen. */
const says = (k: number, el: Node): unknown =>
  (k & PENDING && pendingNow(el)) || (k & FLIGHT && pendingNow(el, 1));
/** Whether a window `c` opened answers differently on screen. */
function wants(c: Node): boolean {
  const p = probesOf(c);
  if (p !== null) for (const [el, k] of p) if (says(k, el)) return true;
  return p !== null && mixed(c, p);
}
/** Work the screen does not show yet, that `latest` would. */
const ahead = (n: any): boolean =>
  !published.has(n) &&
  !isDisplay(n) &&
  !!(n._config & CONFIG_HELD) &&
  (n._pendingValue !== NOT_PENDING || !!(n._statusFlags & STATUS_PENDING && n._fn));
/** `latest` of one held value beside a plain read of one: on screen the plain
 * read is the committed value (F-6). */
function mixed(c: Node, p: Probes | null): boolean {
  let window = false,
    plain = false;
  for (let d = c._deps; d !== null && d._gen === c._depGen; d = d._nextDep)
    if (ahead(d._dep)) {
      const k = p?.get(d._dep as Node);
      if (k && k & LATEST) window = true;
      if (!k || k & PLAIN) plain = true;
    } else if ((d._dep as any)._fn && from(d._dep as Node, null, new Set())) window = true;
  return window && plain;
}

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
    const f = forkOf(n) ?? fork(n);
    if (f === null) continue;
    if (f._hold && hold && resolveTx(f._hold) !== hold) merge(hold, resolveTx(f._hold));
    f._hold = hold;
    f._asked = q;
    deleteFromHeap(f, dirtyQueue);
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

function fork(n: Node): Fork | null {
  if (isDisplay(n)) return (enqueueSub(n), null);
  if (
    n._flags & REACTIVE_DISPOSED ||
    (n as any)._type === EFFECT_TRACKED ||
    n._config & CONFIG_REDERIVE ||
    (n as any)._fam
  )
    return null;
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
            CONFIG_GUESS
          )) |
        CONFIG_DISPLAY |
        CONFIG_FRAME
    } as any as Fork;
    f._prevHeap = f;
    if ((n as any)._fn && n._parent) linkChild(n._parent, f);
    (ext(n) as any)._fork = f;
    n._config |= CONFIG_FORKED;
    forks.add(f);
  }
  if ((f as any)._fn) enqueueSub(f);
  return f;
}

/** A display node changed: the readers of its base read the fork from now on. */
function differs(f: any): void {
  if (f._base)
    for (let s = f._base._subs; s !== null; s = s._nextSub)
      if (s._gen === s._sub._depGen && s._sub !== f) fork(s._sub);
}

/** Whether what `f` read still differs from the base graph. */
function needed(f: Fork, seen = new Set<Node>()): boolean {
  if (f._void || f._base._flags & REACTIVE_DISPOSED) return false;
  if (f._config & CONFIG_GUESS)
    return f._hold ? liveTx(f._hold) !== null : !!(f._base._statusFlags & STATUS_PENDING);
  if (f._deps === null || wants(f._base)) return true;
  if (seen.has(f)) return false;
  seen.add(f);
  return reads(f, seen);
}
function reads(c: Node, seen: Set<Node>): boolean {
  const p = probesOf(c);
  for (let d = c._deps; d !== null; d = d._nextDep) {
    if (d._gen !== c._depGen) break;
    const n = d._dep as any;
    if (n._base ? forks.has(n) && needed(n, seen) : p && says(p.get(n)!, n)) return true;
  }
  if (mixed(c, p)) return true;
  for (let o: any = c._firstChild; o; o = o._nextSibling)
    if (o._deps && reads(o, seen)) return true;
  return false;
}

function drop(f: Fork): void {
  const n = f._base as any,
    e = f as any;
  forks.delete(f);
  n._config &= ~(CONFIG_FORKED | CONFIG_GUESS);
  n._x._fork = null;
  for (let s = f._subs; s !== null; s = s._nextSub)
    if (!((s._sub as any)._base && !forks.has(s._sub as Fork))) deferred.add(s._sub);
  if (n._type && !(n._flags & REACTIVE_DISPOSED)) {
    if (e._ran) {
      n._cleanup = e._cleanup;
      e._cleanup = undefined;
      n._prevValue = e._prevValue;
      if (Object.is(n._value, e._prevValue)) n._modified = false;
      else if (!(n._flags & (REACTIVE_DIRTY | REACTIVE_IN_HEAP))) n._modified = true;
    }
    if (n._modified) globalQueue.enqueue(n._type, n);
  }
  deleteFromHeap(f, dirtyQueue);
  probers.delete(f);
  deferred.delete(f);
  dispose(f);
}

// ---- the seams -----------------------------------------------------------

/** GlobalQueue._update: display work waits for the frame's verdict. */
function defer(el: Node): boolean {
  if (phase || !isDisplay(el)) return false;
  deleteFromHeap(el, dirtyQueue);
  deferred.add(el);
  return true;
}

/** Whether a window read of `el` answers alike in the base graph and on screen. */
const sameAhead = (kind: number | undefined, el: Node): boolean =>
  !!kind && !(kind & (PENDING | PLAIN)) && !(kind & FLIGHT && pendingNow(el, 1));

/** A pass that read only what the screen shows is not the hold's (D-25). */
function onlySeen(n: Node): boolean {
  let ahead = false;
  const p = probesOf(n);
  for (let d = n._deps; d !== null && d._gen === n._depGen; d = d._nextDep) {
    const el = d._dep as Node;
    if (published.has(el)) ahead = true;
    else if (
      el._pendingValue !== NOT_PENDING ||
      (el._statusFlags & STATUS_PENDING && (el as any)._fn)
    ) {
      if (!sameAhead(p?.get(el), el)) return false;
      ahead = true;
    }
  }
  if (!ahead) return false;
  for (let o: any = n._firstChild; o; o = o._nextSibling)
    if ((o as any)._fn && !seenChild(o)) return false;
  return true;
}
function seenChild(o: Node): boolean {
  for (let d = o._deps; d !== null; d = d._nextDep) {
    const el = d._dep as Node;
    if (
      el._pendingValue !== NOT_PENDING &&
      !published.has(el) &&
      !sameAhead(probesOf(o)?.get(el), el)
    )
      return false;
  }
  for (let c: any = o._firstChild; c; c = c._nextSibling)
    if ((c as any)._fn && !seenChild(c)) return false;
  return true;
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

/** Before the frame's verdict: display work is not the frame's. */
function opening(t: Transaction | null): void {
  let k: number;
  for (const n of pendingNodes as Node[]) n._config & CONFIG_GUESS && answered(n);
  // Published work can make its readers' passes published ones.
  do {
    k = 0;
    const before = published.size;
    for (const n of pendingNodes as Node[]) {
      if (t && (n as any)._fn && !isDisplay(n) && !(n._config & CONFIG_HELD) && onlySeen(n))
        published.add(n);
      if (isDisplay(n) || published.has(n)) staged.push(n);
      else pendingNodes[k++] = n;
    }
    if (pendingNodes.length === (pendingNodes.length = k) || before === published.size) break;
  } while (true);
  if (t)
    for (const q of globalQueue._queues) {
      k = 0;
      for (const n of q)
        if ((n as any)._fn && (published.has(n as Node) || onlySeen(n as Node)))
          (published.add(n as Node), runs.push(n as Node));
        else q[k++] = n;
      q.length = k;
    }
}

/** After the frame's verdict and the landings: the display phase. True when a
 * hold may have become free to land. */
function display(t: Transaction | null): QueueItem[][] | null {
  let out: [QueueItem[], QueueItem[]] | null = null;
  const queues = globalQueue._queues,
    outer = flushTransaction;
  // A round's commits can change what a probe answers: ask again until it holds.
  for (let n = 0; owed(); ) {
    if (++n > 50) throw new Error("display phase does not settle");
    if (dirtyQueue._max >= dirtyQueue._min) {
      schedule();
      break;
    }
    out ??= [[], []];
    phase = true;
    // A dropped fork's effect applies with the landing's own runs.
    for (let again = true; again; ) {
      again = false;
      for (const f of forks) if (!needed(f)) (drop(f), (again = true));
    }
    globalQueue._queues = out;
    setFlushTransaction(null);
    // A reader the hold kept shows what was published ahead of it.
    for (const n of staged)
      if (published.has(n))
        for (let s = n._subs; s !== null; s = s._nextSub)
          if (s._gen === s._sub._depGen && !published.has(s._sub)) deferred.add(s._sub);
    for (const w of waiting) (staged.push(...w.nodes), runs.push(...w.runs));
    pendingNodes.push(...new Set(staged));
    staged = [];
    for (const n of runs) out[(n as any)._type - 1].push(n);
    runs = [];
    applyGuesses(t);
    for (const n of deferred)
      if (!(n._flags & REACTIVE_DISPOSED)) isDisplay(n) ? enqueueSub(n) : fork(n);
    deferred = new Set();
    runHeap(dirtyQueue, GlobalQueue._update);
    phase = false;
    // A pending display effect opened a transaction; its wait is `waiting`'s.
    if (flushTransaction) transactions.splice(transactions.indexOf(flushTransaction), 1);
    settleDisplay(out);
    published = new Set([...published].filter(n => waiting.some(w => w.nodes.has(n))));
    globalQueue._queues = queues;
    setFlushTransaction(outer);
  }
  return out;
}

/** Collects the display work this seam owes; false when there is none. */
function owed(): boolean {
  for (const c of probers.keys()) {
    if (c._flags & REACTIVE_DISPOSED) {
      probers.delete(c);
      continue;
    }
    if (!isDisplay(c)) {
      if (!forkOf(c) && wants(c)) deferred.add(c);
      continue;
    }
    const p = probesOf(c);
    if (p !== null)
      for (const [el, k] of p)
        if (
          (k & PENDING && pendingNow(el) !== !!(k & SAID)) ||
          (k & FLIGHT && pendingNow(el, 1) !== !!(k & SAID_FLIGHT))
        )
          deferred.add(c);
  }
  return !!(
    deferred.size ||
    guesses.length ||
    staged.length ||
    runs.length ||
    [...forks].some(f => !needed(f))
  );
}

/** Display work connected to an unanswered request waits for it as one frame
 * (F-1); the rest shows now. */
function settleDisplay(out: [QueueItem[], QueueItem[]]): void {
  const all = new Set<Node>();
  for (const n of pendingNodes.splice(0) as Node[]) if (!(n._flags & REACTIVE_DISPOSED)) all.add(n);
  for (let i = 0; i < 2; i++) out[i] = [...new Set(out[i])];
  const queued = [...out[0], ...out[1]].filter(n => (n as any)._fn) as any as Node[];
  for (const n of queued) all.add(n);
  // What the screen shows of a forked node is its fork's.
  for (const n of all) if (forkOf(n)) (all.delete(n), commitPendingNode(n));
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
/** Whether `n` derives, through a window, from work a hold keeps (`t`, or any). */
function from(n: Node, t: Transaction | null, seen: Set<Node>): boolean {
  if (seen.has(n)) return false;
  seen.add(n);
  const p = probesOf(n);
  for (let d = n._deps; d !== null && d._gen === n._depGen; d = d._nextDep) {
    const el = d._dep as Node;
    if (el._config & CONFIG_HELD) {
      if (p?.has(el) && (t === null || txOf(el) === t)) return true;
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
  if (!type && node._config & CONFIG_PROBES && !forkOf(node)) {
    const f = demand(node);
    if (f) {
      GlobalQueue._runEffect(f, 0);
      return true;
    }
  }
  // A fork still waiting has shown nothing: the screen is the base's.
  return !!forkOf(node)?._ran;
}

installAheadHooks({
  redirect,
  defer,
  opening,
  display,
  blocksHold,
  withheld,
  differs,
  parked: n => isDisplay(n) || staged.includes(n) || waiting.some(w => w.nodes.has(n))
});
