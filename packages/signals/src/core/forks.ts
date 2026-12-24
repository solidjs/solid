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
  REACTIVE_ZOMBIE,
  REACTIVE_IN_HEAP,
  REACTIVE_REASK,
  REACTIVE_RECOMPUTING_DEPS,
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
  spectating,
  tracking
} from "./core.js";
import { deleteFromHeap, enqueueSub, runHeap } from "./heap.js";
import { NotReadyError } from "./error.js";
import { isThenable } from "./async.js";
import { link } from "./graph.js";
import { dispose } from "./owner.js";
import {
  commitPendingNode,
  dirtyQueue,
  flushTransaction,
  globalQueue,
  GlobalQueue,
  catchHook,
  blockedBy,
  hiddenHook,
  holdNode,
  unhold,
  installAheadHooks,
  merge,
  newTransaction,
  nextQuestion,
  onScreen,
  pendingNodes,
  question,
  resolveTx,
  schedule,
  setFlushTransaction,
  transactions,
  txOf,
  liveTx,
  type AheadHooks,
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
type Probes = Map<Node, number> & { _gen: number; _got: Map<Node, unknown> };
type Fork = Node & {
  _base: Node;
  _hold?: Transaction | null;
  _ran?: boolean;
  /** `prev` of its last pass. */
  _from?: unknown;
  _asked?: number;
  /** Its node was asked again. */
  _judged?: boolean;
  _void?: boolean;
  /** The hold whose landing this execution is; null once it is on screen. */
  _world?: Transaction | null;
  /** What a landing's pass read: by node, one answer per kind of read. */
  _seen?: Seen;
  /** A boundary's state for this execution ends with it. */
  _ends?: () => void;
};
/** Display work waiting as one frame. The screen keeps what it showed: a reader
 * outside it gets that until the frame shows, and runs again then. */
interface Wait {
  _nodes: Set<Node>;
  _runs: Node[];
  /** Each member's pass. */
  _gens: Map<Node, number>;
  /** By node: its value in the waiting frame, and the one on screen. */
  _back: Map<Node, [ahead: unknown, shown: unknown]>;
  /** The nodes its members read through `latest`. */
  _latest: Set<Node>;
  _outside: Set<Node>;
  /** Requests it waits on whose reader shows the screen meanwhile. */
  _asks: Node[];
  _open?: boolean;
  /** It waits for a hold to land. */
  _lands?: boolean;
}
type Seen = Map<Node, Map<number, unknown>> & { _gen: number };
/** A hold's landing executions, where its landing differs from both the screen
 * and the base graph (every hold landed). */
interface Landing {
  _plans: Map<Node, Fork>;
  /** The execution each node has in this landing, this evaluation. */
  _now: Map<Node, Node>;
  _runs: Node[];
}

const PENDING = 1,
  FLIGHT = 2,
  /** `kind << 2`: what a probe of that kind said. */
  SAID = 4,
  SAID_FLIGHT = 8,
  LATEST = 16,
  PLAIN = 32,
  PROBE = PENDING | FLIGHT;

/** Whether a window was ever opened. `createOptimistic` alone never does: what
 * is behind this is not in its bundle. */
let windows = false;
/** What the display phase owes a look, by base node: true when what it reads on
 * screen changed. Sources come before readers. */
class Due extends Map<Node, boolean> {
  _at: Node[][] = [];
  _low = 0;
  set(n: Node, changed: boolean): this {
    if (!this.has(n)) this._put(n);
    return super.set(n, changed);
  }
  _put(n: Node): void {
    const h = n._height || 0;
    if (h < this._low) this._low = h;
    (this._at[h] ??= []).push(n);
  }
  /** The next one, out of the list. */
  _next(): Node | null {
    for (; this.size; this._low++)
      for (const q = this._at[this._low]; q?.length; ) {
        const n = q.shift()!;
        if (!this.has(n)) continue;
        if ((n._height || 0) === this._low) return n;
        this._put(n);
      }
    this._at.length = this._low = 0;
    return null;
  }
}
const due = new Due();
/** Nodes whose value, status, hold or fork changed since the display phase last
 * looked. Only what reads them can differ on screen from what it was. */
let touched = new Set<Node>();
let lands1 = false;
/** Holds to judge: something their landing depends on changed since they were. */
const stale = new Set<Transaction>();
/** What changed, whose holds are not looked up yet. */
let moves = new Set<Node>();
/** Every hold is judged: what is off screen changed. */
let anew = false;
const tied = (n: Node): unknown =>
  n._config & (CONFIG_HELD | CONFIG_FORKED | CONFIG_PROBES | CONFIG_DISPLAY | CONFIG_HELD_FRAME) ||
  (n as any)._bounds ||
  waitOf.has(n) ||
  published.has(n);
const mark = (t: Transaction | null | undefined): unknown => t && stale.add(t);
/** Finds the holds `n`'s passes derive from, the screen's and the base graph's,
 * and those of what waits with it. */
function holdsOf(n: Node, seen: Set<Node>): void {
  if (seen.has(n)) return;
  seen.add(n);
  const f = forkOf(n);
  mark(heldBy(n));
  if (f) mark(guessHold(f));
  // A hold waits for what its passes mount.
  for (let c = creator(n); c !== null; c = creator(c)) mark(heldBy(c));
  for (const x of [n, f])
    if (x) {
      const w = waitOf.get(x);
      if (w) for (const o of w._nodes) holdsOf(((o as Fork)._base ?? o) as Node, seen);
      for (let d = x._deps; d; d = d._nextDep) {
        const el = ((d._dep as Fork)._base ?? d._dep) as Node;
        // A held node with one execution is its hold's alone.
        if (!(el._config & CONFIG_FORKED) && el._config & CONFIG_HELD && !waitOf.has(el))
          stale.add(txOf(el)!);
        else if (tied(el)) holdsOf(el, seen);
      }
    }
}
/** Whether the seam has to judge `t`; without it, any. */
function judges(t?: Transaction): boolean {
  if (moves.size) {
    const seen = new Set<Node>(),
      was = moves;
    moves = new Set();
    for (const n of was)
      derive(n, was, r => {
        // What a landing's execution read changed.
        stale.add(worldOf(r)!);
      });
    for (const n of was) holdsOf(n, seen);
  }
  // One an action still runs in is judged when that ends (action.ts).
  if (!t) {
    return true;
  }
  if (anew) {
    for (const u of transactions) stale.add(u);
    anew = false;
  }
  return stale.delete(t);
}
/** The display phase's round, and what its first round next flush looks at. */
let round = 0;
const next = new Set<Node>();
/** Display work waiting on a request: staged or pending nodes and effect runs. */
const waiting = new Set<Wait>();
/** The frame each waiting node is in, and the ones that keep a node's value back. */
const waitOf = new Map<Node, Wait>(),
  backs = new Map<Node, Set<Wait>>();
/** Frames something changed for: only these are put together again. */
const stirred = new Set<Wait>();
function enter(w: Wait): void {
  waiting.add(w);
  for (const n of w._nodes) (waitOf.set(n, w), moves.add(((n as Fork)._base ?? n) as Node));
  for (const n of w._back.keys()) backs.has(n) ? backs.get(n)!.add(w) : backs.set(n, new Set([w]));
}
function leave(w: Wait): void {
  waiting.delete(w);
  stirred.delete(w);
  for (const n of w._nodes)
    if (waitOf.get(n) === w) (waitOf.delete(n), moves.add(((n as Fork)._base ?? n) as Node));
  for (const n of w._back.keys()) {
    const b = backs.get(n)!;
    b.delete(w);
    if (!b.size) backs.delete(n);
  }
}
/** What `n` gives may have changed, or `n` itself. */
function touch(n: Node): void {
  touched.add(n);
  if (waitOf.size) stir(n);
  if (!transactions.length) return;
  if ((n as any)._bounds) anew = true;
  else if (tied(n)) moves.add(n);
}
/** `n` is being disposed: what waited on it is looked at. */
function leaves(n: Node): void {
  if (waitOf.size) stir(n);
  if (transactions.length) holdsOf(n, new Set());
}
function stir(n: Node): void {
  for (const o of [n, forkOf(n)]) {
    const w = o && waitOf.get(o);
    if (w) stirred.add(w);
  }
}
/** Effects whose last run was their fork's: the same value again is no change. */
const handed = new WeakSet<Node>();
/** Base nodes that show ahead of their hold and still wait on a request. */
const published = new Set<Node>();
let staged: Node[] = [];
let runs: Node[] = [];
const guesses: [Node, unknown, Transaction | null, number][] = [];
/** The window the running read is in: `isPending`, `latest`, or both (FLIGHT). */
let mode = 0;
let found = false;

const forkOf = (n: any): Fork | null => (n._config & CONFIG_FORKED ? n._x._fork : null);
/** The hold whose landing the running pass computes. */
let world: Transaction | null = null;
const landings = new Map<Transaction, Landing>();
/** The guesses written under each hold. */
const guessed = new Map<Transaction, Set<Fork>>();
/** Nodes that derive from a guess or a probed held node, this evaluation. */
let reach = new Set<Node>();
/** Base passes still waiting for the answer every hold landed needs, under a
 * landed hold's execution. The last hold's landing shows them. */
const owing = new Set<Node>();
const isDisplay = (c: any): boolean => (c._config & CONFIG_DISPLAY) !== 0;
const newest = (n: Node): any => (n._pendingValue !== NOT_PENDING ? n._pendingValue : n._value);
const quiet = (el: Node): boolean => {
  const s = el._x?._pendingSources;
  return s ? [...s].every(p => p._x?._reask) : !!el._x?._reask;
};

/** Whether the screen shows `el` as pending: its next answer is on its way. */
function pendingNow(el: Node, flight?: unknown): boolean {
  if (GlobalQueue._marked?.(el)) return true;
  // One dropped since: its readers read its base.
  if ((el as Fork)._base && el._flags & REACTIVE_DISPOSED) el = (el as Fork)._base;
  const f = forkOf(el);
  if (f && !(f._config & CONFIG_GUESS)) return pendingNow(f, flight);
  if (el._flags & REACTIVE_DISPOSED) return false;
  if (el._statusFlags & STATUS_PENDING)
    return !(el._statusFlags & STATUS_UNINITIALIZED) && !quiet(el);
  return (
    !flight &&
    el._pendingValue !== NOT_PENDING &&
    (!!(el._config & CONFIG_HELD) || waitOf.has(el)) &&
    !(el._statusFlags & STATUS_UNINITIALIZED) &&
    !el._x?._reask &&
    (isDisplay(el) || !isSame(el, f ? newest(f) : el._value, el._pendingValue))
  );
}

/** What `n` gives now: itself while it has no answer. */
const answer = (n: Node): unknown => (n._statusFlags & STATUS_PENDING ? n : newest(n));
/** The value on screen of `n` where its new one waits in a frame `c` is not in. */
function shown(n: Node, c: Node, latest?: unknown): [unknown, unknown] | undefined {
  const kept = backs.get(n);
  if (kept)
    for (const w of kept) {
      const b = w._back.get(n)!;
      if (w._open || b[0] !== answer(n) || (latest && !w._latest.has(n))) continue;
      let o: Node | null = c;
      for (; o; o = creator(o)) {
        // A landing's execution is in the frame its node is in.
        const m = forkOf((o as Fork)._world ? (o as Fork)._base : o) ?? o,
          g = w._gens.get(m);
        if (moved.has((o as Fork)._base ?? o)) break;
        if (g !== undefined && (g === m._depGen || m._statusFlags & STATUS_PENDING)) break;
      }
      if (o) continue;
      w._outside.add((c as Fork)._base ?? c);
      return b;
    }
}
/** Nodes run again this round for a new guess or proposal: all they read is ahead. */
const moved = new Set<Node>();
function follows(x: Node): boolean {
  const p = windows ? probesOf(x) : null;
  for (let d = x._deps; d; d = d._nextDep) {
    const el = d._dep as Node,
      b = (el as Fork)._base ?? el,
      n = forkOf(b) ?? b,
      w = backs.get(n)?.values().next().value as Wait | undefined;
    if (
      moved.has(b) ||
      (w ? w._back.get(n)![0] !== answer(n) : p && p.get(el)! & LATEST && heldBy(b))
    )
      return true;
  }
  return false;
}
/** `c`'s pass read what the screen shows of `n`, not its new value. */
function behind(c: any, n: Node): void {
  if (c._behind?._gen !== c._depGen) (c._behind = new Set() as any)._gen = c._depGen;
  c._behind.add(n);
}
const isLate = (c: any): boolean => c?._behind && c._behind._gen === c._depGen;
const isBehind = (c: any, n: Node): boolean => c._behind?._gen === c._depGen && c._behind.has(n);

// ---- reads ---------------------------------------------------------------

/** core.ts `read`: display work and the outside read the fork. */
function redirect(el: any, c: Node | null): any {
  if (world) {
    hooks._shown = landingRead(el, c);
    return hooks;
  }
  if (windows && mode) {
    hooks._shown = windowed(el, c);
    return hooks;
  }
  if (windows && c !== null && c._config & CONFIG_PROBES && tracking) {
    const p = probesOf(c);
    if (p?.has(el)) p.set(el, p.get(el)! | PLAIN);
  }
  if (settling && el._fn && !isDisplay(el)) prepareComputed(el, false);
  const f = forkOf(el);
  if (c === null || isDisplay(c)) {
    if (c && !f && lands(el, c)) {
      if (tracking) link(el, c);
      throw new NotReadyError(el);
    }
    const b = c && waiting.size && shown(f ?? el, c);
    if (b) {
      if (tracking) link(f ?? el, c);
      behind(c, f ?? el);
      hooks._shown = b[1];
      return hooks;
    }
    if (f) return f;
    if (c === null ? el._config & CONFIG_PROBES || due.has(el) : late.has(el))
      return demand(el) ?? el;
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
let settling = false;
/** What nobody read until this display phase did: nothing has looked at it. */
const late = new Set<Node>();
/** Whether a probe of kind `k` finds `el` pending on screen. */
const says = (k: number, el: Node): unknown =>
  (k & PENDING && pendingNow(el)) || (k & FLIGHT && pendingNow(el, 1));
function note(c: Node, el: Node, kind: number, plain: boolean): void {
  let p = probesOf(c);
  if (p === null) {
    p = new Map() as Probes;
    p._gen = c._depGen;
    p._got = new Map();
    (c as any)._probes = p;
    touch(c);
    c._config |= CONFIG_PROBES;
  }
  p._got.set(el, newest(el));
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
  const p: Probes | null = c._config & CONFIG_PROBES ? (c as any)._probes : null;
  // A pass that stopped at a request keeps the windows it did not reach.
  return p && (p._gen === c._depGen || (c._x?._blocked && !(c._flags & REACTIVE_RECOMPUTING_DEPS)))
    ? p
    : null;
}

function windowed(el: any, c: Node | null): unknown {
  const kind = mode,
    probe = kind & PROBE,
    tracked = c !== null && tracking,
    display = c === null || isDisplay(c);
  mode = 0;
  const follow = (n: Node): void => {
    if ((n as any)._fn) prepareComputed(n, false);
    if (!tracked) return;
    const plain = linked(c, n);
    link(n, c);
    if ((n as any)._fn) pullComputed(n, c);
    if (c._config & CONFIG_CHILDREN_FORBIDDEN) return;
    note(c, n, kind | (probe && display && pendingNow(n, kind & FLIGHT) ? kind << 2 : 0), plain);
  };
  try {
    follow(el);
    const f = display ? (forkOf(el) ?? (late.has(el) ? demand(el) : null)) : null,
      n = f ?? el,
      b = display && c && waiting.size && kind !== PENDING && shown(n, c, kind & (LATEST | FLIGHT));
    if (f) follow(f);
    if (probe && display) found ||= pendingNow(el, kind & FLIGHT);
    if (b) {
      behind(c, n);
      return b[1];
    }
    if (!display && tracked && forkOf(el) && !due.has(c)) due.set(c, false);
    if (n._config & CONFIG_STAGED_ERROR && !probe) throw n._pendingValue;
    if (n._statusFlags & STATUS_PENDING && n._statusFlags & STATUS_UNINITIALIZED) {
      if (c !== null && !tracking && !spectating && n !== c) link(n, c);
      throw n._x!._error;
    }
    if ((n as any)._fn && n._statusFlags & STATUS_ERROR) throw n._x!._error;
    // The base pass and `latest` see the proposal; a probe on screen sees the screen.
    return n._pendingValue !== NOT_PENDING &&
      (f ||
        n._statusFlags & STATUS_UNINITIALIZED ||
        ((n._config & CONFIG_HELD || globalQueue._running) && !(kind === PENDING && display)))
      ? n._pendingValue
      : n._value;
  } finally {
    mode = kind;
  }
}

export function latest<T>(fn: () => T): T {
  const was = mode;
  windows = true;
  mode = was & PROBE ? FLIGHT : LATEST;
  try {
    return fn();
  } finally {
    mode = was;
  }
}

export function isPending(fn: () => unknown): boolean {
  const was = mode,
    wasFound = found;
  windows = true;
  mode = was & (LATEST | FLIGHT) ? FLIGHT : PENDING;
  found = false;
  try {
    fn();
    return found;
  } catch (e) {
    if (e instanceof NotReadyError && !found && context !== null) throw e;
    return found;
  } finally {
    mode = was;
    found = wasFound;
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
    f._hold = hold &&= resolveTx(hold);
    if (hold) guessed.has(hold) ? guessed.get(hold)!.add(f) : guessed.set(hold, new Set([f]));
    f._asked = q;
    due.delete(n);
    if ((n as any)._fn) f._fn = truth.bind(null, f);
    f._config |= CONFIG_GUESS;
    n._config |= CONFIG_GUESS;
    if (isSame(n, newest(f), v)) continue;
    // The guess is the slot's value at once; its readers may still wait.
    f._pendingValue = v;
    f._statusFlags = 0;
    moved.add(n);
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
/** Whether `n` was created by a pass its hold still keeps. A list's row is not
 * under the list's node, where the hold marks what it built: its effect's first
 * run waits there (F-7). */
const mounting = (n: any): boolean =>
  !!(
    (n._config & CONFIG_HELD_FRAME ||
      (n._type &&
        n._depGen === 1 &&
        creator(n)?._config! & CONFIG_HELD &&
        txOf(creator(n)!)._queues[n._type - 1]?.includes(n))) &&
    (creator(n)?._config! & CONFIG_HELD || (n._config & CONFIG_HELD && hiddenHook?.(n)))
  );

const forkable = (n: Node): boolean =>
  !isDisplay(n) &&
  !(n._flags & REACTIVE_DISPOSED) &&
  // A boundary's output and its `on` have executions as any node (boundaries.ts).
  (!(n._config & CONFIG_REDERIVE) || (n as any)._bounds || (n as any)._arms) &&
  !mounting(n) &&
  (n as any)._type !== EFFECT_TRACKED &&
  !(n as any)._fam;

function fork(n: Node): Fork {
  let f = forkOf(n);
  if (f === null) {
    f = clone(n);
    (ext(n) as any)._fork = f;
    n._config |= CONFIG_FORKED;
    touch(n);
  }
  return f;
}
/** A second execution of `n`, empty. */
function clone(n: Node): Fork {
  const f = {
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
    _bounds: undefined,
    _ends: undefined,
    _probes: undefined,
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
          CONFIG_FORKED |
          CONFIG_AUTO_DISPOSE
        )) |
      CONFIG_DISPLAY
  } as any as Fork;
  f._prevHeap = f;
  if ((n as any)._fn && n._parent) {
    // Beside `n`: it lives as long, in the frame that owns `n`.
    f._prevSibling = n;
    if ((f._nextSibling = n._nextSibling)) n._nextSibling!._prevSibling = f;
    n._nextSibling = f;
  }
  return f;
}

/** What the screen reads for `el` changed: its readers' passes are looked at. */
function differs(el: any): void {
  if (worldOf(el)) return;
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

/** What each node read on screen, while its next pass is not there yet. */
const before = new WeakMap<Node, Set<unknown>>();
/** Effects a hold mounted, shown ahead of it. */
const born = new WeakSet<Node>();
/** Readiness: `c` shows the hold's plain `el` for the first time, opened by what
 * the hold proposes. It has no answer on screen until that hold lands. */
function lands(el: Node, c: Node): boolean {
  if (!heldPlain(el)) return false;
  const b = (c as Fork)._base ?? c,
    was = before.get(b);
  // An effect that has not run yet, but was not mounted by the hold, reads the screen.
  const first =
    b._config & CONFIG_HELD_FRAME ||
    (b._statusFlags & STATUS_UNINITIALIZED && (!(b as any)._type || isDisplay(b) || born.has(b)));
  if (was ? was.has(el) : !first) return false;
  for (let o: Node | null = c; o; o = creator(o)) if (from(o, null, new Set())) return true;
  return false;
}
/** Whether the execution on screen, which a hold replaces, still stands there:
 * nothing it read changed, and its next one reads nothing ahead. */
function kept(n: Node): boolean {
  // One the hold removed has no next execution: its last is the screen's.
  const last = gone.has(n);
  if (!last) {
    if ((n._config & (CONFIG_HELD | CONFIG_HELD_FRAME)) !== CONFIG_HELD) return false;
    if (n._statusFlags & STATUS_UNINITIALIZED) return false;
  }
  const p: any = windows ? probesOf(n) : null;
  for (let d = n._deps; d !== null; d = d._nextDep) {
    // A held pass keeps the links of the one on screen (scheduler.ts `trimStaleDeps`).
    const el = d._dep as Node;
    if (forkOf(el)) return false;
    if (p?.has(el))
      if (
        last
          ? p.get(el) & LATEST && !Object.is(p._got.get(el), newest(el))
          : el._config & CONFIG_HELD || says(p.get(el), el)
      )
        return false;
  }
  return true;
}
/** Whether `n`'s pass is the screen's too. */
function agrees(n: Node): boolean {
  return shares(n, null);
}

/** `n`'s pass is the display's too: it leaves its hold and shows now (D-25). */
function publish(n: Node): void {
  const t = n._config & CONFIG_HELD ? txOf(n) : null,
    type = (n as any)._type;
  let shows = t !== null;
  if (type)
    for (const qs of t ? [t._queues, own] : [own])
      if (remove(qs[type - 1], n)) shows = !!globalQueue._queues[type - 1].push(n);
  // The boundary it told of its error, or to swap, waits on this execution (boundaries.ts).
  const told = (n as any)._tells;
  if (told) {
    due.set(told._output, told._armed || !!due.get(told._output));
    if (told._error && told._error._config & CONFIG_HELD) due.set(told._error, true);
    if (!(n._statusFlags & (STATUS_ERROR | STATUS_PENDING))) (n as any)._tells = null;
  }
  // An error is published by the pass itself: its readers have not been looked at.
  if (!shows) return void (n._statusFlags & STATUS_ERROR && differs(n));
  if (t !== null) {
    remove(t._nodes, n);
    unhold(n);
    stale.add(t);
    if (n._config & CONFIG_HELD_FRAME) born.add(n);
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

/** Nodes on screen until a hold removes them, whose next pass went with it. */
const gone = new WeakSet<Node>();
/** Mounts not looked at until their hold lands. */
const unborn = new Set<Node>();
/** Decides what the screen shows of `n`: its own pass, or its fork's. */
function look(n: Node, changed: boolean): void {
  if (transactions.length) moves.add(n);
  let f = forkOf(n);
  if (n._flags & REACTIVE_DISPOSED) return void (f && drop(f));
  if (isDisplay(n)) {
    if (!changed) return;
    if (waiting.size && follows(n)) moved.add(n);
    return void recompute(n);
  }
  if (f !== null && f._config & CONFIG_GUESS) {
    if (!live(f)) drop(f);
    else {
      // Asked again, the answer only the screen's inputs give shows now; the base
      // graph's is held with it (F-11).
      if (changed && (f._deps !== null || (f._judged && !agrees(n)))) recompute(f);
      return;
    }
    f = null;
  }
  if (changed && waiting.size && (follows(n) || (f && follows(f)))) moved.add(n);
  // A mount is decided with the pass that created it.
  if (mounting(n)) {
    if (changed) unborn.add(n);
    const c = creator(n)!;
    if (!isDisplay(c) && !due.has(c) && agrees(c)) due.set(c, false);
    return;
  }
  const same = !gone.has(n) && (!(n as any)._fn || agrees(n));
  if (!same && published.delete(n)) {
    for (let d = n._deps; d !== null; d = d._nextDep)
      if (d._dep._config & CONFIG_HELD) holdNode(n, txOf(d._dep));
    // Its run is the landing's (`drop`).
    if ((n as any)._type) while (remove(globalQueue._queues[(n as any)._type - 1], n));
  }
  if (same) {
    if (f !== null) drop(f);
    publish(n);
  } else if (f === null && !changed && kept(n)) return;
  else if (forkable(n) && (f === null || (changed && !(f._seen && stands(f, null))))) {
    recompute((f ??= fork(n)));
    // Its boundary waits on the base graph's: this one has its answer.
    if (n._statusFlags & ~f._statusFlags & STATUS_PENDING) catchHook?.(f as any, 0, undefined);
  }
}

/** `f` is not needed any more: its readers read its base. */
function drop(f: Fork): void {
  const n = f._base as any,
    e = f as any,
    same = !(f._statusFlags & (STATUS_PENDING | STATUS_ERROR)) && isSame(n, newest(f), newest(n));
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
      // A value it already applied is spent (the renderer fills it with its
      // nodes): it runs again.
      else if (!n._modified && !(n._flags & (REACTIVE_DIRTY | REACTIVE_IN_HEAP))) recompute(n);
    }
    if (n._modified) globalQueue.enqueue(n._type, n);
  }
  deleteFromHeap(f, dirtyQueue);
  touch(n);
  due.delete(n);
  f._ends?.();
  dispose(f);
}

/** core.ts `recompute`: a base pass that asks what its fork already asked takes
 * the fork's execution, its request and what it created with it (F-9). */
function run(el: any, prev: any): any {
  if (el._config & (CONFIG_FORKED | CONFIG_PROBES | CONFIG_DISPLAY) || waitOf.has(el)) touch(el);
  // What it read of a hold it may not read any more.
  if (transactions.length) {
    if (el._bounds) anew = true;
    let on = tied(el);
    for (let d = el._deps; d !== null && !on; d = d._nextDep) on = tied(d._dep);
    if (on) {
      const n = el._base ?? el;
      if (!moves.has(n)) holdsOf(n, new Set());
      moves.add(n);
    }
  }
  if (el._base) {
    el._from = prev;
    return el._fn(prev);
  }
  if (el._adopts) {
    const p = el._adopts;
    el._adopts = null;
    return adopt(el, p);
  }
  gone.delete(el);
  if (settling && !due.has(el)) late.add(el);
  // Asked again: its own answer judges the guess over it (F-11).
  if (el._config & CONFIG_GUESS && el._flags & REACTIVE_REASK)
    due.set(el, (forkOf(el)!._judged = true));
  const f: any = forkOf(el);
  if (windows && !(el._config & (CONFIG_HELD | CONFIG_STAGED))) {
    // Only what derives from a window can open on a hold's proposal.
    let opened = el._config & CONFIG_PROBES || before.has(el);
    for (let d = el._deps; d !== null && !opened; d = d._nextDep)
      opened = d._dep._config & CONFIG_PROBES || before.has(d._dep);
    if (opened) {
      const deps = new Set<unknown>();
      for (let d = el._deps; d !== null; d = d._nextDep) deps.add(d._dep);
      el._statusFlags & STATUS_UNINITIALIZED ? before.delete(el) : before.set(el, deps);
    }
  }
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
  const p = windows ? probesOf(f) : null,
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
  const p = windows ? probesOf(f) : null,
    mine = subtree(f);
  for (let d = f._deps; d !== null && d._gen === f._depGen; d = d._nextDep) {
    const seen = d._dep as any,
      b = isDisplay(n) ? seen : (seen._base ?? seen),
      k = p?.get(seen);
    if (mine.includes(seen)) continue;
    if (k) {
      const plain = linked(n, b);
      link(b, n);
      note(n, b, k, plain);
    }
    if (!k || k & PLAIN) read(b);
  }
  if (!isDisplay(n)) for (const o of mine) if (o !== f) o._config &= ~CONFIG_DISPLAY;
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
    waitOf.has(f)
  )
    f._void = true;
}

/** GlobalQueue._update: display work waits for the frame's verdict. */
function defer(el: Node): boolean {
  if (!isDisplay(el)) return false;
  deleteFromHeap(el, dirtyQueue);
  // A landing is evaluated by what it read (`stands`).
  if (worldOf(el)) return true;
  due.set((el as Fork)._base ?? el, true);
  return true;
}

/** The hold a frame is in until the display phase has said what it still waits for. */
let frame: Transaction | null = null;
/** Before the frame's verdict: display work is not the frame's. */
function opening(t: Transaction | null): Transaction | null {
  const mine = (n: any): boolean => isDisplay(n) || published.has(n);
  let k = 0;
  for (const n of pendingNodes as Node[]) {
    if (worldOf(n)) {
      commitPendingNode(n);
      continue;
    }
    touch(n);
    n._config & CONFIG_GUESS && answered(n);
    mine(n) ? staged.push(n) : (pendingNodes[k++] = n);
  }
  pendingNodes.length = k;
  for (const q of globalQueue._queues) {
    k = 0;
    for (const n of q)
      if (worldOf(n)) landings.get(worldOf(n)!)?._runs.push(n as Node);
      else mine(n) ? runs.push(n as Node) : (q[k++] = n);
    q.length = k;
  }
  // Whether this frame is complete depends on what a verdict about it puts on
  // screen (D-25, S-58).
  if (t === null && asked()) (t = frame = newTransaction())._open++;
  return t;
}

/** Whether a verdict asks about a request the frame made, which nothing holds. */
function asked(): boolean {
  if (!windows) return false;
  for (const n of pendingNodes as Node[])
    if (n._statusFlags & STATUS_PENDING && !(n._statusFlags & STATUS_UNINITIALIZED) && !quiet(n))
      for (let s = n._subs; s !== null; s = s._nextSub)
        if (probesOf(s._sub)?.get(n)! & PROBE) return true;
  return false;
}

/** The runs of the frame. */
let own: QueueItem[][] = [];

/** After the frame's verdict: the landings and the display phase, until neither
 * has more to do. A landing's executions show with it. */
function display(
  t: Transaction | null,
  queue: QueueItem[][],
  landReady: () => boolean
): QueueItem[][] | null {
  const ready = (): boolean => judges() && landReady();
  if (t) stale.add(resolveTx(t));
  ready();
  let all = phase(t, queue);
  if (frame) {
    const k = resolveTx(frame);
    k._open--;
    stale.add(k);
    frame = null;
  }
  while (ready()) {
    const more = phase(null, queue);
    if (!more) break;
    if (all) for (const i of [0, 1]) all[i].push(...more[i]);
    else all = more;
  }
  return all;
}
function phase(t: Transaction | null, queue: QueueItem[][]): QueueItem[][] | null {
  let out: [QueueItem[], QueueItem[]] | null = null;
  const queues = globalQueue._queues,
    outer = flushTransaction;
  own = queue;
  // A round's commits can change what a probe answers: ask again until it holds.
  for (round = 0; owed(); ) {
    if (++round > 50) throw new Error("display phase does not settle");
    if (dirtyQueue._max >= dirtyQueue._min) {
      schedule();
      break;
    }
    out ??= [[], []];
    globalQueue._queues = out;
    setFlushTransaction(null);
    pendingNodes.push(...new Set(staged));
    staged = [];
    for (const n of runs) out[(n as any)._type - 1].push(n);
    runs = [];
    moved.clear();
    applyGuesses(t);
    settling = true;
    // Sources before readers, forks and bases alike.
    for (;;) {
      runHeap(dirtyQueue, GlobalQueue._update);
      const n = due._next();
      if (n === null) break;
      const changed = due.get(n)!;
      due.delete(n);
      look(n, changed);
      // A frame with its answers shows: what read the screen beside it catches up.
      if (!due.size)
        for (const w of stirred)
          if (!w._open && ![...w._nodes].some(waits) && !w._asks.some(asking)) {
            w._open = true;
            for (const o of w._outside) if (isLate(o) || isLate(forkOf(o))) due.set(o, true);
          }
    }
    settling = false;
    late.clear();
    // A pending display effect opened a transaction; its wait is `waiting`'s.
    const opened = flushTransaction;
    if (opened && !opened._open && !opened._nodes.length)
      transactions.splice(transactions.indexOf(opened), 1);
    settleDisplay(out);
    globalQueue._queues = queues;
    setFlushTransaction(outer);
  }
  own = [];
  for (const n of next) touch(n);
  next.clear();
  return out;
}

/** Collects the display work this seam owes; false when there is none. */
function owed(): boolean {
  if (lands1) {
    lands1 = false;
    for (const n of unborn) if (!mounting(n)) (due.set(n, !!due.get(n)), unborn.delete(n));
  }
  const was = touched;
  touched = new Set();
  for (const n of was) {
    const el = ((n as Fork)._base ?? n) as Node;
    examine(el);
    for (const o of [el, forkOf(el)])
      for (let s = o ? o._subs : null; s !== null; s = s._nextSub) {
        if (waitOf.size) stir(s._sub);
        examine(((s._sub as Fork)._base ?? s._sub) as Node);
      }
  }
  return !!(stirred.size || due.size || guesses.length || staged.length || runs.length);
}
/** Something `n` read may have changed: whether it is owed a look. */
function examine(n: Node): void {
  if (n._flags & REACTIVE_DISPOSED || worldOf(n)) return;
  if (n._config & CONFIG_FORKED || published.has(n)) due.has(n) || due.set(n, false);
  if (!windows) return;
  for (const c of [n, forkOf(n)]) {
    const p = c && !due.get(n) && probesOf(c);
    if (!p) continue;
    for (const [el, k] of p)
      if (isDisplay(c)) {
        if (
          (k & PENDING && pendingNow(el) !== !!(k & SAID)) ||
          (k & FLIGHT && pendingNow(el, 1) !== !!(k & SAID_FLIGHT))
        )
          due.set(n, true);
      } else if (!forkOf(c) && !due.has(c) && forkable(c))
        if (says(k, el)) due.set(c, false);
        // What a hold proposes is looked at once a flush.
        else if (k & LATEST && el._config & CONFIG_HELD) round ? next.add(c) : due.set(c, false);
  }
}

/** Whether no effect reads `n`, through any memos: whether waiting frames meet
 * there. What `n` computes never depends on it. */
function unread(n: any, seen: Set<Node> = new Set()): boolean {
  if (n._type || n._fam || n._statusFlags & STATUS_UNINITIALIZED) return false;
  seen.add(n);
  for (let s = n._subs; s !== null; s = s._nextSub)
    if (!seen.has(s._sub) && !unread(s._sub, seen)) return false;
  return true;
}
const asking = (n: Node): boolean =>
  !!(n._statusFlags & STATUS_PENDING) && !(n._flags & REACTIVE_DISPOSED);
/** Whether `n` waits for a hold to land. */
const awaitsHold = (n: Node): boolean =>
  [...(n._x?._pendingSources ?? [])].some(
    s => !(s._statusFlags & STATUS_PENDING) && !!(s._config & CONFIG_HELD)
  );
/** Whether `n`, not on screen yet, waits only on requests a hold keeps. */
const awaitsHeld = (n: Node): boolean =>
  !!(n._statusFlags & STATUS_UNINITIALIZED) &&
  [...(n._x?._pendingSources ?? [])].every(s => !isDisplay(s));
/** Whether the frame `n` is in waits on it. */
const waits = (n: Node): boolean =>
  (n as any)._type === EFFECT_RENDER &&
  !!(n._statusFlags & STATUS_PENDING) &&
  !(n._flags & REACTIVE_DISPOSED) &&
  !hiddenHook?.(n);
const inFrame = (n: Node): boolean => waitOf.has(n);
/** Calls `add` for each node `within` that shows only together with `n`. */
function near(
  n: Node,
  follow: boolean,
  within: (n: Node) => boolean,
  add: (n: Node) => void,
  held?: (n: Node) => void
): void {
  const p = windows ? probesOf(n) : null,
    both = (b: Node): void => {
      for (const o of [b, forkOf(b)]) if (o && within(o)) add(o);
    };
  // What nothing on screen reads ties nothing together. A pass that threw at a
  // request kept the links it did not reach.
  for (let d = unread((n as Fork)._base ?? n) ? null : n._deps; d; d = d._nextDep) {
    if (d._gen !== n._depGen && !(n._statusFlags & STATUS_PENDING)) break;
    const el = d._dep as Node,
      k = p?.get(el);
    if (isBehind(n, el)) continue;
    if (!k || k & PLAIN) both(el);
    // A window on display work follows it alone; one on a held node is one
    // proposal, or one verdict, for everything on screen that shows it.
    const ahead = k! & (LATEST | PROBE);
    if (ahead && follow && !within(el)) {
      if (k! & LATEST && !isDisplay(el) && el._config & CONFIG_HELD) held?.(el);
      for (let s = el._subs; s !== null; s = s._nextSub)
        if (
          within(s._sub) &&
          (windows ? probesOf(s._sub) : null)?.get(el)! & ahead &&
          !isBehind(s._sub, el)
        )
          add(s._sub);
    }
  }
  // A reader the screen shares with the base graph is linked to `n`'s base.
  for (const o of [n, (n as Fork)._base])
    for (let s = o ? o._subs : null; s !== null; s = s._nextSub)
      if (
        (s._gen === s._sub._depGen || s._sub._statusFlags & STATUS_PENDING) &&
        within(s._sub) &&
        !isBehind(s._sub, n) &&
        !(windows ? probesOf(s._sub) : null)?.has(o)
      )
        add(s._sub);
  // A mount and what it created appear together (F-2).
  for (let c = creator((n as Fork)._base ?? n); c !== null; c = creator(c)) both(c);
  for (const o of subtree(n)) if (o !== n && within(o)) add(o);
}
/** Display work connected to an unanswered request waits for it as one frame
 * (F-1); the rest shows now. */
function settleDisplay(out: [QueueItem[], QueueItem[]]): void {
  const all = new Set<Node>();
  for (const n of pendingNodes.splice(0) as Node[]) if (!(n._flags & REACTIVE_DISPOSED)) all.add(n);
  for (const q of out) for (const n of q as any as Node[]) (n as any)._fn && all.add(n);
  // The frames something changed for are put together again, with those that
  // touch them. Until here a probe answered by the last round's wait.
  const was: Wait[] = [],
    again = (w: Wait): void => {
      leave(w);
      was.push(w);
      for (const n of w._nodes) if (!(n._flags & REACTIVE_DISPOSED)) all.add(n);
      for (const n of w._runs) out[(n as any)._type - 1].push(n as any);
    };
  stirred.forEach(again);
  for (const n of all)
    if (n._config & CONFIG_HELD) all.delete(n);
    else if (waiting.size)
      near(n, true, inFrame, o => {
        const w = waitOf.get(o);
        w && again(w);
      });
  for (let i = 0; i < 2; i++) out[i] = [...new Set(out[i])];
  const queued = [...out[0], ...out[1]].filter(n => (n as any)._fn) as any as Node[];
  const taken = new Set<Node>(),
    waited = new Set(was.flatMap(w => [...w._nodes])),
    made: Wait[] = [],
    within = (o: Node): boolean => all.has(o);
  const asked = was.flatMap(w => w._asks);
  for (const seed of all) {
    if (taken.has(seed) || !(waits(seed) || (asked.includes(seed) && asking(seed)))) continue;
    // Content that waits on the hold's own request shows with the hold: only it
    // stays behind, not what reads ahead beside it (D-25).
    const hold = awaitsHeld(seed);
    const nodes = new Set<Node>([seed]),
      back: Wait["_back"] = new Map(),
      latest = new Set<Node>(),
      keep = (n: Node, v: unknown): void => {
        for (const w of was) if (w._back.has(n)) v = w._back.get(n)![1];
        if (!(n as any)._type && !(n._statusFlags & STATUS_UNINITIALIZED))
          back.set(n, [answer(n), v]);
      };
    for (const n of nodes)
      near(
        n,
        !hold,
        within,
        o => nodes.add(o),
        el => keep(el, el._value)
      );
    for (const n of nodes) (taken.add(n), keep(n, n._value));
    // What the requests themselves read through `latest`.
    const asks = new Set([...nodes].filter(n => n._x?._pendingSources?.has(n)));
    for (const n of asks)
      for (let d = n._deps; d !== null && d._gen === n._depGen; d = d._nextDep)
        if ((windows ? probesOf(n) : null)?.get(d._dep as Node)! & LATEST)
          latest.add(d._dep as Node);
        else if (nodes.has(d._dep as Node)) asks.add(d._dep as Node);
    // Reads from outside see the newest; the screen shows it with the rest.
    for (const n of nodes)
      if (isDisplay(n) && !(n as any)._type && n._pendingValue !== NOT_PENDING)
        n._value = n._pendingValue;
    const w: Wait = {
      _nodes: nodes,
      _runs: queued.filter(n => nodes.has(n)),
      _gens: new Map([...nodes].map(n => [n, n._depGen])),
      _back: back,
      _latest: latest,
      _lands: [...nodes].every(n => !waits(n) || awaitsHold(n)),
      _asks: asked.filter(n => nodes.has(n) && asking(n)),
      _outside: new Set(
        was.flatMap(w => [...w._outside]).filter(o => isLate(o) || isLate(forkOf(o)))
      )
    };
    made.push(w);
    enter(w);
  }
  // A reader that waits beside an input that shows now shows that one, over what
  // the screen has of the rest.
  for (const w of made)
    for (const e of w._nodes)
      if (isDisplay(e) && waits(e) && !(e._statusFlags & STATUS_UNINITIALIZED) && early(e, w)) {
        w._asks.push(...[...(e._x!._pendingSources ?? [])].filter(n => w._nodes.has(n)));
        for (const s of [w._nodes, w._gens, taken, waitOf]) s.delete(e);
        remove(w._runs, e);
        recompute(e);
      }
  for (const n of all) {
    if (taken.has(n) !== waited.has(n)) touched.add((n as Fork)._base ?? n);
    if (taken.has(n)) continue;
    published.delete(n);
    commitPendingNode(n);
  }
  for (const q of out) {
    const keep = q.filter(n => !taken.has(n as any));
    q.length = 0;
    q.push(...keep);
  }
}

/** Whether `e` reads something that changes on screen now, beside `w`. */
function early(e: Node, w: Wait): boolean {
  // A pass stops at the first request it waits on: its other reads are the base's.
  for (const x of [e, (e as Fork)._base]) {
    const p = windows && x && x._config & CONFIG_PROBES ? ((x as any)._probes as Probes) : null;
    for (let d = x ? x._deps : null; d !== null; d = d._nextDep) {
      const b = ((d._dep as Fork)._base ?? d._dep) as Node,
        n = forkOf(b) ?? b;
      if (w._nodes.has(n)) {
        if ((p?.get(b) ?? 0) & LATEST && !w._latest.has(n) && !(n as any)._type) return true;
      } else if (n._pendingValue !== NOT_PENDING && !heldBy(n) && !waitOf.has(n)) return true;
    }
  }
  return false;
}
/** F-6: a hold waits for what the screen derives ahead from it. */
function blocksHold(t: Transaction): boolean {
  if (!judges(t)) {
    process.stderr.write("SKIPPED\n");
    if (!holds(t) && !blockedBy(t._nodes, t))
      process.stderr.write(
        "MISS nodes=" +
          t._nodes.length +
          " " +
          ((globalThis as any).expect?.getState?.().testPath || "").split("/").pop() +
          " " +
          ((globalThis as any).expect?.getState?.().currentTestName || "") +
          "\n"
      );
    return true;
  }
  return holds(t);
}
function holds(t: Transaction): boolean {
  const mine = deriving(t);
  if (landingBlocks(t, mine)) return true;
  const seen = new Set<Node>(),
    on = (n: Node) => !(n._flags & REACTIVE_DISPOSED) && from(n, t, seen),
    frames = new Set<Wait>();
  for (const n of mine) {
    // A new question under another hold's guess waits for that hold (D-34).
    // A refresh asks the same one again (F-9).
    const f = forkOf(n),
      h =
        f &&
        f._config & CONFIG_GUESS &&
        heldBy(n) === t &&
        n._x!._q > f._asked! &&
        !quiet(n) &&
        guessHold(f);
    if (h && h !== t) return true;
    for (const x of [n, f]) x && waitOf.has(x) && frames.add(waitOf.get(x)!);
  }
  return (
    [...frames].some(w => !w._lands && [...w._nodes].some(on)) ||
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
  const p = windows ? probesOf(n) : null;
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
    // What the screen has already is not applied again.
    if ((node._prevValue = n._prevValue) !== undefined) handed.add(node);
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
  const f: any = forkOf(node);
  if (f && (f._ran || (f._seen && f._modified && !waitOf.has(f)))) return true;
  return (
    handed.delete(node) &&
    !(node._statusFlags & STATUS_ERROR) &&
    Object.is(node._value, node._prevValue) &&
    !(node._modified = false)
  );
}

// ---- one execution per landing -------------------------------------------

/** The hold a display node's execution belongs to; null for the screen's. */
function worldOf(n: any): Transaction | null {
  if (!landings.size || !isDisplay(n)) return null;
  while (n && !n._base) n = creator(n);
  return n && n._world ? resolveTx(n._world) : null;
}
/** Runs `fn` for `w`'s landing, or for the base graph (null). */
function within<T>(w: Transaction | null, fn: () => T): T {
  const was = world,
    m = mode;
  world = w;
  mode = 0;
  try {
    return fn();
  } finally {
    world = was;
    mode = m;
  }
}
const guessHold = (f: Fork): Transaction | null => (f._hold && liveTx(f._hold)) || null;
const heldBy = (n: Node): Transaction | null =>
  n._config & CONFIG_HELD ? (txOf(n) ?? null) : null;

/** The execution of `el` that `w`'s landing shows (null: the screen now). */
function cell(w: Transaction | null, el: Node): Node {
  const f = forkOf(el);
  if (w === null) return f ?? (late.has(el) ? demand(el) : null) ?? el;
  if (worldOf(el)) return (renew(w, el), el);
  // A guess goes with its hold unless its answer is in another one (F-11).
  if (f && f._config & CONFIG_GUESS) return guessHold(f) === w && (heldBy(el) ?? w) === w ? el : f;
  return (el as any)._fn && (f || reach.has(el)) ? exec(w, el) : el;
}
/** What a read of kind `k` of `el` gives there. A node: it has no answer yet. */
function view(w: Transaction | null, el: Node, k: number, c?: Node): unknown {
  const n = cell(w, el),
    h = n === el && !isDisplay(el) ? heldBy(el) : null,
    b = c && k & (PLAIN | LATEST) && waiting.size && h !== w && shown(n, c, k & LATEST);
  if (b) {
    if (w === null && !isDisplay(c!)) behind(c, n);
    return b[1];
  }
  if (w === null && k === PLAIN && c && n === el && lands(el, c)) return el;
  if (k & PROBE) {
    if (w === null || n === forkOf(el)) return pendingNow(el, k & FLIGHT);
    return n === el && !forkOf(el) && h !== w && pendingNow(el, k & FLIGHT);
  }
  if (k === PLAIN && h && h !== w && !(el._statusFlags & STATUS_UNINITIALIZED)) return el._value;
  if (n._statusFlags & STATUS_ERROR) return n._x!._error;
  if (n._statusFlags & STATUS_PENDING && (k === PLAIN || n._statusFlags & STATUS_UNINITIALIZED))
    return n;
  return newest(n);
}
const alike = (el: Node, a: unknown, b: unknown): boolean =>
  a === b ||
  !((a as any)?._subs !== undefined || (b as any)?._subs !== undefined || !isSame(el, b, a));

/** Whether what a landing's pass read is what `w` (null: the screen) gives. */
function stands(p: Fork, w: Transaction | null): boolean {
  if (p._seen!._gen !== p._depGen) return false;
  for (const [el, kinds] of p._seen!)
    for (const [k, v] of kinds) if (!alike(el, view(w, el, k, p), v)) return false;
  return true;
}
/** Whether `x`, the screen's or the base graph's execution, is `w`'s too. */
function shares(x: Node, w: Transaction | null): boolean {
  const p = windows ? probesOf(x) : null,
    screen = isDisplay(x),
    mine = subtree(x),
    held: any = !screen && forkOf(x),
    rest: Node[] = [],
    b = (x as any)._bounds;
  // A swap stands with the execution that asked for it (D-17).
  if (b?._armed && b._asked) return !(b._asked._config & CONFIG_HELD) || shares(b._asked, w);
  // What a boundary's output waits on: its readers, as this execution has them.
  if (held?._bounds) {
    const s = held._bounds;
    let waits = false;
    for (const r of s._readers.keys())
      if (r._statusFlags & (STATUS_PENDING | STATUS_ERROR) && !(r._flags & REACTIVE_DISPOSED)) {
        waits = true;
        if (isDisplay(r) && (!r._base || forkOf(r._base) === r)) return false;
      }
    if (!waits && s._of._fallback)
      for (const r of s._of._readers.keys()) if (forkOf(r)) return false;
  }
  for (let d = x._deps; d !== null && d._gen === x._depGen; d = d._nextDep) {
    const el = ((d._dep as Fork)._base ?? d._dep) as Node,
      kinds = p?.get(d._dep as Node) ?? PLAIN;
    if (mine.includes(el)) {
      if (!shares(el, w)) {
        // One of its own that differs there has an execution there, as any node.
        if (screen || kinds !== PLAIN || (w === null && !(settling && forkable(el)))) return false;
        rest.push(el);
      }
      continue;
    }
    for (const k of windows ? [PENDING, FLIGHT, LATEST, PLAIN] : [PLAIN])
      if (kinds & k) {
        const then = screen
          ? view(null, el, k, x)
          : k & PROBE
            ? false
            : k === PLAIN && heldBy(el)?._reruns.includes(x)
              ? el._value
              : el._statusFlags & STATUS_ERROR
                ? el._x!._error
                : el._statusFlags & STATUS_PENDING &&
                    (k === PLAIN || el._statusFlags & STATUS_UNINITIALIZED)
                  ? el
                  : newest(el);
        if (!alike(el, view(w, el, k, screen || w === null ? x : undefined), then)) return false;
      }
  }
  return rest.every(el => {
    if (w === null && !forkOf(el)) demand(el);
    return alike(el, view(w, el, PLAIN), newest(el));
  });
}

const onScreenNow = (n: Node): unknown => {
  const f = forkOf(n);
  return f ? newest(f) : heldBy(n) ? n._value : newest(n);
};
/** `n`'s execution in `w`'s landing: the screen's or the base graph's where they
 * read the same, else one of its own, kept while what it read stands. */
function exec(w: Transaction, n: Node): Node {
  const l = landings.get(w)!;
  let x = l._now.get(n);
  if (x) return x;
  const f = forkOf(n),
    p = l._plans.get(n);
  if (isDisplay(n) ? shares(n, w) : f && shares(f, w)) x = f ?? n;
  else if (
    p &&
    !(p._flags & REACTIVE_DISPOSED) &&
    Object.is(p._from, onScreenNow(n)) &&
    renew(w, p)
  )
    x = p;
  else if (!isDisplay(n) && shares(n, w)) x = n;
  else {
    x = p && !(p._flags & REACTIVE_DISPOSED) ? p : clone(n);
    (x as Fork)._world = w;
    l._plans.set(n, x as Fork);
    x._value = onScreenNow(n);
    l._now.set(n, x);
    pass(w, x);
  }
  l._now.set(n, x);
  return x;
}
/** Brings a landing's node and what it created up to date; false when its own
 * inputs changed and it has to run again (its creator's call). */
function renew(w: Transaction, n: Node): boolean {
  const l = landings.get(w)!,
    own = !(n as Fork)._base;
  if (l._now.has(n)) return true;
  l._now.set(n, n);
  if ((n as Fork)._seen && !stands(n as Fork, w)) {
    if (!own) return (l._now.delete(n), false);
    pass(w, n);
  }
  for (const o of subtree(n)) if (o !== n) renew(w, o);
  return own || stands(n as Fork, w) || (l._now.delete(n), false);
}
function pass(w: Transaction, n: Node): void {
  const queues = globalQueue._queues,
    outer = flushTransaction,
    mark = pendingNodes.length,
    l = landings.get(w)!;
  globalQueue._queues = [[], []];
  setFlushTransaction(null);
  try {
    within(w, () => recompute(n));
    for (const o of pendingNodes.splice(mark) as Node[])
      worldOf(o) || o === n ? commitPendingNode(o) : pendingNodes.push(o);
    l._runs.push(...(globalQueue._queues.flat() as any[]));
    // It read nothing.
    if ((n as Fork)._seen?._gen !== n._depGen)
      ((n as Fork)._seen = new Map() as Seen)._gen = n._depGen;
  } finally {
    const t = flushTransaction;
    if (t && !t._open && !t._nodes.length) transactions.splice(transactions.indexOf(t), 1);
    globalQueue._queues = queues;
    setFlushTransaction(outer);
  }
}

/** What `c`'s running pass has read of `el`. */
function seenBy(c: Node, el: Node): Map<number, unknown> {
  let seen = (c as Fork)._seen;
  if (!seen || seen._gen !== c._depGen) {
    seen = (c as Fork)._seen = new Map() as Seen;
    seen._gen = c._depGen;
  }
  let kinds = seen.get(el);
  if (!kinds) seen.set(el, (kinds = new Map()));
  return kinds;
}
/** core.ts `read`, in a landing's pass. */
function landingRead(el: any, c: Node | null): unknown {
  const w = world!,
    k = windows ? mode || PLAIN : PLAIN,
    probe = windows && k & PROBE,
    // Under a probe, what it gives is a plain read's, or `latest`'s.
    value = !windows || k === PENDING ? PLAIN : k === FLIGHT ? LATEST : k,
    tracked = c !== null && tracking;
  let n!: Node, v: unknown;
  within(null, () => {
    if (el._fn && !worldOf(el)) prepareComputed(el, false);
    else if (el._fn) within(w, () => prepareComputed(el, false));
    if (el._base) el = el._base;
    n = cell(w, el);
    v = view(w, el, value, c ?? undefined);
  });
  if (c !== null) {
    const kinds = seenBy(c, el);
    if (probe) {
      const said = within(null, () => view(w, el, k));
      kinds.set(k, said);
      found ||= !!said;
      if (tracked) {
        const plain = linked(c, el);
        link(el, c);
        note(c, el, k | (said ? k << 2 : 0), plain);
      }
    } else kinds.set(k, v);
    if (tracked) {
      const plain = linked(c, n);
      link(n, c);
      if (n._height >= c._height) c._height = n._height + 1;
      if (windows) {
        const p = probesOf(c);
        if (k !== PLAIN) note(c, n, k, plain);
        else if (p?.has(n)) p.set(n, p.get(n)! | PLAIN);
      }
    }
  }
  if (n._statusFlags & STATUS_ERROR && v === n._x!._error) throw v;
  if (v === n && n._statusFlags & STATUS_PENDING) {
    if (probe && !(n._statusFlags & STATUS_UNINITIALIZED)) return n._value;
    throw n._x!._error;
  }
  return v;
}

/** Whether `e` is part of the frame `w` lands: on screen then, or mounted by it. */
function shownIn(w: Transaction, e: Node): boolean {
  if (e._flags & REACTIVE_DISPOSED || !onScreen(e, w)) return false;
  const h = heldBy(e);
  if (h && h !== w && (e._config & CONFIG_HELD_FRAME || e._statusFlags & STATUS_UNINITIALIZED))
    return false;
  for (let c = creator(e); c !== null; c = creator(c)) {
    const b = (c as Fork)._base ?? c;
    if ((forkOf(b) || reach.has(b)) && exec(w, b) !== c) return false;
  }
  return true;
}

/** Adds what derives from `n` to `out`. */
function derive(n: Node, out: Set<Node>, there?: (r: Node) => void): void {
  for (const o of [n, forkOf(n)])
    for (let s = o ? o._subs : null; s !== null; s = s._nextSub) {
      const r = s._sub as Fork;
      if (s._gen === r._depGen || r._statusFlags & STATUS_PENDING)
        if (!worldOf(r)) out.add(r._base ?? r);
        else if (there) there(r);
    }
}
/** Computes `w`'s landing where it differs from the screen and from every hold
 * landed; true while it waits on an answer. */
function landingBlocks(w: Transaction, mine: Set<Node>): boolean {
  for (const n of owing)
    if (n._flags & REACTIVE_DISPOSED || !(n._statusFlags & STATUS_PENDING) || !forkOf(n))
      owing.delete(n);
  let l = landings.get(w);
  if (!owing.size && !beside(w, mine)) {
    if (l) discard(w, l);
    return false;
  }
  if (!l) landings.set(w, (l = { _plans: new Map(), _now: new Map(), _runs: [] }));
  l._now = new Map();
  reach = new Set(owing);
  // Only what derives from this hold can land otherwise than it stands.
  for (const n of mine)
    for (const x of [n, forkOf(n)]) {
      const p = x && (windows ? probesOf(x) : null);
      for (let d = x && x._deps; d && !reach.has(n); d = d._nextDep) {
        const el = ((d._dep as Fork)._base ?? d._dep) as Node;
        if (forkOf(el) || (p && p.get(d._dep as Node)! & PROBE && heldBy(el))) reach.add(n);
      }
    }
  for (const n of reach) derive(n, reach);
  let blocks = false;
  const effects = [...reach].filter(e => (e as any)._type === EFFECT_RENDER);
  effects.sort((a, b) => a._height - b._height);
  for (const e of effects) {
    if (!shownIn(w, e)) continue;
    const x = exec(w, e);
    if (x._statusFlags & STATUS_PENDING && x !== (forkOf(e) ?? (heldBy(e) === w ? null : e)))
      blocks = true;
  }
  const used = new Set(l._now.values());
  for (const [n, p] of l._plans)
    if (!used.has(p)) {
      l._plans.delete(n);
      dispose(p);
    } else
      for (const o of subtree(p))
        if (
          (o as any)._type === EFFECT_RENDER &&
          o._statusFlags & STATUS_PENDING &&
          !hiddenHook?.(o) &&
          (o !== p || shownIn(w, n))
        )
          blocks = true;
  reach = new Set();
  return blocks;
}
function discard(w: Transaction, l: Landing): void {
  landings.delete(w);
  for (const p of l._plans.values()) dispose(p);
}
/** Merged holds have one landing. */
function merged(t: Transaction, r: Transaction): void {
  stale.delete(t);
  stale.add(r);
  for (const f of guessed.get(t) ?? [])
    guessed.has(r) ? guessed.get(r)!.add(f) : guessed.set(r, new Set([f]));
  guessed.delete(t);
  const l = landings.get(t),
    into = landings.get(r);
  if (!l) return;
  landings.delete(t);
  if (!into) return void landings.set(r, l);
  for (const [n, p] of l._plans)
    if (into._plans.has(n)) dispose(p);
    else {
      p._world = r;
      into._plans.set(n, p);
    }
  into._runs.push(...l._runs);
}
/** What derives from what `w` keeps or guesses. */
function deriving(w: Transaction): Set<Node> {
  const mine = new Set<Node>();
  for (const n of w._nodes as Node[]) mine.add(((n as Fork)._base ?? n) as Node);
  for (const f of guessed.get(w) ?? [])
    if (forkOf(f._base) === f && guessHold(f) === w && !(f._base._flags & REACTIVE_DISPOSED))
      mine.add(f._base);
  for (const n of mine) derive(n, mine);
  return mine;
}
/** Whether what derives from `w` reads another hold's guess, or a verdict about
 * another hold: else its landing is what the base graph has. */
function beside(w: Transaction, mine: Set<Node>): boolean {
  const seen = new Set<Node>(mine);
  for (const n of seen)
    for (const x of [n, forkOf(n)]) {
      if (!x) continue;
      const h = x._config & CONFIG_GUESS && x === forkOf(n) && guessHold(x as Fork);
      if (h && h !== w) return true;
      const p = windows ? probesOf(x) : null;
      for (let d = x._deps; d; d = d._nextDep) {
        const el = ((d._dep as Fork)._base ?? d._dep) as Node;
        if (p && p.get(d._dep as Node)! & PROBE) {
          const o = heldBy(el);
          if (o && o !== w) return true;
        }
        seen.add(el);
      }
    }
  return false;
}
/** A base pass `t` waits on is judged by its execution in `t`'s landing. */
const planned = (n: Node, t: Transaction | null): boolean => {
  // A landing's pass reports to nobody: the hold judges it (`landingBlocks`).
  if (t === null) return !!worldOf(n) || world !== null;
  const x = landings.get(t)?._now.get(n);
  return !!x && x !== n;
};
/** `w` lands: its executions are the screen's. */
function landed(w: Transaction): void {
  for (const n of w._nodes as Node[]) touch(n);
  for (const n of deriving(w)) moves.add(n);
  for (const f of guessed.get(w) ?? []) touch(f._base);
  guessed.delete(w);
  stale.delete(w);
  lands1 = true;
  const l = landings.get(w);
  if (!l) return;
  landings.delete(w);
  for (const [n, p] of l._plans) {
    p._world = null;
    const fb = (p as any)._bounds?._fb;
    if (fb && fb._base === fb) fb._world = null;
    if (isDisplay(n)) {
      (n as any)._adopts = p;
      due.set(n, true);
      continue;
    }
    const old: any = forkOf(n);
    (ext(n) as any)._fork = p;
    n._config |= CONFIG_FORKED;
    if (old) {
      if (old._ran) {
        p._ran = true;
        p._cleanup = old._cleanup;
        (p as any)._prevValue = old._prevValue;
        old._cleanup = undefined;
      }
      move(old, p);
      deleteFromHeap(old, dirtyQueue);
      dispose(old);
    }
    if (n._statusFlags & STATUS_PENDING) owing.add(n);
    differs(n);
    due.set(n, false);
    touch(n);
    if ((p as any)._type && (p as any)._modified) runs.push(p);
  }
  for (const n of l._runs) if (!(n._flags & REACTIVE_DISPOSED) && !runs.includes(n)) runs.push(n);
}
/** `a`'s readers read `b`. */
function move(a: any, b: any): void {
  for (let s = a._subs; s !== null; ) {
    const next = s._nextSub;
    s._dep = b;
    s._nextSub = null;
    s._prevSub = b._subsTail;
    if (b._subsTail === null) b._subs = s;
    else b._subsTail._nextSub = s;
    b._subsTail = s;
    s = next;
  }
  a._subs = a._subsTail = null;
}

/** The unready nodes under `owner`, as the screen has them. */
function unready(owner: any, fn: (n: Node) => void): void {
  for (let c = owner._firstChild; c; c = c._nextSibling) {
    if (c._fn && !c._base) {
      const n = forkOf(c) ?? c;
      if (n._statusFlags & STATUS_PENDING && (n !== c || !(c._config & CONFIG_HELD))) fn(n);
    }
    unready(c, fn);
  }
}
const hooks: AheadHooks & { shown?: unknown } = {
  _planned: planned,
  _landed: landed,
  _beside: isDisplay,
  _shared: n => !forkOf(n),
  _screen: n => forkOf(n) ?? n,
  _execution(n, by, make) {
    const w = worldOf(by);
    if (by._base === n) return by;
    if (w !== null) return landings.get(w)?._now.get(n) ?? forkOf(n) ?? n;
    const f = forkOf(n);
    if (f || !make) return f ?? n;
    due.set(n, true);
    return fork(n);
  },
  _cell(n, by) {
    const w = worldOf(by);
    if (w !== null) seenBy(by, n).set(PLAIN, view(w, n, PLAIN, by));
    return cell(w, n);
  },
  _take(o) {
    const s = !isDisplay(o) && (forkOf(o) as any)?._bounds,
      n = s && s._fallback && s._fb;
    if (!n || !agrees(n) || (s._error && newest(s._error) !== newest(s._of._error))) return null;
    for (const c of subtree(n)) c._config &= ~CONFIG_DISPLAY;
    n._base = undefined;
    return n;
  },
  _adopt(n, by) {
    n._config |= CONFIG_DISPLAY;
    (n as Fork)._base = n;
    (n as Fork)._world = worldOf(by);
  },
  _pending: unready,
  _landing: n => worldOf(n) !== null,
  _gone(n) {
    gone.add(n);
    due.has(n) || due.set(n, false);
  },
  _redirect: redirect,
  _defer: defer,
  _opening: opening,
  _touch: n => void touch(n as Node),
  _leaves: n => leaves(n as Node),
  _judge: t => void stale.add(t),
  _display: display,
  _blocksHold: blocksHold,
  _merged: merged,
  _withheld: withheld,
  _window: (c, el, status) => {
    const k = (windows ? probesOf(c) : null)?.get(el as Node);
    if (!k) return false;
    touch(el as Node);
    return (
      !(k & PLAIN) &&
      (status === STATUS_PENDING
        ? !((el as Node)._statusFlags & STATUS_UNINITIALIZED)
        : !(k & LATEST))
    );
  },
  _run: run,
  _differs: differs,
  _parked: n => isDisplay(n) || staged.includes(n) || waitOf.has(n)
};
installAheadHooks(hooks);
