import {
  CONFIG_DISPLAY,
  CONFIG_FORKED,
  CONFIG_HELD,
  CONFIG_STAGED,
  NOT_PENDING,
  REACTIVE_DISPOSED,
  REACTIVE_ZOMBIE,
  STATUS_UNINITIALIZED
} from "./constants.js";
import { context, isSame, runWithOwner, setSignal } from "./core.js";
import type { Fork, Side } from "./forks.js";
import { unlinkSubs } from "./graph.js";
import { enqueueSub } from "./heap.js";
import { dispose, linkChild } from "./owner.js";
import {
  globalQueue,
  installListHooks,
  schedule,
  txOf,
  type ListEngine,
  type ListHooks,
  type Transaction
} from "./scheduler.js";
import type { Computed, Link, Root, Signal } from "./types.js";

// Lists under the display-ahead engine (forks.ts). Only map.ts imports this, and
// uses it only where that engine is: a bundle with one of the two has none of it.
type Node = Computed<any>;
const side = (n: any): Side => n._x?._side;
const forkOf = (n: any): Fork | null => (n._config & CONFIG_FORKED ? side(n)._fork : null);
const isDisplay = (n: Node): boolean => (n._config & CONFIG_DISPLAY) !== 0;
const newest = (n: Node): any => (n._pendingValue !== NOT_PENDING ? n._pendingValue : n._value);

/** map.ts's bookkeeping of a list. A list has one row per key; each execution of
 * it has its own arrangement of those rows: which, in what order, with what item
 * and index each. The list's own object is the base graph's. */
export interface Rows {
  _owner: Root;
  _len: number;
  _mappings: any[];
  _nodes: Root[];
  _items?: any[];
  _key?: (item: any) => unknown;
  _byIndex?: boolean;
  _rows?: Signal<any>[];
  _indexes?: Signal<number>[];
  _offset?: number;
  /** The base graph's: the list's node, and what it committed last. */
  _node?: Node;
  _was?: Rows;
}
type Row = [node: Root, mapping: any, row?: Signal<any>, index?: Signal<number>];

/** Set before a list runs. Not read off `hooks`: a cycle there stays in bundles without it. */
let engine: ListEngine;
/** Whether the running list pass is not the base graph's: it writes no row or index. */
export let beside = false;
function put(to: Rows, from: Rows): Rows {
  to._len = from._len;
  to._mappings = from._mappings;
  to._nodes = from._nodes;
  to._items = from._items;
  to._rows = from._rows;
  to._indexes = from._indexes;
  to._offset = from._offset;
  return to;
}
const FALLBACK = {};
const keyAt = (d: Rows, items: any[], i: number): unknown =>
  d._byIndex ? i : d._key ? d._key(items[i]) : items[i];
/** The rows of the arrangements `from` of a list by key, each once, in order. */
function byKey(data: Rows, from: (Rows | null | undefined)[]): Map<unknown, Row[]> {
  const m = new Map<unknown, Row[]>(),
    seen = new Set<Root>();
  for (const d of from)
    // An aborted fallback leaves its owner without a value.
    for (let i = 0; i < (d ? d._mappings.length : 0); i++) {
      const r = d!._nodes[i];
      if (seen.has(r) || r._flags & REACTIVE_DISPOSED) continue;
      seen.add(r);
      const k = !d!._len ? FALLBACK : d!._items ? keyAt(data, d!._items, i) : d!._offset! + i;
      let at = m.get(k);
      if (!at) m.set(k, (at = []));
      at.push([r, d!._mappings[i], d!._rows?.[i], d!._indexes?.[i]]);
    }
  return m;
}

/** What a pass starts from: the rows there are of those it wants, in place. Of two
 * for a key it takes the one on `screen`, or else the first in `from`. */
function supply(
  data: Rows,
  from: (Rows | null | undefined)[],
  screen: Rows | undefined,
  a: any,
  b: number
): Rows {
  const d: Rows = { ...data },
    m = byKey(data, from),
    items = data._items && a,
    n = items ? b : a > 0 ? a : 0,
    all: Row[] = [];
  const take = (k: unknown): unknown => {
    const at = m.get(k);
    if (!at?.length) return;
    const i = at.length > 1 && screen ? at.findIndex(r => screen._nodes.includes(r[0])) : 0;
    return all.push(...at.splice(Math.max(0, i), 1));
  };
  d._items = items && [];
  if (!n) take(FALLBACK);
  for (let i = 0; i < n; i++)
    if (take(items ? keyAt(data, items, i) : b + i))
      items ? d._items!.push(items[i]) : all.length > 1 || (d._offset = b + i);
    // Rows by position are one run: from the first, or from the first there is.
    else if (data._byIndex || (!items && all.length)) break;
  d._len = n && all.length;
  d._nodes = all.map(r => r[0]);
  d._mappings = all.map(r => r[1]);
  const signals = (i: 2 | 3): any[] => (n ? all.map(r => r[i]) : []);
  d._rows = data._rows && signals(2);
  d._indexes = data._indexes && signals(3);
  return d;
}

