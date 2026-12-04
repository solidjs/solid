// The rows of a keyed list map while a guess is out (F-11, F-1).
//
// A list map keeps a table of rows outside its node's value. A node can be
// passed in more than one world at a time — the screen's, a lane's frame that
// has not shown yet, a hold's — and each world's pass diffs a table of its own:
// a copy of the table it starts from, sharing that table's rows. A row is
// disposed when no table references it. A row two worlds share is one the
// screen built: a hold's pass takes the screen's row for an item it has too,
// and when the screen needs an item only a hold has built (born held, its runs
// waiting for the hold), the screen builds its own and the hold's table takes
// that one. A table goes when the engine disposes the frame of the pass that
// built it; the table whose rows the node then shows becomes the screen's.

import { EFFECT_RENDER } from "./constants.js";
import { screening } from "./core.js";
import { installLeftHook, installMapHooks, lent } from "./lane-hook.js";
import { cleanup, getOwner } from "./owner.js";
import { flushTransaction, globalQueue, schedule } from "./scheduler.js";

type Table = any;
type Rec = {
  /** The user's map. */
  map: (item: any, index?: any) => any;
  node: any;
  /** The table the screen shows. */
  S: Table;
  /** A lane's frame that has not shown yet. */
  L: Table | null;
  /** A hold's table: what its last pass built, or what showed when a lane first changed the list. */
  H: Table | null;
  retired: [Table, number][];
  queued: boolean;
};
const recs = new WeakMap<object, Rec>();
const byNode = new WeakMap<object, Rec>();
/** References to a row beyond the first. */
const refs = new WeakMap<object, number>();
/** Rows a hold's pass built: their runs wait for that hold. */
const held = new WeakSet<object>();

function retain(o: any): void {
  o && refs.set(o, (refs.get(o) || 0) + 1);
}
function drop(o: any): void {
  const n = refs.get(o);
  n ? refs.set(o, n - 1) : o.dispose();
}
const alive = (t: Table | null): t is Table => !!t && !t._dead;

/** A table for a pass of its own, starting from `base` and sharing its rows. */
function copy(r: Rec, base: Table, screen: boolean): Table {
  const t = {
    ...base,
    _items: base._items && base._items.slice(),
    // (Its pass replaces the array when the rows change: until then it is the same value, F-11.)
    _mappings: base._mappings,
    _nodes: base._nodes.slice(),
    _indexes: base._indexes && base._indexes.slice(),
    _rows: base._rows && base._rows.slice(),
    _g: 0,
    _dead: false,
    _screen: screen
  };
  t._map = row.bind(null, r, t);
  for (let i = 0; i < t._nodes.length; i++) retain(t._nodes[i]);
  return t;
}

/** The row for an item new to table `t`: another table's when the screen built it. */
function row(r: Rec, t: Table, a: any, b?: any): any {
  const own = getOwner()!,
    // With row signals the mapper is handed accessors: the item comes beside them.
    item = t._rows ? lent.item : a;
  for (const o of t._screen ? [r.L, r.S, r.H] : [r.L, r.S]) {
    if (!alive(o) || o === t) continue;
    // The same row: the same slot, the same key, or the same item.
    // (`repeat`: the same global index.)
    const k = t._count
      ? a - o._offset
      : t._byIndex
        ? lent.j
        : t._key
          ? o._items.findIndex((x: any) => t._key(x) === t._key(item))
          : o._items.indexOf(item);
    if (k < 0 || k >= o._len) continue;
    const there = o._nodes[k];
    if (held.has(there)) {
      // Its signals are the hold's row's: each world keeps its own row.
      if (t._indexes || t._rows) break;
      // Built by a hold: the screen builds its own, and the hold's table takes it.
      const m = r.map(a);
      drop(there);
      retain((o._nodes[k] = own));
      o._mappings[k] = m;
      return m;
    }
    retain(there);
    cleanup(() => drop(there));
    lent.i = o._indexes ? o._indexes[k] : null;
    lent.r = o._rows ? o._rows[k] : null;
    return o._mappings[k];
  }
  if (!t._screen && flushTransaction) held.add(own);
  return r.map(a, b);
}

/** Tables whose frame the engine disposed go; the one the node shows is the screen's. */
function settle(r: Rec): void {
  r.queued = false;
  const dead: Table[] = [];
  for (const [t, g] of r.retired.splice(0))
    if (t._g === g && !t._dead) ((t._dead = true), dead.push(t));
  // The table whose rows the node shows is the screen's; the one it replaces goes.
  const v = r.node._value;
  let next: Table | null =
    alive(r.L) && r.L._mappings === v ? r.L : alive(r.H) && r.H._mappings === v ? r.H : null;
  if (!next && r.S._dead) next = alive(r.L) ? r.L : alive(r.H) ? r.H : null;
  if (next) {
    if (!r.S._dead) ((r.S._dead = true), dead.push(r.S));
    r.S = next;
    next._screen = true;
    if (r.L === next) r.L = null;
    else r.H = null;
  }
  if (r.L && r.L._dead) r.L = null;
  if (r.H && r.H._dead) r.H = null;
  for (const t of dead) for (let i = 0; i < t._nodes.length; i++) t._nodes[i] && drop(t._nodes[i]);
}
function retire(r: Rec, t: Table, g: number): void {
  r.retired.push([t, g]);
  look(r);
}
/** Settle once this round's values are in: a table a pass built may be the screen's by then. */
function look(r: Rec): void {
  if (!r.queued) {
    r.queued = true;
    globalQueue.enqueue(EFFECT_RENDER, () => settle(r));
    schedule();
  }
}

/** Installed with optimistic writes (guesses.ts). */
export const installRows = (): void => {
  // A confirmed guess: the node committed the rows its lane showed, so the
  // snapshot kept for its hold commits nothing (F-1).
  installLeftHook(n => {
    const r = byNode.get(n);
    if (r && alive(r.H) && !r.H._g && r.node._value === r.S._mappings) retire(r, r.H, 0);
  });
  installMapHooks(data => {
    const node = getOwner() as any,
      screen = screening();
    let r = recs.get(data);
    if (!r) {
      recs.set(
        data,
        (r = { map: data._map, node, S: data, L: null, H: null, retired: [], queued: false })
      );
      data._g = 0;
      data._screen = true;
      byNode.set(node, r);
    }
    let t: Table;
    if (screen) {
      // What showed before the lane changed the list is what its hold commits until it passes (F-11).
      if (!alive(r.H)) r.H = copy(r, r.S, false);
      const old = r.L;
      t = r.L = copy(r, alive(old) ? old : r.S, true);
    } else if (flushTransaction || alive(r.L) || alive(r.H)) {
      const old = r.H;
      t = r.H = copy(r, alive(old) ? old : r.S, false);
      // A table no pass built (the snapshot above) has no frame to go with.
      if (alive(old) && !old._g) retire(r, old, 0);
    } else t = r.S;
    const g = ++t._g;
    // (Not for a pass that diffs the screen's table in place: with no guess out
    // the map is passed as it always was.)
    if (t !== r.S) (cleanup(() => retire(r!, t, g)), look(r));
    // After the copy: a frame disposed just before its own next pass still lends its rows.
    settle(r);
    return t;
  }, drop);
};
