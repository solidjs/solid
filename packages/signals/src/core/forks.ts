import {
  CONFIG_AUTO_DISPOSE,
  CONFIG_CHILDREN_FORBIDDEN,
  CONFIG_DISPLAY,
  CONFIG_FORKED,
  CONFIG_GUESS,
  CONFIG_HELD,
  CONFIG_HELD_FRAME,
  CONFIG_INPUTS_PUBLISHED,
  CONFIG_OPENED,
  CONFIG_PROBES,
  CONFIG_REDERIVE,
  CONFIG_STAGED,
  CONFIG_STAGED_ERROR,
  CONFIG_WATCHED,
  EFFECT_RENDER,
  EFFECT_TRACKED,
  NOT_PENDING,
  REACTIVE_DIRTY,
  REACTIVE_DISPOSED,
  REACTIVE_FRAME_READ,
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
  runWithOwner,
  setSignal,
  prepareComputed,
  pullComputed,
  recompute,
  stagedRead,
  spectating,
  tracking
} from "./core.js";
import { deleteFromHeap, enqueueSub, runHeap } from "./heap.js";
import { NotReadyError } from "./error.js";
import { isThenable } from "./async.js";
import { link } from "./graph.js";
import { dispose, disposeChildren } from "./owner.js";
import {
  commitPendingNode,
  dirtyQueue,
  flushTransaction,
  globalQueue,
  GlobalQueue,
  catchHook,
  clock,
  hiddenHook,
  holdNode,
  unhold,
  installAheadHooks,
  joinFuture,
  lists,
  merge,
  newTransaction,
  nextQuestion,
  onScreen,
  pendingNodes,
  question,
  queuePendingNode,
  resolveTx,
  schedule,
  staleReader,
  setFlushTransaction,
  transactions,
  txOf,
  liveTx,
  type AheadHooks,
  type ListEngine,
  type QueueItem,
  type Transaction
} from "./scheduler.js";
import type { Rows } from "./rows.js";
import type { Computed, Owner, Signal } from "./types.js";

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
export type Fork = Node;
/** What the engine keeps about a node, or about an execution beside it. Apart,
 * so that both have the fields of any node: with more kinds of object than a few,
 * V8 reads every node slower, those no fork is near included. */
export interface Side {
  /** The node this is an execution of. */
  _base?: Node;
  _fork: Fork | null;
  _hold?: Transaction | null;
  _ran?: boolean;
  /** `prev` of its last pass; itself: it has not run. */
  _from?: unknown;
  _asked?: number;
  /** Its node was asked again. */
  _judged?: boolean;
  _void?: boolean;
  /** The hold whose landing this execution is; null once it is on screen. */
  _world?: Transaction | null;
  /** What its last pass read. */
  _seen?: Seen;
  /** What its last pass read as the screen has it, not its new value. */
  _behind?: Set<Node> & { _gen: number };
  /** The landing's execution it takes over. */
  _adopts?: Fork | null;
  /** Its arrangement of a list's rows. */
  _list?: Rows;
  /** The list a slot signal is of, and the execution this value of it is of. */
  _by?: Node;
  _maker?: Node;
  _slots?: Set<Node>;
  /** It is what the screen has of its node; of a list, the arrangement it has. */
  _shows?: true | Rows;
  /** Its node's last pass took what it created, which is still under it. */
  _lent?: boolean;
}
/** Display work waiting as one frame. The screen keeps what it showed: a reader
 * outside it gets that until the frame shows, and runs again then. */
interface Wait {
  /** Its members, and the pass each was in. */
  _nodes: Map<Node, number>;
  _runs: Node[];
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
/** What a pass read: by node, the kinds of read and, by kind, what each gave. A
 * base pass records the windows it opened, a display pass every read. */
type Seen = Map<Node, [kinds: number, ...unknown[]]> & { _gen: number };
/** A hold's landing executions, where its landing differs from both the screen
 * and the base graph (every hold landed). */
interface Landing {
  _plans: Map<Node, Fork>;
  /** The execution each node has in this landing, this evaluation. */
  _now: Map<Node, Node>;
  _runs: Node[];
}

// Also the places in a `Seen` entry: the common one is next to the kinds.
const PLAIN = 1,
  PENDING = 2,
  FLIGHT = 4,
  LATEST = 8,
  PROBE = PENDING | FLIGHT,
  WINDOW = PROBE | LATEST;

/** Whether a window was ever opened. `createOptimistic` alone never does: what
 * is behind this is not in its bundle. */
let windows = false;
/** Whether anything was ever guessed: the same, for a bundle without `createOptimistic`. */
let guessing = false;
/** What the display phase owes a look, by base node: true when what it reads on
 * screen changed. Sources come before readers. */
const depth = (n: Node): number => ((n as any)._fn ? n._height + 1 : 0);
class Due extends Map<Node, boolean> {
  _at: Node[][] = [];
  _low = 0;
  /** How far the list at `_low` is taken. */
  _i = 0;
  set(n: Node, changed: boolean): this {
    if (!this.has(n)) this._put(n);
    return super.set(n, changed);
  }
  _put(n: Node): void {
    const h = depth(n);
    if (h < this._low) {
      this._at[this._low]?.splice(0, this._i);
      this._low = h;
      this._i = 0;
    }
    (this._at[h] ??= []).push(n);
  }
  /** The next one, out of the list. */
  _next(): Node | null {
    for (; this.size; this._low++, this._i = 0) {
      const q = this._at[this._low] ?? [];
      while (this._i < q.length) {
        const n = q[this._i++];
        if (!this.has(n)) continue;
        if (depth(n) === this._low) return n;
        this._put(n);
      }
      q.length = 0;
    }
    this._at.length = this._low = this._i = 0;
    return null;
  }
}
const due = new Due();
/** `n` is owed a look. */
const owe = (n: Node): void => {
  if (!due.has(n)) due.set(n, false);
};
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
/** Whether there is a hold to find: one an action runs in is judged when that
 * ends (action.ts), whatever changes until then. */
const seeks = (): boolean => !anew && transactions.some(sought);
const sought = (t: Transaction): boolean => !t._open && !stale.has(t);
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
      if (w) for (const o of w._nodes.keys()) holdsOf(basis(o), seen);
      for (let d = x._deps; d; d = d._nextDep) {
        const el = basis(d._dep);
        // A held node with one execution is its hold's alone.
        if (!(el._config & CONFIG_FORKED) && el._config & CONFIG_HELD && !waitOf.has(el))
          stale.add(txOf(el)!);
        else if (tied(el)) holdsOf(el, seen);
      }
    }
}
/** Whether the seam has to judge `t`; without it, any. */
function judges(t?: Transaction): boolean {
  if (!seeks()) moves.clear();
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
    for (const u of stale) if (u._open) stale.delete(u);
    return anew || stale.size > 0;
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
/** Adds `v` to the set `m` has for `k`. */
function into<K, V>(m: Map<K, Set<V>>, k: K, v: V): void {
  const s = m.get(k);
  s ? s.add(v) : m.set(k, new Set([v]));
}
function enter(w: Wait): void {
  waiting.add(w);
  for (const n of w._nodes.keys()) (waitOf.set(n, w), moves.add(basis(n)));
  for (const n of w._back.keys()) into(backs, n, w);
}
function leave(w: Wait): void {
  waiting.delete(w);
  stirred.delete(w);
  for (const n of w._nodes.keys()) (waitOf.delete(n), moves.add(basis(n)));
  for (const n of w._back.keys()) {
    const b = backs.get(n)!;
    b.delete(w);
    if (!b.size) backs.delete(n);
  }
}
let forks = 0;
/** Whether anything is on screen ahead, or can be after this frame. */
const busy = (): unknown =>
  forks || transactions.length || waitOf.size || published.size || guesses.length || due.size;
/** What `n` gives may have changed, or `n` itself. */
function touch(n: Node): void {
  if (!(n._config & (CONFIG_WATCHED | CONFIG_FORKED | CONFIG_PROBES | CONFIG_DISPLAY)) && !busy())
    return;
  // What the display phase runs tells its readers itself: only windows ask again.
  if (!settling || (n._config | basis(n)._config) & (CONFIG_WATCHED | CONFIG_PROBES))
    touched.add(n);
  if (waitOf.size) stir(n);
  if (!seeks()) return;
  if ((n as any)._bounds) anew = true;
  else if (tied(n)) moves.add(n);
}
/** `n` is being disposed: what waited on it is looked at. */
function leaves(n: Node): void {
  if (waitOf.size) stir(n);
  if (seeks()) holdsOf(n, new Set());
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
const guesses: [Node, unknown, Transaction | null, number, by: Node][] = [];
/** Guesses an action read outside any computation: one it writes next derives
 * from them, and the two stand or fall together (D-33). */
let heard: [Fork, number][] = [];
/** The running action writes a guess: its hold is that of the guesses it read. */
export function joinHeard(): void {
  heard = heard.filter(([f, q]) => {
    const t = !(f._flags & REACTIVE_DISPOSED) && guessHold(f);
    if (t && q === question) joinFuture(t);
    return t && q !== question;
  });
}
/** What each was guessed last since they were applied. */
const written = new Map<Node, unknown>();
/** The window the running read is in: `isPending`, `latest`, or both (FLIGHT). */
let mode = 0;
let found = false;

const peek = (n: any): Side | undefined => n._x?._side;
const side = (n: any): Side =>
  ((ext(n) as any)._side ??= { _fork: null, _from: NOT_PENDING } satisfies Side);
const forkOf = (n: any): Fork | null => (n._config & CONFIG_FORKED ? n._x._side._fork : null);
/** The node display work `n` is an execution of. */
const baseOf = (n: any): Node | undefined => peek(n)?._base;
const basis = (n: any): Node => baseOf(n) ?? n;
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
  if (el._flags & REACTIVE_DISPOSED) el = basis(el);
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
        const m = forkOf(peek(o)?._world ? baseOf(o) : o) ?? o,
          g = w._nodes.get(m);
        if (moved.has(basis(o))) break;
        if (g !== undefined && (g === m._depGen || m._statusFlags & STATUS_PENDING)) break;
      }
      if (o) continue;
      w._outside.add(basis(c));
      return b;
    }
}
/** Nodes run again this round for a new guess or proposal: all they read is ahead. */
const moved = new Set<Node>();
function follows(x: Node): boolean {
  for (let d = x._deps; d; d = d._nextDep) {
    const el = d._dep as Node,
      b = basis(el),
      n = forkOf(b) ?? b,
      w = backs.get(n)?.values().next().value as Wait | undefined;
    if (
      moved.has(b) ||
      (w ? w._back.get(n)![0] !== answer(n) : (windows ? ways(x, el) : 0) & LATEST && heldBy(b))
    )
      return true;
  }
  return false;
}
/** `c`'s pass read what the screen shows of `n`, not its new value. */
function behind(c: any, n: Node): void {
  const s = side(c);
  if (s._behind?._gen !== c._depGen) (s._behind = new Set() as any)._gen = c._depGen;
  s._behind!.add(n);
}
const isLate = (c: any): boolean => !!c && peek(c)?._behind?._gen === c._depGen;
const isBehind = (c: any, n: Node): boolean => isLate(c) && peek(c)!._behind!.has(n);