/** What the screen has of a list whose base pass is not committed. */
const committed = (d: Rows, n: Node): Rows | undefined =>
  n._config & (CONFIG_HELD | CONFIG_STAGED) ? d._was : undefined;
function runAs(data: Rows, as: boolean, d: Rows, pass: any, a: any, b: number): void {
  const was = beside;
  beside = as;
  try {
    runWithOwner(data._owner, pass.bind(d, a, b));
  } finally {
    beside = was;
  }
}
/** Runs a list's pass over the running execution's arrangement. */
export function arrange(data: Rows, pass: (...args: any[]) => void, a: any, b: number): any[] {
  const c = context as Node as Fork,
    mine = isDisplay(c) && !!side(c)?._base,
    n = mine ? side(c)._base! : (c as Node),
    on = committed(data, n);
  data._node = n;
  (n as any)._data = data;
  // Created outside a flush, it is on screen at once.
  if (!on && !mine && (globalQueue._running || !(n._statusFlags & STATUS_UNINITIALIZED))) {
    data._was = put({} as Rows, data);
    // The pass edits these in place.
    data._nodes = data._nodes.slice();
    if (data._rows) data._rows = data._rows.slice();
    if (data._indexes) data._indexes = data._indexes.slice();
  }
  const others = engine._besides(n),
    from = (side(n)?._adopts && side(side(n)._adopts)._list) as Rows | undefined;
  if (!mine && !on && !others.length && !from) {
    runAs(data, false, data, pass, a, b);
    return data._mappings;
  }
  const onScreen = mine && !engine._landing(c),
    shows = on ?? data,
    had = mine ? side(c)._list : data;
  // The screen takes no row that no screen has shown (F-7), and a hold's landing none
  // that only another hold has: its own last.
  const work = supply(
    data,
    onScreen
      ? [had, shows]
      : mine
        ? [forkOf(n) && side(forkOf(n))._list!, shows, data, had]
        : [from, shows, ...others.map(x => side(x)._list!), data],
    onScreen ? undefined : (from ?? (forkOf(n) && side(forkOf(n))._list) ?? on),
    a,
    b
  );
  try {
    runAs(data, mine, work, pass, a, b);
  } catch (e) {
    // An aborted fallback's owner.
    if (!work._mappings.length && work._nodes[0]) dispose(work._nodes[0] as any);
    throw e;
  } finally {
    data._owner._parentComputed = n;
  }
  const old = new Set(had?._nodes);
  if (mine) side(c)._list = work;
  else put(data, work);
  work._nodes.forEach((r, i) => {
    // The pass had it in place, wherever it was.
    if (!mine && i < work._len && work._indexes) setSignal(work._indexes[i], i);
    if (!old.delete(r) && !mine) enroll(data, r);
  });
  if (old.size) release(data, old, mine);
  settle(data);
  if (onScreen) double(data, work);
  return work._mappings;
}

/** The base graph takes row `r`: one it had let go, or one another execution made. */
function enroll(data: Rows, r: Root): void {
  const n = data._node!,
    back = r._flags & REACTIVE_ZOMBIE,
    nodes = engine._subtree(r as any).slice(1);
  if (back) unpark(data, r);
  r._parentComputed = n;
  for (const o of nodes) {
    // What it missed while the hold did without it.
    let again = engine._missed(o);
    const made = isDisplay(o) && !side(o)?._base && !isDisplay(n);
    if (made && !engine._stood(o as Fork)) again = true;
    for (let d = o._deps; d; d = d._nextDep) {
      const b = isDisplay(d._dep as Node) && side(d._dep)?._base;
      if (made && b) repoint(d, b);
    }
    if (made) o._config &= ~CONFIG_DISPLAY;
    if (again) (enqueueSub(o), schedule());
  }
}
/** Link `d` reads `b`. */
function repoint(d: Link, b: Node): void {
  unlinkSubs(d);
  d._dep = b;
  d._nextSub = null;
  d._prevSub = b._subsTail;
  if (b._subsTail === null) b._subs = d;
  else b._subsTail._nextSub = d;
  b._subsTail = d;
}
function unpark(data: Rows, r: Root): void {
  const x = data._node!._x!;
  if (x._pendingFirstChild === r) x._pendingFirstChild = r._nextSibling;
  else
    for (let o = x._pendingFirstChild; o; o = o._nextSibling)
      if (o._nextSibling === r) {
        o._nextSibling = r._nextSibling;
        break;
      }
  const clear = (o: any): void => {
    o._flags &= ~REACTIVE_ZOMBIE;
    for (let k = o._firstChild; k; k = k._nextSibling) clear(k);
  };
  clear(r);
  r._parent = data._owner;
  linkChild(data._owner, r);
}
/** The base graph, or an execution beside it (`mine`), lets go of `rows`: each goes
 * with the last arrangement that has it. */
