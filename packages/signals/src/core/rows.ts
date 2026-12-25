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
import { context, ext, isSame, runWithOwner, setSignal } from "./core.js";
import type { Fork } from "./forks.js";
import { enqueueSub } from "./heap.js";
import { dispose, linkChild, markDisposal, unlink } from "./owner.js";
import {
  ahead,
  globalQueue,
  installListHooks,
  lists,
  schedule,
  txOf,
  type ListHooks,
  type Transaction
} from "./scheduler.js";
import type { Computed, Link, Root, Signal } from "./types.js";

// Lists under the display-ahead engine (forks.ts). Only map.ts imports this, and
// uses it only where that engine is: a bundle with one of the two has none of it.
type Node = Computed<any>;
const forkOf = (n: any): Fork | null => (n._config & CONFIG_FORKED ? n._x._fork : null);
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
  /** The base graph's arrangement. */
  _of?: Rows;
}
type Row = [node: Root, mapping: any, row?: Signal<any>, index?: Signal<number>, item?: any];

/** Lists that ran since they last committed. */
const running = new Set<Rows>();
/** Whether the running list pass is not the base graph's: it writes no row or index. */
export let beside = false;
/** A landed execution whose rows the running pass takes. */
let adopted: Fork | undefined;

function put(to: Rows, from: Rows, own?: unknown): Rows {
  to._len = from._len;
  to._mappings = from._mappings;
  to._nodes = own ? from._nodes.slice() : from._nodes;
  if (from._items) {
    to._items = from._items;
    if (from._rows) to._rows = own ? from._rows.slice() : from._rows;
    if (from._indexes) to._indexes = own ? from._indexes.slice() : from._indexes;
  } else to._offset = from._offset;
  return to;
}
const FALLBACK = {};
/** The rows of `d` by key, in order. */
function byKey(d: Rows): Map<unknown, Row[]> {
  const m = new Map<unknown, Row[]>();
  // An aborted fallback leaves its owner without a value.
  for (let i = 0; i < d._mappings.length; i++) {
    const k = d._len ? keyAt(d, d._items, i) : FALLBACK;
    const r: Row = [d._nodes[i], d._mappings[i], d._rows?.[i], d._indexes?.[i], d._items?.[i]];
    const at = m.get(k);
    at ? at.push(r) : m.set(k, [r]);
  }
  return m;
}
const keyAt = (d: Rows, items: any[] | undefined, i: number): unknown =>
  !items ? d._offset! + i : d._byIndex ? i : d._key ? d._key(items[i]) : items[i];

/** What `own`'s pass starts from: its rows, and after them those of `from` it
 * would otherwise make. A row on screen replaces one no screen has shown. */
function supply(
  data: Rows,
  own: Rows,
  from: Rows[],
  screen: Rows | null,
  a: any,
  len: number
): Rows {
  const d = put({ ...data, _was: undefined, _of: data }, own, true);
  d._mappings = d._mappings.slice();
  const items = d._items && (d._items = d._items.slice(0, d._len));
  const seen = new Set(d._nodes),
    pool = new Map<unknown, Row[]>();
  const set = (i: number, r: Row): void => {
    d._nodes[i] = r[0];
    d._mappings[i] = r[1];
    // A fallback has neither.
    if (r[2]) d._rows![i] = r[2];
    if (r[3]) d._indexes![i] = r[3];
  };
  if (screen) {
    const shows = new Set(screen._nodes);
    const at = byKey(screen);
    for (let i = 0; i < d._nodes.length; i++)
      if (!shows.has(d._nodes[i])) {
        const r = at.get(d._len ? keyAt(d, items, i) : FALLBACK)?.find(r => !seen.has(r[0]));
        if (r) (set(i, r), seen.add(r[0]));
      }
  }
  const have = byKey(d);
  for (const o of from)
    for (const [k, rs] of byKey(o))
      for (const r of rs)
        if (!seen.has(r[0])) {
          seen.add(r[0]);
          const at = pool.get(k);
          at ? at.push(r) : pool.set(k, [r]);
        }
  if (!pool.size) return d;
  if (!items) {
    // A window is one run of indexes: from the first there is, as far as it goes.
    const [n, first] = [a as number, len],
      all: Row[] = [];
    let start = 0;
    if (n > 0) {
      for (let i = first; i < first + n; i++) {
        const r = have.get(i)?.[0] ?? pool.get(i)?.[0];
        if (r) (all.length || (start = i), all.push(r));
        else if (all.length) break;
      }
      if (!all.length) return d;
    } else {
      const r = have.get(FALLBACK)?.[0] ?? pool.get(FALLBACK)?.[0];
      if (!r) return d;
      all.push(r);
    }
    d._nodes = all.map(r => r[0]);
    d._mappings = all.map(r => r[1]);
    d._offset = start;
    d._len = n > 0 ? all.length : 0;
    return d;
  }
  if (!len) {
    const r = d._len ? pool.get(FALLBACK)?.[0] : null;
    if (r) {
      d._len = 0;
      d._items = [];
      d._nodes = [r[0]];
      d._mappings = [r[1]];
      if (d._rows) d._rows = [];
      if (d._indexes) d._indexes = [];
    }
    return d;
  }
  const next: Row[] = [];
  for (let i = 0; i < len; i++) {
    const k = keyAt(d, a, i);
    if (d._len && have.get(k)?.shift()) continue;
    const r = pool.get(k)?.shift();
    if (r) next.push(r);
  }
  if (!next.length) return d;
  if (!d._len) {
    d._nodes = [];
    d._mappings = [];
  }
  for (const r of next) {
    items.push(r[4]);
    set(d._len++, r);
  }
  return d;
}

