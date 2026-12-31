import { setStrictRead } from "./core/core.js";
import { CONFIG_HELD, EFFECT_RENDER, STATUS_UNINITIALIZED } from "./core/constants.js";
import { disposeChildren } from "./core/owner.js";
import { laneStageHook, passLane } from "./core/scheduler.js";
import {
  computed,
  CONFIG_AUTO_DISPOSE,
  createOwner,
  getOwner,
  NOT_PENDING,
  runWithOwner,
  setSignal,
  signal,
  type Owner,
  type Root,
  type Signal
} from "./core/index.js";
import { accessor, type Accessor } from "./signals.js";
import { attrHooks } from "./core/attribution-hooks.js";
import { diffLists } from "./list-diff.js";
import { $TRACK } from "./store/types.js";

export type Maybe<T> = T | void | null | undefined | false;

/**
 * Reactively maps an array, reusing the previously-mapped value for unchanged
 * items.
 *
 * The callback shape follows the keying mode:
 * - default / `keyed: true` receives `(item, index)` where `item` is the raw
 *   row value and `index` is an accessor.
 * - `keyed: false` receives `(item, index)` where `item` is an accessor and
 *   `index` is a stable number.
 * - `keyed: item => key` receives accessors for both arguments.
 *
 * This is the underlying helper that powers `<For>`. App code should use
 * `<For>` directly; reach for `mapArray` when implementing custom list
 * components.
 *
 * - `options.keyed` — `true` (default for primitives) compares by identity;
 *   `false` falls back to index-only mapping; pass a function `(item) => key`
 *   for stable identity by extracted key.
 * - `options.fallback` — accessor returning a value to show when the input is
 *   empty.
 *
 * @example
 * ```ts
 * const view = mapArray(
 *   items,
 *   (item, index) => `${index()}: ${item.label}`,
 *   { fallback: () => "no items" }
 * );
 * ```
 *
 * @description https://docs.solidjs.com/reference/solid-js/advanced/jsx-component-primitives/map-array
 */
export function mapArray<Item, MappedItem>(
  list: Accessor<Maybe<readonly Item[]>>,
  map: (value: Item, index: Accessor<number>) => MappedItem,
  options?: { keyed?: true; fallback?: Accessor<any>; name?: string }
): Accessor<MappedItem[]>;
export function mapArray<Item, MappedItem>(
  list: Accessor<Maybe<readonly Item[]>>,
  map: (value: Accessor<Item>, index: number) => MappedItem,
  options: { keyed: false; fallback?: Accessor<any>; name?: string }
): Accessor<MappedItem[]>;
export function mapArray<Item, MappedItem>(
  list: Accessor<Maybe<readonly Item[]>>,
  map: (value: Accessor<Item>, index: Accessor<number>) => MappedItem,
  options: { keyed: (item: Item) => any; fallback?: Accessor<any>; name?: string }
): Accessor<MappedItem[]>;
export function mapArray<Item, MappedItem>(
  list: Accessor<Maybe<readonly Item[]>>,
  map:
    | ((value: Item, index: Accessor<number>) => MappedItem)
    | ((value: Accessor<Item>, index: number) => MappedItem)
    | ((value: Accessor<Item>, index: Accessor<number>) => MappedItem),
  options?: { keyed?: boolean | ((item: Item) => any); fallback?: Accessor<any>; name?: string }
): Accessor<MappedItem[]> {
  const keyed = options?.keyed;
  const wrappedMap =
    __DEV__ && options?.name
      ? (((...args: any[]) => {
          setStrictRead(options!.name!);
          try {
            return (map as any)(...args);
          } finally {
            setStrictRead(false);
          }
        }) as typeof map)
      : map;
  const data: MapData<Item, MappedItem> = {
    _owner: createOwner(),
    _len: 0,
    _list: list,
    _items: [],
    _map: wrappedMap,
    _mappings: [],
    _nodes: [],
    _key: keyed === false ? byPosition : keyed === true ? undefined : keyed,
    _indexes: map.length > 1 && keyed !== false,
    _fallback: options?.fallback
  };
  const node = computed(
    updateKeyedMap.bind(data as MapData<unknown, unknown>),
    __OBSERVE__ && options?.name ? { name: options.name } : undefined
  );
  node._config &= ~CONFIG_AUTO_DISPOSE;
  return accessor(node);
}