// ---- reads ---------------------------------------------------------------

/** core.ts `read`: display work and the outside read the fork. */
function redirect(el: any, c: Node | null): any {
  if (world || (windows && mode) || (c && isDisplay(c))) {
    hooks._shown = observe(el, c);
    return hooks;
  }
  if (windows && c !== null && c._config & CONFIG_PROBES && tracking) {
    const e = (windows ? ways(c, el) : 0) && side(c)._seen!.get(el)!;
    if (e) e[0] |= PLAIN;
  }
  if (settling && el._fn && !isDisplay(el)) prepareComputed(el, false);
  const f = forkOf(el);
  if (guessing && c === null && question && f && f._config & CONFIG_GUESS)
    heard.push([f, question]);
  if (c === null) return f ?? (el._config & CONFIG_PROBES || due.has(el) ? demand(el) : null) ?? el;
  if (f && tracking) owe(c);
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
/** Notes that `c`'s running pass reads `el` as `kind`. */
function note(c: Node, el: Node, kind: number, plain?: unknown): [number, ...unknown[]] {
  const at = side(c);
  let s = at._seen;
  if (!isDisplay(c) && s?._gen !== c._depGen) {
    (s = at._seen = new Map() as Seen)._gen = c._depGen;
    touch(c);
  }
  if (windows && kind !== PLAIN) {
    c._config |= CONFIG_PROBES;
    el._config |= CONFIG_WATCHED;
  }
  let e = s!.get(el);
  if (!e) s!.set(el, (e = [plain ? PLAIN : 0, undefined]));
  e[0] |= kind;
  return e;
}
/** Whether `c`'s running pass already reads `el`. */
function linked(c: Node, el: Node): boolean {
  for (let d = c._deps; d !== null && d._gen === c._depGen; d = d._nextDep)
    if (d._dep === el) return true;
  return false;
}
/** How `c`'s last pass read `el`, as far as it recorded that. Callers test
 * `windows` themselves, so that a bundle without windows drops what follows. */
function ways(c: Node, el: Node): number {
  const s = peek(c)?._seen;
  // A pass that stopped at a request keeps the windows it did not reach.
  return (
    (s &&
      (s._gen === c._depGen || (c._x?._blocked && !(c._flags & REACTIVE_RECOMPUTING_DEPS))) &&
      s.get(basis(el))?.[0]) ||
    0
  );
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

/** What an updater composes on: the guess shown or just written. */
export function guessedValueOf(n: Signal<any>): any {
  const el = n as Node,
    f = forkOf(el);
  return written.has(el) ? written.get(el) : f && el._config & CONFIG_GUESS ? newest(f) : el._value;
}
/** `n` is `v` as part of the guess on `by`: for as long. */
export function guessWith(n: Signal<any>, v: unknown, by: Signal<any>): void {
  const f = forkOf(by);
  if (f) (guesses.push([n as Node, v, side(f)._hold!, side(f)._asked!, n as Node]), schedule());
}
/** What is beneath a guess. */
export const truthOf = (n: Signal<any>): any => newest(n as Node);

export function optimisticWrite<T>(n: Signal<T> | Computed<T>, v: T | ((p: T) => T)): T {
  const el = n as Node;
  guessing = true;
  let prev = forkOf(el) ? newest(forkOf(el)!) : el._value;
  if (written.has(el)) prev = written.get(el);
  if (typeof v === "function") v = (v as (p: T) => T)(prev);
  if (!forkOf(el) && !written.has(el) && isSame(el, prev, v)) return v as T;
  if (heard.length) joinHeard();
  written.set(el, v);
  guesses.push([el, v, flushTransaction, question || nextQuestion(), asker(el)]);
  schedule();
  return v as T;
}

function applyGuesses(t: Transaction | null): void {
  written.clear();
  for (const [n, v, at, q, by] of guesses.splice(0)) {
    let hold = at ? liveTx(at) : t && liveTx(t);
    // A slot whose answer is out is guessed until that lands.
    if (by._config & CONFIG_HELD && asksNew(by, n)) {
      if (hold) merge(hold, txOf(by));
      hold = txOf(by);
    }
    // Nothing to be optimistic over: the frame committed.
    if (!hold && !(by._statusFlags & STATUS_PENDING)) continue;
    if (!forkable(n)) continue;
    const f = forkOf(n) ?? fork(n);
    const had = side(f)._hold;
    if (had && hold && resolveTx(had) !== hold) merge(hold, resolveTx(had));
    side(f)._hold = hold &&= resolveTx(hold);
    if (hold) into(guessed, hold, f);
    side(f)._asked = q;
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
  const n = basis(f);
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
  (n as any)._type !== EFFECT_TRACKED;

function fork(n: Node): Fork {
  const f = clone(n);
  side(n)._fork = f;
  n._config |= CONFIG_FORKED;
  forks++;
  touch(n);
  return f;
}
/** A second execution of `n`, empty. */
function clone(n: Node): Fork {
  const f = {
    ...n,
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
          CONFIG_FORKED |
          CONFIG_AUTO_DISPOSE
        )) |
      CONFIG_DISPLAY
  } as any;
  side(f)._base = n;
  if (f._type) {
    f._modified = false;
    f._cleanup = undefined;
  }
  if (f._bounds) f._bounds = f._ends = undefined;
  f._fam = undefined;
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
  for (let s = basis(el)._subs; s !== null; s = s._nextSub) {
    const c = s._sub as Fork;
    // Display work that read the base has a display execution to read now.
    if (isDisplay(c) && (!baseOf(el) || worldOf(c))) continue;
    // Also a link its last pass dropped: a held pass may be the one that did, and the
    // screen has the pass before it.
    due.set(basis(c), true);
  }
}

/** The live nodes `n`'s last pass created, `n` first. */
function subtree(n: Node, out: Node[] = [n]): Node[] {
  for (let o: any = n._firstChild; o; o = o._nextSibling) {
    if (o._fn) out.push(o);
    subtree(o, out);
  }
  const d: Rows | false = lists !== null && (peek(n)?._list ?? (n as any)._data);
  if (d) for (const r of d._nodes) if (r._parentComputed === n) subtree(r as any, out);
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
  const b = basis(c),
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
  for (let d = n._deps; d !== null; d = d._nextDep) {
    // A held pass keeps the links of the one on screen (scheduler.ts `trimStaleDeps`).
    const el = d._dep as Node;
    if (forkOf(el)) return false;
    const k = windows ? ways(n, el) : 0;
    if (
      k &&
      (last
        ? k & LATEST && !Object.is(side(n)._seen!.get(el)![LATEST], newest(el))
        : el._config & CONFIG_HELD || says(k, el))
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
    // An effect is not its hold's node: only its run is stashed there.
    for (const qs of [own, ...transactions.map(u => u._queues)])
      if (remove(qs[type - 1], n)) shows = !!globalQueue._queues[type - 1].push(n);
  // The boundary it told of its error, or to swap, waits on this execution (boundaries.ts).
  const told = (n as any)._tells;
  if (told) {
    due.set(told._output, told._armed || !!due.get(told._output));
    if (told._error && told._error._config & CONFIG_HELD) due.set(told._error, true);
    if (!(n._statusFlags & (STATUS_ERROR | STATUS_PENDING))) (n as any)._tells = null;
  }
  // What a list wrote to its rows shows with it.
  if (lists !== null) {
    lists._rescue(n);
    for (const s of lists._slots(n)) if (heldBy(s)) publish(s);
  }
  // And what a derive wrote to its store.
  if (places) for (const k of keys(n)) if (heldBy(k) === t && t) publish(k);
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
  for (const o of subtree(n)) if (o !== n) owe(o);
}
function remove(list: any[], n: Node): boolean {
  const i = list.indexOf(n);
  if (i >= 0) list.splice(i, 1);
  return i >= 0;
}

/** A guess stands while the hold it was written under is open, or while the
 * node's own next answer is still coming, in whichever hold that is (F-11). */
const live = (f: Fork): boolean => {
  const n = asker(basis(f));
  return (
    !side(f)._void &&
    (!!guessHold(f) ||
      !!(basis(f)._config & CONFIG_HELD) ||
      !!(n._statusFlags & STATUS_PENDING || n._config & CONFIG_HELD))
  );
};
/** The guesses `n`'s answer judges: its own, or those on its store's keys. */
const guessesOn = (n: any): Fork[] =>
  (n._fam ? [...(n._fam.g ?? [])] : [n]).filter(k => k._config & CONFIG_GUESS).map(k => forkOf(k)!);
/** What answers `n`: itself, or for a derived store's key its derive. */
const asker = (n: Node): Node => (n as any)._host?._fam?.node ?? n;
/** Whether what `by` asked is a new question of the slot guessed. A store's derive
 * asked the same again asks nothing new of its keys (F-9). */
const asksNew = (by: Node, f: Node): boolean => by === basis(f) || !by._x?._reask;

/** Nodes on screen until a hold removes them, whose next pass went with it. */
const gone = new WeakSet<Node>();
/** Executions with content the screen stopped showing: it is disposed, and only
 * another pass makes it again. */
const spent = new WeakSet<Node>();
/** Those that made content outside a flush, by the clock then: on screen before the
 * next one. */
const madeOutside = new WeakMap<Node, number>();
/** Base nodes among them, to take the screen's execution once it is theirs too. */
const lagging = new Set<Node>();
/** Executions to show: landed ones, and those behind a boundary's fallback or an
 * error on screen, where nothing they replace has left the screen yet. */
const arrived = new Set<Fork>();
/** The screen has `f`, just committed: content of the pass it had goes with the
 * frame, whoever else could show it again. */
function replaces(f: Fork): void {
  const n = baseOf(f)!,
    s = side(f);
  if (
    !(n as any)._fn ||
    f._config & CONFIG_GUESS ||
    f._flags & REACTIVE_DISPOSED ||
    forkOf(n) !== f
  )
    return;
  if (hiddenHook?.(f) || n._x!._shownError) return void arrived.add(f);
  if (lists !== null && s._list) lists._shows(n, f);
  else if (!s._shows) {
    s._shows = true;
    const x = n._x!,
      // Committed in this flush, it is not what the screen had.
      now = n._statusFlags & STATUS_PENDING || (n._time === clock && madeOutside.get(n) !== clock),
      // What a pass not on screen yet replaces.
      parked = x._pendingFirstChild !== null || x._pendingDisposal !== null;
    if (parked || (!now && (n._firstChild || n._disposal))) {
      runWithOwner(n, () => disposeChildren(n, false, parked));
      if (!parked) spent.add(n);
    }
  }
  if (spent.has(n)) lagging.add(n);
}
/** Mounts not looked at until their hold lands. */
const unborn = new Set<Node>();
/** Decides what the screen shows of `n`: its own pass, or its fork's. */
function look(n: Node, changed: boolean): void {
  // Answered, its keys' guesses are judged.
  if (guessing && (n as any)._fam) for (const f of guessesOn(n)) touch(basis(f));
  if (seeks()) moves.add(n);
  let f = forkOf(n);
  if (n._flags & REACTIVE_DISPOSED) return void (f && drop(f));
  // A slot's value ends with the arrangement it is of (`end`).
  if (places && f && side(f)._maker) return;
  if (isDisplay(n)) {
    if (!changed) return;
    if (waiting.size && follows(n)) moved.add(n);
    return void recompute(n);
  }
  if (guessing && f !== null && f._config & CONFIG_GUESS) {
    if (!live(f)) drop(f);
    else {
      // Asked again, the answer only the screen's inputs give shows now; the base
      // graph's is held with it (F-11).
      if (changed && (f._deps !== null || (side(f)._judged && !agrees(n)))) recompute(f);
      return;
    }
    f = null;
  }
  if (changed && waiting.size && (follows(n) || (f && follows(f)))) moved.add(n);
  // A mount is decided with the pass that created it, unless the screen has it.
  if (mounting(n) && (f === null || agrees(n))) {
    if (changed) unborn.add(n);
    const c = creator(n)!;
    if (!isDisplay(c) && !due.has(c) && agrees(c)) owe(c);
    return;
  }
  if (spent.has(n)) lagging.add(n);
  const same = !gone.has(n) && (!(n as any)._fn || agrees(n));
  if (!same && published.delete(n)) {
    for (let d = n._deps; d !== null; d = d._nextDep)
      if (d._dep._config & CONFIG_HELD) holdNode(n, txOf(d._dep));
    // Its run is the landing's (`drop`).
    if ((n as any)._type) while (remove(globalQueue._queues[(n as any)._type - 1], n));
  }
  // The same reads, but what its pass created has no answer yet: not ready (F-1).
  if (
    same &&
    heldBy(n) &&
    n._firstChild &&
    subtree(n).some(
      o =>
        o !== n &&
        (o as any)._type === EFFECT_RENDER &&
        o._statusFlags & STATUS_PENDING &&
        !(o._flags & REACTIVE_DISPOSED) &&
        !hiddenHook?.(o)
    )
  )
    return;
  if (same) {
    // The screen has the same from `f`, and may again when the hold changes.
    if (f !== null && !changed && side(f)._shows && (side(f)._lent || heldBy(n))) return;
    if (f !== null) drop(f, true);
    publish(n);
  } else if (f === null && !changed && kept(n)) return;
  else if (f === null ? forkable(n) : changed && !(side(f)._world === null && stands(f, null))) {
    recompute((f ??= fork(n)));
    // Its boundary waits on the base graph's: this one has its answer.
    if (n._statusFlags & ~f._statusFlags & STATUS_PENDING) catchHook?.(f as any, 0, undefined);
  }
}

/** Guessed signals whose guess ended this round, with what the screen shows: the
 * end is part of the frame that rebuilds what read it. */
const ended = new Map<Node, unknown>();
/** `f` is not needed any more: its readers read its base. `agreed`: what that read
 * of a hold is what the screen has, but where it read the screen beside one. */
function drop(f: Fork, agreed?: boolean): void {
  const n = basis(f) as any,
    e = f as any,
    same = !(f._statusFlags & (STATUS_PENDING | STATUS_ERROR)) && isSame(n, newest(f), newest(n));
  if (n._config & CONFIG_FORKED) forks--;
  n._config &= ~(CONFIG_FORKED | CONFIG_GUESS);
  n._x._side._fork = null;
  for (let s = f._subs; s !== null; s = s._nextSub) {
    const sub = s._sub as any;
    if (!baseOf(sub)) due.set(sub, !same || !!due.get(sub));
  }
  move(f, n);
  if (side(f)._lent && !(n._flags & REACTIVE_DISPOSED)) give(f, n);
  if (!same) differs(n);
  if (!same && !n._fn && settling && !(n._config & CONFIG_HELD)) {
    ended.set(n, newest(f));
    pendingNodes.push(n);
  }
  if (n._type && !(n._flags & REACTIVE_DISPOSED)) {
    if (side(e)._ran) {
      hand(e, n);
      handed.add(n);
      if (Object.is(n._value, e._prevValue)) n._modified = false;
      // A value it already applied is spent (the renderer fills it with its
      // nodes): it runs again.
      else if (!n._modified && !(n._flags & (REACTIVE_DIRTY | REACTIVE_IN_HEAP)))
        within(agreed && !(n._flags & REACTIVE_FRAME_READ) ? ALL : world, () => recompute(n));
    }
    if (n._modified) globalQueue.enqueue(n._type, n);
  }
  deleteFromHeap(f, dirtyQueue);
  touch(n);
  due.delete(n);
  e._ends?.();
  end(f);
}

/** core.ts `recompute`: a base pass that asks what its fork already asked takes
 * the fork's execution, its request and what it created with it (F-9). */
function run(el: any, prev: any): any {
  if (lists !== null) lists._use(engine);
  if (
    el._config & (CONFIG_FORKED | CONFIG_PROBES | CONFIG_DISPLAY) ||
    (waitOf.size && waitOf.has(el))
  )
    touch(el);
  // What it read of a hold it may not read any more.
  if (seeks()) {
    if (el._bounds) anew = true;
    let on = tied(el);
    for (let d = el._deps; d !== null && !on; d = d._nextDep) on = tied(d._dep);
    if (on) {
      const n = basis(el);
      if (!moves.has(n)) holdsOf(n, new Set());
      moves.add(n);
    }
  }
  if (isDisplay(el)) (side(el)._seen = new Map() as Seen)._gen = el._depGen;
  const was = spent.delete(el);
  if (baseOf(el)) {
    // It lends what the frame it replaces created.
    if (side(el)._lent) (spent.add(baseOf(el)!), (side(el)._lent = false));
    side(el)._from = prev;
    return el._fn(prev);
  }
  const p = peek(el)?._adopts;
  if (p) {
    // A list takes the rows, and says itself which.
    if (lists !== null && side(p)._list)
      try {
        return el._fn(prev);
      } finally {
        side(el)._adopts = null;
        end(p);
      }
    side(el)._adopts = null;
    const got = adopt(el, p);
    // Taken over: a run it still has queued is not the screen's.
    if (!isThenable(got)) end(p);
    return got;
  }
  gone.delete(el);
  // The screen has its last frame from the execution beside it, or not at all: what
  // this pass makes waits with its hold as what replaces a frame of its own does.
  if (was || (forkOf(el) && side(forkOf(el))._lent)) {
    el._config |= CONFIG_STAGED;
    queuePendingNode(el);
  }
  if (forkOf(el)) side(forkOf(el))._lent = false;
  if (settling && !due.has(el)) late.add(el);
  // Asked again: its own answer judges the guess over it (F-11).
  if (guessing && el._config & CONFIG_GUESS && el._flags & REACTIVE_REASK)
    due.set(el, (side(forkOf(el)!)._judged = true));
  const f: any = forkOf(el);
  if (windows && !(el._config & (CONFIG_HELD | CONFIG_STAGED))) {
    // Only what derives from a window can open on a hold's proposal.
    let opened = el._config & (CONFIG_PROBES | CONFIG_OPENED);
    for (let d = el._deps; d !== null && !opened; d = d._nextDep)
      opened = d._dep._config & (CONFIG_PROBES | CONFIG_OPENED);
    if (opened) {
      const deps = new Set<unknown>();
      for (let d = el._deps; d !== null; d = d._nextDep) deps.add(d._dep);
      if (el._statusFlags & STATUS_UNINITIALIZED)
        (before.delete(el), (el._config &= ~CONFIG_OPENED));
      else (before.set(el, deps), (el._config |= CONFIG_OPENED));
    }
  }
  if (f !== null && adoptable(el, f, was ? side(f)._from : prev)) return adopt(el, f);
  const got = el._fn(prev);
  // Only what it created matters (`replaces`).
  if (!globalQueue._running && (el._firstChild || el._disposal)) madeOutside.set(el, clock);
  return got;
}
/** Whether `n`'s next pass is the one its fork ran. */
function adoptable(n: Node, f: any, prev: unknown): boolean {
  if (
    f._config & CONFIG_GUESS ||
    // Its keys' values are not the derive's own.
    (n as any)._fam ||
    (lists !== null && side(f)._list) ||
    !Object.is(side(f)._from, prev) ||
    due.get(n) ||
    f._flags & (REACTIVE_DIRTY | REACTIVE_IN_HEAP) ||
    f._statusFlags & STATUS_ERROR ||
    (f._statusFlags & STATUS_PENDING && !isThenable(f._x._inFlight))
  )
    return false;
  const mine = subtree(f);
  return mine.every(x => {
    for (const el of side(x)._seen!.keys())
      if (!mine.includes(el)) {
        if (isDisplay(el)) return false;
        if ((el as any)._fn) pullComputed(el, n);
        if (el._statusFlags & (STATUS_PENDING | STATUS_ERROR | STATUS_UNINITIALIZED)) return false;
      }
    return stands(x as Fork, ALL);
  });
}
function adopt(n: Node, f: any): any {
  const mine = subtree(f);
  for (let d = f._deps; d !== null && d._gen === f._depGen; d = d._nextDep) {
    const seen = d._dep as any,
      b = isDisplay(n) ? seen : basis(seen),
      k = windows ? ways(f, seen) : 0;
    if (mine.includes(seen)) continue;
    if (k & WINDOW) {
      const at = basis(b);
      note(n, at, k & WINDOW, linked(n, b)).splice(1, 9, ...side(f)._seen!.get(at)!.slice(1));
      link(b, n);
    }
    if (!k || k & PLAIN) read(b);
  }
  // Its values are what `n` gets, none of them a screen's older than its hold.
  n._flags &= ~REACTIVE_FRAME_READ;
  // What the screen has stays there until `n` shows: its hold may be written again.
  if (side(f)._shows && !isDisplay(n)) side(f)._lent = true;
  else give(f, n);
  return f._statusFlags & STATUS_PENDING ? f._x._inFlight : newest(f);
}

/** What `f`'s pass created is `n`'s. */
function give(f: Fork, n: Node): void {
  if (!isDisplay(n)) for (const o of subtree(f)) if (o !== f) o._config &= ~CONFIG_DISPLAY;
  for (let o: any = f._firstChild; o; o = o._nextSibling) o._parent = n;
  n._firstChild = f._firstChild;
  n._disposal = f._disposal;
  n._childCount = f._childCount;
  f._firstChild = f._disposal = null;
}

/** A guess's truth arrived differing: a guess the screen never showed is void;
 * one it shows stays until the truth can show (F-11, D-34). */
function answered(n: Node): void {
  const f = forkOf(n)!;
  if (
    n._pendingValue !== NOT_PENDING &&
    !(n._x && n._x._q && n._x._q < side(f)._asked!) &&
    !isSame(n, newest(f), n._pendingValue) &&
    waitOf.has(f)
  )
    side(f)._void = true;
}

/** GlobalQueue._update: display work waits for the frame's verdict. */
function defer(el: Node): boolean {
  if (!isDisplay(el)) return false;
  deleteFromHeap(el, dirtyQueue);
  // A landing is evaluated by what it read (`stands`).
  if (worldOf(el)) return true;
  due.set(basis(el), true);
  return true;
}

/** The hold a frame is in until the display phase has said what it still waits for. */
let frame: Transaction | null = null;
/** Before the frame's verdict: display work is not the frame's. */
function opening(t: Transaction | null): Transaction | null {
  const mine = (n: any): boolean => isDisplay(n) || published.has(n);
  if (t === null && lists !== null) for (const n of pendingNodes as Node[]) lists._rescue(n);
  let k = 0;
  for (const n of pendingNodes as Node[]) {
    if (worldOf(n)) {
      commitPendingNode(n);
      continue;
    }
    if (tied(n) || n._config & CONFIG_WATCHED) touch(n);
    guessing && n._config & CONFIG_GUESS && answered(n);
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
        if ((windows ? ways(s._sub, n) : 0) & PROBE) return true;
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
    settling = true;
    if (guessing) applyGuesses(t);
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
          if (!w._open && ![...w._nodes.keys()].some(waits) && !w._asks.some(asking)) {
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
  if (lists !== null) lists._done();
  for (const n of lagging) {
    const f = forkOf(n);
    // In the next flush, as any pass: its readers take theirs after it.
    if (
      f &&
      !waitOf.has(f) &&
      spent.has(n) &&
      !heldBy(n) &&
      ((n as any)._data ? stands(f, ALL) : adoptable(n, f, side(f)._from))
    )
      (enqueueSub(n), schedule());
  }
  lagging.clear();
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
    const el = basis(n);
    examine(el);
    for (const o of [el, forkOf(el)])
      for (let s = o ? o._subs : null; s !== null; s = s._nextSub) {
        if (waitOf.size) stir(s._sub);
        examine(basis(s._sub));
      }
  }
  return !!(
    stirred.size ||
    due.size ||
    (guessing && guesses.length) ||
    staged.length ||
    runs.length
  );
}
/** Something `n` read may have changed: whether it is owed a look. */
function examine(n: Node): void {
  if (n._flags & REACTIVE_DISPOSED || worldOf(n)) return;
  if (n._config & CONFIG_FORKED || published.has(n)) owe(n);
  if (!windows) return;
  for (const c of [n, forkOf(n)]) {
    if (!c || due.get(n)) continue;
    if (isDisplay(c)) {
      for (const [el, e] of peek(c)?._seen ?? [])
        for (const k of [PENDING, FLIGHT])
          if (e[0] & k && pendingNow(el, k & FLIGHT) !== e[k]) due.set(n, true);
    } else if (!forkOf(c) && !due.has(c) && forkable(c))
      for (const el of peek(c)?._seen?.keys() ?? []) {
        const k = windows ? ways(c, el) : 0;
        if (says(k, el)) owe(c);
        // What a hold proposes is looked at once a flush.
        else if (k & LATEST && el._config & CONFIG_HELD) round ? next.add(c) : owe(c);
      }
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
  const both = (b: Node): void => {
    for (const o of [b, forkOf(b)]) if (o && within(o)) add(o);
  };
  // What nothing on screen reads ties nothing together. A pass that threw at a
  // request kept the links it did not reach.
  for (let d = unread(basis(n)) ? null : n._deps; d; d = d._nextDep) {
    if (d._gen !== n._depGen && !(n._statusFlags & STATUS_PENDING)) break;
    const el = d._dep as Node,
      k = windows ? ways(n, el) : 0;
    if (isBehind(n, el)) continue;
    if (!k || k & PLAIN) both(el);
    // A window on display work follows it alone; one on a held node is one
    // proposal, or one verdict, for everything on screen that shows it.
    const ahead = k & WINDOW;
    if (ahead && follow && !within(el)) {
      if (k & LATEST && !isDisplay(el) && el._config & CONFIG_HELD) held?.(el);
      for (let s = el._subs; s !== null; s = s._nextSub)
        if (within(s._sub) && (windows ? ways(s._sub, el) : 0) & ahead && !isBehind(s._sub, el))
          add(s._sub);
    }
  }
  // A reader the screen shares with the base graph is linked to `n`'s base.
  for (const o of [n, baseOf(n)])
    for (let s = o ? o._subs : null; s !== null; s = s._nextSub)
      if (
        (s._gen === s._sub._depGen || s._sub._statusFlags & STATUS_PENDING) &&
        within(s._sub) &&
        !isBehind(s._sub, n) &&
        !((windows ? ways(s._sub, o!) : 0) & WINDOW)
      )
        add(s._sub);
  // A mount and what it created appear together (F-2).
  for (let c = creator(basis(n)); c !== null; c = creator(c)) both(c);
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
      for (const n of w._nodes.keys()) if (!(n._flags & REACTIVE_DISPOSED)) all.add(n);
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
  const taken = new Set<Node>(),
    waited = new Set(was.flatMap(w => [...w._nodes.keys()])),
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
        if (ended.has(n)) v = ended.get(n);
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
      for (let d = n._deps ?? null; d !== null && d._gen === n._depGen; d = d._nextDep)
        if ((windows ? ways(n, d._dep as Node) : 0) & LATEST) latest.add(d._dep as Node);
        else if (nodes.has(d._dep as Node)) asks.add(d._dep as Node);
    // Reads from outside see the newest; the screen shows it with the rest.
    for (const n of nodes)
      if (isDisplay(n) && !(n as any)._type && n._pendingValue !== NOT_PENDING)
        n._value = n._pendingValue;
    const w: Wait = {
      _nodes: new Map([...nodes].map(n => [n, n._depGen])),
      _runs: ([...out[0], ...out[1]] as any[]).filter(n => nodes.has(n)),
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
    for (const e of w._nodes.keys())
      if (isDisplay(e) && waits(e) && !(e._statusFlags & STATUS_UNINITIALIZED) && early(e, w)) {
        w._asks.push(...[...(e._x!._pendingSources ?? [])].filter(n => w._nodes.has(n)));
        for (const s of [w._nodes, taken, waitOf]) s.delete(e);
        remove(w._runs, e);
        recompute(e);
      }
  for (const n of all) {
    if (taken.has(n) !== waited.has(n)) touched.add(basis(n));
    if (taken.has(n)) continue;
    published.delete(n);
    commitPendingNode(n);
    if (baseOf(n) && !(n._statusFlags & (STATUS_PENDING | STATUS_ERROR))) replaces(n);
    // What it was created in may be the base graph's too now.
    for (let c = creator(n); c; c = creator(c)) {
      const b = baseOf(c);
      if (b && spent.has(b)) lagging.add(b);
    }
  }
  ended.clear();
  for (const f of [...arrived]) (arrived.delete(f), replaces(f));
  if (taken.size) for (const i of [0, 1]) out[i] = out[i].filter(n => !taken.has(n as any));
}

/** Whether `e` reads something that changes on screen now, beside `w`. */
function early(e: Node, w: Wait): boolean {
  // A pass stops at the first request it waits on: its other reads are the base's.
  for (const x of [e, baseOf(e)]) {
    for (let d = x ? x._deps : null; d !== null; d = d._nextDep) {
      const b = basis(d._dep),
        n = forkOf(b) ?? b;
      if (w._nodes.has(n)) {
        if (
          windows &&
          peek(x)?._seen?.get(b)?.[0]! & LATEST &&
          !w._latest.has(n) &&
          !(n as any)._type
        )
          return true;
      } else if (n._pendingValue !== NOT_PENDING && !heldBy(n) && !waitOf.has(n)) return true;
    }
  }
  return false;
}
/** F-6: a hold waits for what the screen derives ahead from it. */
function blocksHold(t: Transaction): boolean {
  if (!judges(t)) return true;
  // With no other hold and nothing waiting, nothing that derives from it can block.
  const mine: Set<Node> =
    transactions.length > 1 || waitOf.size || owing.size ? deriving(t) : new Set();
  if (landingBlocks(t, mine)) return true;
  const seen = new Set<Node>(),
    on = (n: Node) => !(n._flags & REACTIVE_DISPOSED) && from(n, t, seen),
    frames = new Set<Wait>();
  for (const n of mine) {
    // A new question under another hold's guess waits for that hold (D-34).
    // A refresh asks the same one again (F-9).
    if (guessing && heldBy(n) === t && !quiet(n))
      for (const f of guessesOn(n)) {
        const h = n._x!._q > side(f)._asked! && guessHold(f);
        if (h && h !== t) return true;
      }
    for (const x of [n, forkOf(n)]) x && waitOf.has(x) && frames.add(waitOf.get(x)!);
  }
  return (
    [...frames].some(w => !w._lands && [...w._nodes.keys()].some(on)) ||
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
  for (let d = n._deps; d && d._gen === n._depGen; d = d._nextDep) {
    const el = d._dep as Node,
      w = (windows ? ways(n, el) : 0) & WINDOW;
    if (el._config & CONFIG_HELD) {
      if (t === null ? w : (w || !isDisplay(n)) && txOf(el) === t) return true;
    } else if ((el as any)._fn && from(el, t, seen)) return true;
  }
  return false;
}

/** effect.ts: a forked effect's screen is its fork's; what it owns waits with it. */
function withheld(node: any, type: number): boolean {
  const n: any = baseOf(node);
  if (n && !side(node)._ran) {
    side(node)._ran = true;
    hand(n, node);
    // What the screen has already is not applied again.
    if (n._prevValue !== undefined) handed.add(node);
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
  if (f && (side(f)._ran || (side(f)._world === null && f._modified && !waitOf.has(f))))
    return true;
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
  while (n && !baseOf(n)) n = creator(n);
  const w = n && side(n)._world;
  return w ? resolveTx(w) : null;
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
const guessHold = (f: Fork): Transaction | null => {
  const h = guessing && side(f)._hold;
  return (h && liveTx(h)) || null;
};
const heldBy = (n: Node): Transaction | null =>
  n._config & CONFIG_HELD ? (txOf(n) ?? null) : null;

/** The execution of `el` that `w`'s landing shows (null: the screen now). */
function cell(w: Transaction | null, el: Node): Node {
  if (w === ALL) return el;
  const f = forkOf(el);
  if (w === null) return f ?? (late.has(el) ? demand(el) : null) ?? el;
  if (worldOf(el)) return (renew(w, el), el);
  const list = places && peek(el)?._by;
  if (list) {
    const x = cell(w, list);
    return (x === list ? null : worldOf(x) ? landings.get(w)!._plans.get(el) : f) ?? el;
  }
  // A guess goes with its hold unless its answer is in another one (F-11).
  if (guessing && f && f._config & CONFIG_GUESS)
    return guessHold(f) === w && (heldBy(el) ?? w) === w ? el : f;
  return (el as any)._fn && (f || reach.has(el)) ? exec(w, el) : el;
}
/** The base graph: every hold landed. */
const ALL = {} as Transaction;
/** What a read of kind `k` of `el` gives there. A node: it has no answer yet. */
function view(w: Transaction | null, el: Node, k: number, c?: Node): unknown {
  const n = cell(w, el),
    h = n === el && !isDisplay(el) ? heldBy(el) : null,
    b =
      c &&
      w !== ALL &&
      k & (PLAIN | LATEST) &&
      waiting.size &&
      (h !== w || c._flags & REACTIVE_RECOMPUTING_DEPS) &&
      shown(n, c, k & LATEST);
  if (b) {
    if (w === null && (!isDisplay(c!) || c!._flags & REACTIVE_RECOMPUTING_DEPS)) behind(c, n);
    return b[1];
  }
  if (w === null && k === PLAIN && c && n === el && lands(el, c)) return el;
  if (k & PROBE) {
    if (w === ALL) return false;
    if (w === null || n === forkOf(el)) return pendingNow(el, k & FLIGHT);
    return n === el && !forkOf(el) && h !== w && pendingNow(el, k & FLIGHT);
  }
  if (k === PLAIN && h && h !== w && w !== ALL && !(el._statusFlags & STATUS_UNINITIALIZED))
    return el._value;
  if (n._statusFlags & STATUS_ERROR) return n._x!._error;
  // Written since the last flush: not a proposal yet.
  if (n === el && !h && !globalQueue._running && !(n._statusFlags & STATUS_UNINITIALIZED))
    return n._value;
  if (n._statusFlags & STATUS_PENDING && (k === PLAIN || n._statusFlags & STATUS_UNINITIALIZED))
    return n;
  return newest(n);
}
const alike = (el: Node, a: unknown, b: unknown): boolean =>
  a === b ||
  !((a as any)?._subs !== undefined || (b as any)?._subs !== undefined || !isSame(el, b, a));

const plainly = [PLAIN];
const every = [PENDING, FLIGHT, LATEST, PLAIN];
const kinds = (): number[] => (windows ? every : plainly);
/** Whether what a display pass read is what `w` (null: the screen) gives. */
function stands(p: Fork, w: Transaction | null): boolean {
  if (spent.has(p) || side(p)._seen?._gen !== p._depGen) return false;
  for (const [el, e] of side(p)._seen!) {
    // One of its own, which differs there as `p` does. One `w` has an execution of is
    // compared by its value, below.
    if (
      isDisplay(el) &&
      worldOf(el) !== w &&
      !shares(el, w) &&
      (!w || w === ALL || cell(w, el) === el)
    )
      return false;
    for (const k of kinds()) if (e[0] & k && !alike(el, view(w, el, k, p), e[k])) return false;
  }
  return true;
}
/** Whether `x`, the screen's or the base graph's execution, is `w`'s too. */
function shares(x: Node, w: Transaction | null): boolean {
  const mine = x._firstChild || (lists !== null && (x as any)._data) ? subtree(x) : null,
    held: any = forkOf(x),
    rest: Node[] = [],
    b = (x as any)._bounds;
  if (spent.has(x)) return false;
  // It waits for a store's derive; the screen has that store with its guesses in it.
  if (guessing && w === null && !isDisplay(x) && x._statusFlags & STATUS_PENDING)
    for (const s of x._x!._pendingSources ?? [(x._x!._error as any)?.source])
      if (s?._fam && guessesOn(s).length) return false;
  // A swap stands with the execution that asked for it (D-17).
  if (b?._armed && b._asked) return !(b._asked._config & CONFIG_HELD) || shares(b._asked, w);
  if (isDisplay(x)) return stands(x as Fork, w);
  // What a boundary's output waits on: its readers, as this execution has them.
  if (held?._bounds) {
    const s = held._bounds;
    let waits = false;
    for (const r of s._readers.keys())
      if (r._statusFlags & (STATUS_PENDING | STATUS_ERROR) && !(r._flags & REACTIVE_DISPOSED)) {
        waits = true;
        if (isDisplay(r) && (!baseOf(r) || forkOf(baseOf(r)) === r)) return false;
      }
    if (!waits && s._of._fallback)
      for (const r of s._of._readers.keys()) if (forkOf(r)) return false;
  }
  for (let d = x._deps; d !== null && d._gen === x._depGen; d = d._nextDep) {
    const el = basis(d._dep),
      way = (windows ? ways(x, el) : 0) || PLAIN;
    if (mine?.includes(el)) {
      if (!shares(el, w)) {
        // One of its own that differs there has an execution there, as any node.
        if (way !== PLAIN || (w === null && !(settling && forkable(el)))) return false;
        rest.push(el);
      }
      continue;
    }
    for (const k of kinds())
      if (way & k) {
        const then =
          k === PLAIN && x._flags & REACTIVE_FRAME_READ && heldBy(el)?._reruns.includes(x)
            ? el._value
            : view(ALL, el, k);
        if (!alike(el, view(w, el, k, w === null ? x : undefined), then)) return false;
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
    Object.is(side(p)._from, onScreenNow(n)) &&
    renew(w, p)
  )
    x = p;
  else if (!isDisplay(n) && shares(n, w)) x = n;
  else {
    x = p && !(p._flags & REACTIVE_DISPOSED) ? p : clone(n);
    side(x)._world = w;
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
    own = !baseOf(n);
  if (l._now.has(n)) return true;
  l._now.set(n, n);
  if (peek(n)?._seen && !stands(n as Fork, w)) {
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
  } finally {
    const t = flushTransaction;
    if (t && !t._open && !t._nodes.length) transactions.splice(transactions.indexOf(t), 1);
    globalQueue._queues = queues;
    setFlushTransaction(outer);
  }
}

function follow(x: Node, c: Node): void {
  link(x, c);
  if ((x as any)._fn) pullComputed(x, c);
}
/** core.ts `read`, in a landing's pass or a window. */
function observe(el: any, c: Node | null): unknown {
  const k = windows ? mode || PLAIN : PLAIN,
    probe = windows && k & PROBE,
    // Under a probe, what it gives is a plain read's, or `latest`'s.
    value = probe ? (k === FLIGHT ? LATEST : PLAIN) : k,
    base = !world && c !== null && !isDisplay(c),
    w = base ? ALL : world,
    tracked = c !== null && tracking;
  const was = world,
    m = mode;
  let n!: Node, v: unknown, said: unknown, e: unknown[] | undefined;
  world = null;
  mode = 0;
  try {
    if (el._fn) within(worldOf(el), () => prepareComputed(el, false));
    el = basis(el);
    const plain = windows && base && linked(c, el),
      both = windows && (probe || (!world && k !== PLAIN));
    if (both && tracked) follow(el, c);
    if (c && (!base || (tracking && !(c._config & CONFIG_CHILDREN_FORBIDDEN))))
      e = note(c, el, k, plain);
    n = cell(w, el);
    if (tracked && (!both || n !== el)) follow(n, c);
    if (windows && probe) found = !!(said = view(w, el, k)) || found;
    v = view(w, el, value, windows && !w && k === PENDING ? undefined : (c ?? undefined));
    if (base && tracking && forkOf(el)) owe(c!);
  } finally {
    world = was;
    mode = m;
  }
  // It runs again when what it read of a hold lands (D-25).
  if (c && !w && (!windows || k === PLAIN))
    if (n._config & CONFIG_HELD) staleReader(c, txOf(n));
    else if (n._pendingValue !== NOT_PENDING) stagedRead(c, n);
  if (e) e[k] = probe ? said : v;
  if (
    (n._statusFlags & STATUS_ERROR && v === n._x!._error) ||
    (n._config & CONFIG_STAGED_ERROR && !probe && v === n._pendingValue)
  )
    throw v;
  if (v === n) {
    if (probe && !(n._statusFlags & STATUS_UNINITIALIZED)) return n._value;
    if (c !== null && !tracking && !spectating && n !== c) link(n, c);
    // Not on screen until its hold lands (`lands`), or not answered.
    throw n._statusFlags & STATUS_PENDING ? n._x!._error : new NotReadyError(n);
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
    const b = basis(c);
    if ((forkOf(b) || reach.has(b)) && exec(w, b) !== c) return false;
  }
  return true;
}

/** The nodes a derived store's derive writes. */
function keys(n: any): Node[] {
  const out: any[] = [];
  for (const t of n._fam?.live ?? [])
    out.push(t.k, ...Object.values(t.n ?? {}), ...Object.values(t.h ?? {}));
  return out.filter(Boolean);
}
/** Adds what derives from `n` to `out`. */
function derive(n: Node, out: Set<Node>, there?: (r: Node) => void): void {
  for (const o of [n, forkOf(n)])
    for (let s = o ? o._subs : null; s !== null; s = s._nextSub) {
      const r = s._sub as Fork;
      if (s._gen === r._depGen || r._statusFlags & STATUS_PENDING)
        if (!worldOf(r)) out.add(basis(r));
        else if (there) there(r);
    }
  // A derived store's readers read its keys.
  for (const k of keys(n)) derive(k, out, there);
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
      for (let d = x && x._deps; d && !reach.has(n); d = d._nextDep) {
        const el = basis(d._dep);
        if (forkOf(el) || ((windows ? ways(x!, el) : 0) & PROBE && heldBy(el))) reach.add(n);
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
    if (!used.has((places && side(p)._maker) || p)) {
      l._plans.delete(n);
      end(p);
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
  for (const p of l._plans.values()) end(p);
}
/** Merged holds have one landing. */
function merged(t: Transaction, r: Transaction): void {
  stale.delete(t);
  stale.add(r);
  if (guessing) {
    for (const f of guessed.get(t) ?? []) into(guessed, r, f);
    guessed.delete(t);
  }
  const l = landings.get(t),
    to = landings.get(r);
  if (!l) return;
  landings.delete(t);
  if (!to) return void landings.set(r, l);
  for (const [n, p] of l._plans)
    if (to._plans.has(n)) end(p);
    else {
      side(p)._world = r;
      to._plans.set(n, p);
    }
  to._runs.push(...l._runs);
}
/** What derives from what `w` keeps or guesses. */
function deriving(w: Transaction): Set<Node> {
  const mine = new Set<Node>();
  for (const n of w._nodes as Node[]) mine.add(basis(n));
  for (const f of (guessing && guessed.get(w)) || [])
    if (forkOf(basis(f)) === f && guessHold(f) === w && !(basis(f)._flags & REACTIVE_DISPOSED))
      mine.add(basis(f));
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
      const h = guessing && x._config & CONFIG_GUESS && x === forkOf(n) && guessHold(x as Fork);
      if (h && h !== w) return true;
      for (let d = x._deps; d; d = d._nextDep) {
        const el = basis(d._dep);
        if ((windows ? ways(x, el) : 0) & PROBE) {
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
  for (const n of w._nodes as Node[]) {
    touch(n);
    // Committed in this flush: the screen has not had it (`replaces`).
    if ((n as any)._fn) n._time = clock;
  }
  if (seeks()) for (const n of deriving(w)) moves.add(n);
  if (guessing) {
    for (const f of guessed.get(w) ?? []) touch(basis(f));
    guessed.delete(w);
  }
  stale.delete(w);
  lands1 = true;
  const l = landings.get(w);
  landings.delete(w);
  if (l) screens(l);
  if (lists !== null) for (const n of w._nodes as Node[]) lists._rescue(n);
}
/** The executions of `l` are the screen's. */
function screens(l: Landing): void {
  for (const [n, p] of l._plans) {
    side(p)._world = null;
    // What it created read the screen of other holds, as any reader there.
    for (const o of subtree(p).slice(1))
      for (let d = o._deps; d !== null; d = d._nextDep) {
        const t = heldBy(basis(d._dep));
        if (t) staleReader(o, t);
      }
    const fb = (p as any)._bounds?._fb;
    if (fb && baseOf(fb) === fb) side(fb)._world = null;
    if (isDisplay(n)) {
      side(n)._adopts = p;
      due.set(n, true);
      continue;
    }
    const old: any = forkOf(n);
    side(n)._fork = p;
    if (!(n._config & CONFIG_FORKED)) forks++;
    n._config |= CONFIG_FORKED;
    arrived.add(p);
    if (old) {
      side(p)._shows = side(old)._shows;
      if (side(old)._lent) spent.add(n);
      if (side(old)._ran) {
        side(p)._ran = true;
        hand(old, p);
      }
      move(old, p);
      deleteFromHeap(old, dirtyQueue);
      end(old);
    }
    if (n._statusFlags & STATUS_PENDING) owing.add(n);
    differs(p);
    // A row the hold made is on screen with it.
    const rows = lists !== null && side(p)._list;
    if (rows) for (const r of rows._nodes) for (const o of subtree(r as any).slice(1)) owe(o);
    due.set(n, false);
    touch(n);
    if ((p as any)._type && (p as any)._modified) runs.push(p);
  }
  for (const n of l._runs) if (!(n._flags & REACTIVE_DISPOSED) && !runs.includes(n)) runs.push(n);
}
/** Effect `b` goes on from `a`'s last run. */
function hand(a: any, b: any): void {
  b._cleanup = a._cleanup;
  b._prevValue = a._prevValue;
  a._cleanup = undefined;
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
  for (const c of subtree(owner)) {
    const n = forkOf(c) ?? c;
    if (
      c !== owner &&
      !baseOf(c) &&
      n._statusFlags & STATUS_PENDING &&
      (n !== c || !(c._config & CONFIG_HELD))
    )
      fn(n);
  }
}
/** The other executions of the list `n` with an arrangement of their own. */
function besides(n: Node): Fork[] {
  const out: Fork[] = [];
  const f = forkOf(n);
  if (f && side(f)._list) out.push(f);
  for (const l of landings.values()) {
    const p = l._plans.get(n);
    if (p && side(p)._list) out.push(p);
  }
  return out;
}
/** The value slot signal `s` has in list execution `x`; made if `make`. */
function slot(s: Node, x: Fork, make?: boolean): Fork | null {
  const w = worldOf(x),
    plans = w && landings.get(w)!._plans;
  if (!make) return (plans ? plans.get(s) : forkOf(s)) ?? null;
  const f = plans ? clone(s) : fork(s);
  side(s)._by = baseOf(x);
  if (plans) {
    side(f)._world = w;
    plans.set(s, f);
  }
  return f;
}
/** Whether an execution ever gave a signal a value of its own (`place`). */
let places = false;
/** Signal `s` is `v` in execution `x` of what writes it: a list's row, a derived
 * store's key. */
function place(s: Signal<any>, x: Fork, v: unknown): void {
  const el = s as Node;
  let f = slot(el, x);
  if (guessing && f && f._config & CONFIG_GUESS) return;
  places = true;
  if (!f) {
    if (el._pendingValue === NOT_PENDING && isSame(el, el._value, v)) return;
    f = slot(el, x, true) as Fork;
    f._value = v;
    if (!worldOf(x)) differs(f);
  } else if (!isSame(el, newest(f), v)) setSignal(f, typeof v === "function" ? () => v : v);
  side(f)._maker = x;
  (side(x)._slots ??= new Set()).add(el);
}
/** An execution ends, and its arrangement of a list with it. */
function end(x: Fork): void {
  if (lists !== null) lists._end(x);
  if (places)
    for (const s of peek(x)?._slots ?? []) {
      const f = forkOf(s);
      if (f && side(f)._maker === x) drop(f);
    }
  dispose(x);
}
/** Here, not on `hooks`: a bundle without lists has none of it. */
const engine: ListEngine = {
  _besides: besides,
  _stood: x => stands(x, ALL),
  _missed: n => gone.delete(n),
  _subtree: subtree,
  _place: place,
  _landing: n => worldOf(n) !== null,
  _spend: x => void spent.add(x)
};
const hooks: AheadHooks & { shown?: unknown } = {
  _planned: planned,
  _landed: landed,
  _beside: isDisplay,
  _shared: n => !forkOf(n),
  _screen: n => forkOf(n) ?? n,
  _execution(n, by, make) {
    const w = worldOf(by);
    if (baseOf(by) === n) return by;
    if (w !== null) return landings.get(w)?._now.get(n) ?? forkOf(n) ?? n;
    const f = forkOf(n);
    if (f || !make) return f ?? n;
    due.set(n, true);
    return fork(n);
  },
  _cell(n, by) {
    const w = worldOf(by);
    if (isDisplay(by)) note(by, n, PLAIN)[PLAIN] = view(w, n, PLAIN, by);
    return cell(w, n);
  },
  _take(o) {
    const s = !isDisplay(o) && (forkOf(o) as any)?._bounds,
      n = s && s._fallback && s._fb;
    if (!n || !agrees(n) || (s._error && newest(s._error) !== newest(s._of._error))) return null;
    for (const c of subtree(n)) c._config &= ~CONFIG_DISPLAY;
    side(n)._base = undefined;
    return n;
  },
  _adopt(n, by) {
    n._config |= CONFIG_DISPLAY;
    side(n)._base = n;
    side(n)._world = worldOf(by);
  },
  _pending: unready,
  _landing: n => worldOf(n) !== null,
  _place: place,
  _asks: () => windows && mode & PROBE,
  _placed: (s, x) => view(worldOf(x), s as Node, PLAIN),
  _gone(n) {
    gone.add(n);
    owe(n);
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
    const k = windows ? ways(c, el as Node) : 0;
    if (!(k & WINDOW)) return false;
    touch(el as Node);
    return (
      // On screen a plain read of what has a display execution is of that.
      !(k & PLAIN && (!isDisplay(c) || !forkOf(el))) &&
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