/** What the screen has of a list whose base pass is not committed. */
const committed = (d: Rows, n: Node): Rows | undefined =>
  n._config & (CONFIG_HELD | CONFIG_STAGED) ? d._was : undefined;
/** The list's pass edits its bookkeeping in place, which the screen may still have. */
export function keepWindow(d: Rows): void {
  if (beside) return;
  d._nodes = d._nodes.slice();
  if (d._rows) d._rows = d._rows.slice();
  if (d._indexes) d._indexes = d._indexes.slice();
}
function runAs(data: Rows, as: boolean, d: Rows, pass: any, a: any, b: number): void {
  const was = beside;
  beside = as;
  try {
    runWithOwner(data._owner, pass.bind(d, a, b));
  } finally {
    beside = was;
  }
}
const keep = (): void => {};
/** Runs a list's pass over the running execution's arrangement. */
export function arrange(data: Rows, pass: (...args: any[]) => void, a: any, b: number): any[] {
  if (lists === null) installListHooks(hooks);
  const c = context as Node as Fork,
    n = (c._base ?? c) as Node,
    mine = !!c._base,
    on = committed(data, n);
  data._node = n;
  // Created outside a flush, it is on screen at once.
  if (!on && !mine && (globalQueue._running || !(n._statusFlags & STATUS_UNINITIALIZED))) {
    data._was = put({ _key: data._key, _byIndex: data._byIndex } as Rows, data);
    running.add(data);
  }
  const others = ahead!._busy() || adopted ? ahead!._besides(n) : [];
  if (!mine && !on && !others.length && !adopted) {
    // Created by a pass beside the base graph's, it is not one.
    if (beside) runAs(data, false, data, pass, a, b);
    else runWithOwner(data._owner, pass.bind(data, a, b));
    return data._mappings;
  }
  const shows = on ?? data,
    f = forkOf(n)?._list,
    own = mine ? (c._list ?? (!ahead!._landing(c) && shows)) || (f ?? shows) : data,
    from = others.filter(x => x !== c).map(x => x._list!),
    screen = mine && !ahead!._landing(c) ? null : (adopted?._list ?? f ?? on ?? null);
  if (adopted) from.unshift(adopted._list!);
  // The screen takes no row that no screen has shown (F-7).
  const work = supply(
    data,
    own,
    mine && !ahead!._landing(c) ? [shows] : [shows, ...from, data],
    screen,
    a,
    b
  );
  // No row is this pass's to dispose: `release` says what goes.
  const kept = work._nodes.slice();
  for (const r of kept) r.dispose = keep;
  try {
    runAs(data, mine, work, pass, a, b);
  } catch (e) {
    const r: any = !work._mappings.length && work._nodes[0];
    if (r && !kept.includes(r)) dispose(r);
    throw e;
  } finally {
    for (const r of kept) r.dispose = data._owner.dispose;
    data._owner._parentComputed = n;
  }
  const old = new Set(own === data || c._list ? own._nodes : []);
  if (mine) c._list = work;
  else put(data, work);
  work._nodes.forEach((r, i) => {
    if (old.delete(r) || mine) return;
    // Taken where it was already due, the pass saw no move.
    if (i < work._len && work._indexes) setSignal(work._indexes[i], i);
    enroll(data, r);
  });
  for (const r of old) release(data, r, mine ? c : null);
  settle(data);
  if (mine && !ahead!._landing(c)) double(data, work);
  return work._mappings;
}