const pureOptions = __DEV__ ? { ownedWrite: true } : undefined;
/** `keyed: false`: all items share one key, so rows pair by position. */
const byPosition = () => 0;

// Exception safety (#2903): a map callback can throw NotReadyError mid-pass
// (async read), and the computed re-runs the whole pass after settle. Every
// pass therefore STAGES its work — new rows are created into temp arrays and
// removals are deferred — and commits to `this` only after every mapper
// succeeded. An aborted pass disposes just the owners it created and leaves
// `_items`/`_mappings`/`_nodes`/`_len` exactly as they
// were, so the retry diffs against uncorrupted state. Consequence of the
// strong-abort ordering: removed rows now dispose AFTER the pass's new rows
// are created (you cannot destroy state before knowing the pass will land).

// Checks the row itself, not `_items`: an aborted pass can leave a row written or staged.
const writeRow = <Item>(row: Signal<Item>, v: Item) =>
  (row._value === v && row._pendingValue === NOT_PENDING) || setSignal(row, v);

function updateKeyedMap<Item, MappedItem>(this: MapData<Item, MappedItem>): any[] {
  // Untracked reads inside the internal owner resolve via _parentComputed:
  // routed through the node, a store-proxy lookup sees pending writes (not a
  // stale _value) and an async read in a row callback registers the node as
  // the flight's reader (pending tracking + post-settle retry) instead of
  // vanishing. Set per pass: the first pass runs inside `computed()`, before
  // the node exists to the caller.
  (this._owner as Root)._parentComputed = getOwner() as Root["_parentComputed"];
  let newItems = this._list() || [];
  (newItems as any)[$TRACK]; // top level tracking (a store array's container node)
  newItems.length;
  laneRows(this);
  runWithOwner(this._owner, (updateKeyedRows<Item, MappedItem>).bind(this, newItems));

  return this._mappings;
}

/** 1: a binding born held that never ran; 2: a binding that ran (the row has
 * shown). */
function bindings(o: Owner, s: number): number {
  for (let c: any = o._firstChild; c !== null; c = c._nextSibling)
    s = bindings(
      c,
      c._type !== EFFECT_RENDER
        ? s
        : c._statusFlags & STATUS_UNINITIALIZED
          ? s | (c._config & CONFIG_HELD && 1)
          : s | 2
    );
  return s;
}

/** A row a held pass mounted is that hold's: its bindings are born held and
 * run at its commit (F-7). A row that has shown is never dropped, whatever a
 * hold mounted inside it since. A lane pass's rows are the lane's (F-6), so the
 * lane mounts its own in that row's place rather than show one whose
 * bindings never ran (F-1, #5192). Held rows are new ones, so in the
 * positional modes they sit at the window's ends and every other row keeps
 * its index. Lanes only: a build without them folds the body away. */
function laneRows(d: any): void {
  if (!laneStageHook || passLane === null || !(d._owner._parentComputed._config & CONFIG_HELD))
    return;
  let k = 0,
    all: any[] | undefined;
  for (let i = 0; i < d._len; i++) {
    if (bindings(d._nodes[i], 0) === 1) {
      // Never shown: it dies now, no zombie.
      disposeChildren(d._nodes[i], true);
      // `_mappings` is the value the list's readers hold: never edited in place.
      all ||= [d._items, d._nodes, (d._mappings = d._mappings.slice())];
      k || (d._offset >= 0 && d._offset++);
    } else {
      if (all) for (const a of all) a && (a[k] = a[i]);
      k++;
    }
  }
  if (all) {
    for (const a of all) a && (a.length = k);
    d._len = k;
  }
}