function release(data: Rows, rows: Iterable<Root>, mine: boolean): void {
  const n = data._node!,
    has = new Map<Root, Node>();
  if (mine) {
    // The screen's comes first in `_besides`, and last here.
    for (const x of engine._besides(n).reverse())
      for (const r of side(x)._list!._nodes) has.set(r, x);
    for (const r of data._nodes) has.set(r, n);
  }
  for (const r of rows) {
    if (mine && r._flags & (REACTIVE_DISPOSED | REACTIVE_ZOMBIE)) continue;
    // The base graph's is on screen until its pass commits (owner.ts `park`).
    r._parentComputed = has.get(r) ?? (mine ? r._parentComputed : n);
    if (!has.has(r)) r.dispose();
  }
}
/** The base graph's pass commits: a row it let go stays where the screen has
 * another execution. */
function rescue(data: Rows): void {
  const f = forkOf(data._node!);
  for (const r of (f && side(f)._list?._nodes) ?? [])
    if (r._flags & REACTIVE_ZOMBIE) unpark(data, r);
  settled.add(data);
}
/** Lists whose base graph committed in this flush: `_was` is what the screen had. */
const settled = new Set<Rows>();
/** The screen has `f`: the rows it had and `f` has not are disposed, whichever
 * execution has them. */
function shows(n: Node, f: Fork): void {
  const s = side(f),
    data: Rows = (n as any)._data,
    now = s._list!,
    had = s._shows ? (s._shows as Rows) : (data._was ?? data);
  if (had === now) return;
  s._shows = now;
  const has = new Set(now._nodes);
  let any = false;
  for (const r of had._nodes)
    if (!has.has(r) && !(r._flags & REACTIVE_DISPOSED)) {
      any = true;
      r._parentComputed = n;
      r.dispose();
    }
  if (any) lapse(data);
}
/** Marks the executions a disposed row is in. */
function lapse(data: Rows): void {
  const dead = (d: Rows): boolean => d._nodes.some(r => r._flags & REACTIVE_DISPOSED);
  if (dead(data)) engine._spend(data._node);
  for (const x of engine._besides(data._node!)) if (dead(side(x)._list!)) engine._spend(x);
}
/** What a row's item and index signals give in each execution is their place in
 * its arrangement. */
function settle(data: Rows): void {
  for (const x of engine._besides(data._node!)) {
    const d = side(x)._list!;
    for (let i = 0; i < d._len; i++) {
      if (d._rows) slot(data, x, d._rows[i], d._items![i]);
      if (d._indexes) slot(data, x, d._indexes[i], i);
    }
  }
}
/** Lists whose base graph has a row beside the one on screen: it takes that one, in a
 * flush after this one's display phase. */
const doubled = new Set<Node>();
function double(data: Rows, screen: Rows): void {
  const has = new Set(data._nodes);
  if (screen._nodes.every(r => has.has(r))) return;
  const shows = new Set(screen._nodes),
    at = byKey(data, [data]);
  for (const [k, rs] of byKey(data, [screen]))
    if (rs.some(r => !has.has(r[0])) && at.get(k)?.some(r => !shows.has(r[0])))
      return void doubled.add(data._node!);
}
function slot(data: Rows, x: Fork, s: Signal<any>, v: unknown): void {
  const el = s as Node;
  let f: Fork | null = engine._slot(el, x);
  if (!f) {
    if (el._pendingValue === NOT_PENDING && isSame(el, el._value, v)) return;
    f = engine._slot(el, x, true) as Fork;
    f._value = v;
    if (!engine._landing(x)) engine._differs(f);
  } else if (!isSame(el, newest(f), v)) setSignal(f, v);
  side(f)._maker = x;
  (side(x)._slots ??= new Set()).add(el);
}

/** What the engine asks of lists. */
const hooks: ListHooks = {
  _use: e => void (engine = e),
  _slots: n => {
    const d: Rows | undefined = (n as any)._data;
    return d ? ([...(d._rows ?? []), ...(d._indexes ?? [])] as Node[]) : [];
  },
  _rescue(n) {
    const d: Rows | undefined = (n as any)._data;
    if (d) rescue(d);
  },
  _shows: shows,
  _done() {
    for (const d of settled) d._was = undefined;
    settled.clear();
    for (const n of doubled) (enqueueSub(n), schedule());
    doubled.clear();
  },
  _end(o) {
    const x = o as Fork,
      d = side(x)._list;
    if (!d) return;
    side(x)._list = undefined;
    for (const s of side(x)._slots ?? []) {
      const f = forkOf(s);
      if (f && side(f)._maker === x) engine._drop(f);
    }
    release((side(x)._base as any)._data, d._nodes, true);
  }
};
export const useLists = (): void => installListHooks(hooks);