/** The base graph takes row `r`: one it had let go, or one another execution made. */
function enroll(data: Rows, r: Root): void {
  const n = data._node!,
    nodes = ahead!._subtree(r as any).slice(1),
    again = new Set<Node>();
  if (r._flags & REACTIVE_ZOMBIE) {
    unpark(data, r);
    // What it missed while the hold did without it.
    for (const o of nodes) {
      if (ahead!._missed(o)) again.add(o);
      for (let d = o._deps; d; d = d._nextDep) if (d._dep._config & CONFIG_HELD) again.add(o);
    }
  }
  const made = isDisplay(n) ? [] : nodes.filter(o => isDisplay(o) && !(o as Fork)._base);
  for (const o of made) if (!ahead!._stood(o as Fork)) again.add(o);
  for (const o of made) {
    o._config &= ~CONFIG_DISPLAY;
    for (let d = o._deps; d; d = d._nextDep) {
      const b = (d._dep as Fork)._base;
      if (b) repoint(d, b);
    }
  }
  r._parentComputed = n;
  for (const o of again) enqueueSub(o);
  if (again.size) schedule();
}
/** Link `d` reads `b`. */
function repoint(d: Link, b: Node): void {
  const s = d._dep as any;
  if (d._prevSub) d._prevSub._nextSub = d._nextSub;
  else s._subs = d._nextSub;
  if (d._nextSub) d._nextSub._prevSub = d._prevSub;
  else s._subsTail = d._prevSub;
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
/** An execution lets go of row `r` (`x`, or the base graph's): it goes with the
 * last arrangement that has it. */
function release(data: Rows, r: Root, x: Node | null): void {
  if (r._flags & REACTIVE_DISPOSED) return;
  const n = data._node!;
  if (x) {
    if (r._flags & REACTIVE_ZOMBIE) return;
    if (data._nodes.includes(r)) return;
    for (const o of ahead!._besides(n))
      if (o !== x && o._list!._nodes.includes(r)) {
        if (r._parentComputed === x) r._parentComputed = o;
        return;
      }
    if (!committed(data, n)?._nodes.includes(r)) return ((r._parentComputed = x), r.dispose());
  }
  // On screen until the base graph's pass commits.
  unlink(r);
  r._flags |= REACTIVE_ZOMBIE;
  r._parent = n;
  markDisposal(r);
  const e = ext(n) as any;
  r._nextSibling = e._pendingFirstChild;
  e._pendingFirstChild = r;
}
/** The base graph's pass commits: a row it let go stays where another execution
 * has it. */
function rescue(data: Rows): void {
  for (const x of ahead!._besides(data._node!))
    for (const r of x._list!._nodes) if (r._flags & REACTIVE_ZOMBIE) unpark(data, r);
  data._was = undefined;
}
/** What a row's item and index signals give in each execution is their place in
 * its arrangement. */
function settle(data: Rows): void {
  for (const x of ahead!._besides(data._node!)) {
    const d = x._list!;
    for (let i = 0; i < d._len; i++) {
      if (d._rows) slot(data, x, d._rows[i], d._items![i]);
      if (d._indexes) slot(data, x, d._indexes[i], i);
    }
  }
}
/** Lists whose base graph has a row beside the one on screen: it takes that one. */
const doubled = new Set<Node>();
function double(data: Rows, screen: Rows): void {
  const at = byKey(data),
    has = new Set(data._nodes),
    shows = new Set(screen._nodes);
  for (const [k, rs] of byKey(screen))
    if (rs.some(r => !has.has(r[0])) && at.get(k)?.some(r => !shows.has(r[0])))
      doubled.add(data._node!);
}
function slot(data: Rows, x: Fork, s: Signal<any>, v: unknown): void {
  const el = s as Node,
    has = ahead!._slot(el, x);
  if (!has) {
    if (el._pendingValue === NOT_PENDING && isSame(el, el._value, v)) return;
    (el as any)._by = data._node;
    const f = ahead!._slot(el, x, true)!;
    f._value = v;
    f._maker = x;
    (x._slots ??= new Set()).add(el);
    if (!ahead!._landing(x)) ahead!._differs(f);
  } else {
    if (has._maker !== x) ((has._maker = x), (x._slots ??= new Set()).add(el));
    if (!isSame(el, newest(has), v)) setSignal(has, v);
  }
}

/** What the engine asks of lists. */
const hooks: ListHooks = {
  _slots(n) {
    for (const d of running)
      if (d._node === n) return [...(d._rows ?? []), ...(d._indexes ?? [])] as Node[];
    return [];
  },
  _rescue(t) {
    for (const d of running)
      if ((d._node!._config & CONFIG_HELD ? txOf(d._node!) : null) === t) rescue(d);
  },
  _adopts: p => void (adopted = p as Fork | undefined),
  _done() {
    for (const d of running)
      if (!(d._node!._config & (CONFIG_HELD | CONFIG_STAGED)))
        (running.delete(d), (d._was = undefined));
    for (const n of doubled) enqueueSub(n);
    if (doubled.size) schedule();
    doubled.clear();
  },
  _end(o) {
    const x = o as Fork,
      d = x._list;
    if (!d) return;
    x._list = undefined;
    for (const s of x._slots ?? []) {
      const f = forkOf(s);
      if (f?._maker === x) ahead!._drop(f);
    }
    for (const r of d._nodes) release(d._of!, r, x);
  }
};