// Not a per-call closure: V8 drops a dead closure's optimized code at each major GC.
function updateKeyedRows<Item, MappedItem>(
  this: MapData<Item, MappedItem>,
  list: readonly Item[]
): void {
  // The next pass's `_items`, taken first: a store list answers each read of a slot through a trap.
  const items = list.slice(0),
    nodes = this._nodes,
    was = this._mappings,
    rows = nodes.slice(),
    mapped = was.slice(),
    take = (i: number, j: number) => {
      rows[j] = nodes[i];
      mapped[j] = was[i];
    },
    left: number[] = [],
    fresh: number[] = [],
    // The fallback is a row of its own, for an item no list has.
    old: any[] = nodes.length > this._len ? [byPosition] : this._items,
    next: any[] = items.length || !this._fallback ? items : [byPosition],
    key = this._len && items.length && this._key,
    keyOf = (item: any) => (key ? key(item) : item);
  rows.length = mapped.length = next.length;
  diffLists(old, next, left, fresh, take, key as any);

  // Every row matched in place: the mapped array keeps its identity, so its readers do not re-run.
  if (left.length + fresh.length) {
    const created: Row[] = [],
      createdItems: Item[] = [],
      byKey = new Map<any, number | undefined>(),
      after: (number | undefined)[] = [],
      mapper = (j: number) =>
        next !== items
          ? this._fallback!()
          : this._map(
              this._key ? accessor((rows[j]._row = signal(items[j], pureOptions))) : items[j],
              this._key === byPosition
                ? j
                : this._indexes
                  ? accessor((rows[j]._index = signal(j, pureOptions)))
                  : undefined
            );
    let k: number | undefined, id: any;
    // Equal keys pair in order.
    for (k = fresh.length && left.length; k--; ) {
      after[k] = byKey.get((id = keyOf(old[left[k]])));
      byKey.set(id, k);
    }
    // Staged: a mapper that throws (an async read) leaves the live rows as they were (#2903).
    try {
      for (const j of fresh)
        if ((k = byKey.get((id = keyOf(next[j])))) !== undefined) {
          byKey.set(id, after[k]);
          take(left[k], j);
          left[k] = -1;
        } else {
          created.push((rows[j] = createOwner()));
          if (__OBSERVE__ && attrHooks !== null) createdItems.push(next[j]);
          mapped[j] = (runWithOwner as any)(rows[j], mapper, j);
        }
    } catch (err) {
      for (const row of created) disposeChildren(row, true);
      throw err;
    }
    this._nodes = rows;
    this._mappings = mapped;
    if (__OBSERVE__ && attrHooks !== null && this._len && items.length && createdItems.length) {
      const removedItems = left.filter(i => i >= 0).map(i => old[i]);
      if (removedItems.length)
        attrHooks.listChurn(
          this._owner._parentComputed!,
          removedItems,
          createdItems,
          items.length,
          !!this._key
        );
    }
  }
  this._items = items;
  this._len = items.length;
  if (this._key || this._indexes)
    for (let j = 0; j < items.length; j++) {
      const row = this._nodes[j];
      row._row && writeRow(row._row, items[j]);
      row._index && writeRow(row._index, j);
    }
  for (const i of left) i < 0 || nodes[i].dispose();
}

/**
 * Reactively renders a callback `count` times, reusing previously-rendered
 * entries when only the count changes. Underlying helper for `<Repeat>`.
 *
 * - `options.from` — start index (default `0`); useful for offset/windowed
 *   rendering.
 * - `options.fallback` — accessor returning a value to show when count is `0`.
 *
 * @example
 * ```ts
 * const view = repeat(count, i => `Item ${i}`, { fallback: () => "empty" });
 * ```
 *
 * @description https://docs.solidjs.com/reference/solid-js/advanced/jsx-component-primitives/repeat
 */
export function repeat(
  count: Accessor<number>,
  map: (index: number) => any,
  options?: {
    from?: Accessor<number | undefined>;
    fallback?: Accessor<any>;
    name?: string;
  }
): Accessor<any[]> {
  const wrappedMap =
    __DEV__ && options?.name
      ? (i: number) => {
          setStrictRead(options!.name!);
          try {
            return map(i);
          } finally {
            setStrictRead(false);
          }
        }
      : map;
  const data: RepeatData = {
    _owner: createOwner(),
    _len: 0,
    _offset: 0,
    _count: count,
    _map: wrappedMap,
    _nodes: [],
    _mappings: [],
    _from: options?.from,
    _fallback: options?.fallback
  };
  const node = computed(updateRepeat.bind(data));
  node._config &= ~CONFIG_AUTO_DISPOSE;
  return accessor(node);
}

// Same staged-commit discipline as `updateKeyedMap` (#2903): the retained
// window overlap is copied into fresh arrays, missing indexes are created
// into them, and `this` is only touched — including disposal of rows leaving
// the window — after every `_map` call succeeded. A NotReadyError mid-pass
// disposes only the owners this pass created and leaves prior state intact
// for the post-settle retry. The overlap math also subsumes the previous
// disjoint-window/front-clear/end-clear/shift special cases.
function updateRepeat<MappedItem>(this: RepeatData<MappedItem>): any[] {
  // As in updateKeyedMap: the node is the row callbacks' reader, per pass.
  (this._owner as Root)._parentComputed = getOwner() as Root["_parentComputed"];
  const newLen = this._count();
  const from = this._from?.() || 0;
  laneRows(this);
  runWithOwner(this._owner, (updateRepeatRows<MappedItem>).bind(this, newLen, from));
  return this._mappings;
}

// Not a per-call closure: V8 drops a dead closure's optimized code at each major GC.
function updateRepeatRows<MappedItem>(
  this: RepeatData<MappedItem>,
  newLen: number,
  from: number
): void {
  if (!(newLen > 0)) {
    if (this._len !== 0) {
      for (const n of this._nodes) n.dispose();
      this._nodes = [];
      this._mappings = [];
      this._len = 0;
      // Reset offset to match the cleared data (#2767, repro 2).
      this._offset = 0;
    }
    if (this._fallback && !this._mappings.length) {
      // an aborted fallback attempt leaves an owner without a mapping;
      // dispose it before re-creating (never shown: it dies now, no zombie)
      this._nodes[0] && disposeChildren(this._nodes[0], true);
      this._mappings[0] = runWithOwner<MappedItem>(
        (this._nodes[0] = createOwner()),
        this._fallback
      );
    }
    return;
  }
  const to = from + newLen;
  const prevTo = this._offset + this._len;
  // Retained overlap [keepStart, keepEnd) in global indexes; empty when the
  // windows are disjoint or when coming from empty/fallback.
  const keepStart = Math.max(from, this._offset);
  const keepEnd = Math.min(to, prevTo);

  const mappings: MappedItem[] = new Array(newLen);
  const nodes: Root[] = new Array(newLen);
  for (let i = keepStart; i < keepEnd; i++) {
    nodes[i - from] = this._nodes[i - this._offset];
    mappings[i - from] = this._mappings[i - this._offset];
  }
  try {
    for (let i = from; i < to; i++) {
      if (i >= keepStart && i < keepEnd) continue;
      mappings[i - from] = runWithOwner<MappedItem>((nodes[i - from] = createOwner()), () =>
        this._map(i)
      )!;
    }
  } catch (err) {
    for (let i = from; i < to; i++)
      if ((i < keepStart || i >= keepEnd) && nodes[i - from])
        disposeChildren(nodes[i - from], true);
    throw err;
  }

  // commit: dispose the previous fallback or the rows leaving the window
  if (this._len === 0) this._nodes[0]?.dispose();
  else
    for (let i = this._offset; i < prevTo; i++)
      if (i < from || i >= to) this._nodes[i - this._offset].dispose();
  this._mappings = mappings;
  this._nodes = nodes;
  this._offset = from;
  this._len = newLen;
}

interface RepeatData<MappedItem = any> {
  _owner: Root;
  _len: number;
  _count: Accessor<number>;
  _map: (index: number) => MappedItem;
  _mappings: MappedItem[];
  _nodes: Root[];
  _offset: number;
  _from?: Accessor<number | undefined>;
  _fallback?: Accessor<any>;
}

/** A row's owner, with the signals behind its accessors. */
interface Row extends Root {
  _row?: Signal<any>;
  _index?: Signal<number>;
}

interface MapData<Item = any, MappedItem = any> {
  _owner: Root;
  _len: number;
  _list: Accessor<Maybe<readonly Item[]>>;
  _items: Item[];
  _mappings: MappedItem[];
  _nodes: Row[];
  _map: (value: any, index: any) => any;
  /** Pairs rows by what it returns; by identity without one. */
  _key?: (item: any) => any;
  _indexes: boolean;
  _fallback?: Accessor<any>;
}
