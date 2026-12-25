import { setStrictRead } from "./core/core.js";
import {
  CONFIG_HELD,
  EFFECT_RENDER,
  REACTIVE_DISPOSED,
  REACTIVE_ZOMBIE,
  STATUS_UNINITIALIZED
} from "./core/constants.js";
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
  const keyFn = typeof options?.keyed === "function" ? options.keyed : undefined;
  const indexes = map.length > 1;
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
    _key: keyFn,
    _rows: keyFn || options?.keyed === false ? [] : undefined,
    _indexes: indexes && options?.keyed !== false ? [] : undefined,
    _byIndex: options?.keyed === false,
    _fallback: options?.fallback
  };
  const node = computed(
    updateKeyedMap.bind(data as MapData<unknown, unknown>),
    __OBSERVE__ && options?.name ? { name: options.name } : undefined
  );
  node._config &= ~CONFIG_AUTO_DISPOSE;
  return accessor(node);
}

const pureOptions = { ownedWrite: true };

// Exception safety (#2903): a map callback can throw NotReadyError mid-pass
// (async read), and the computed re-runs the whole pass after settle. Every
// pass therefore STAGES its work — new rows are created into temp arrays and
// removals are deferred — and commits to `this` only after every mapper
// succeeded. An aborted pass disposes just the owners it created and leaves
// `_items`/`_mappings`/`_nodes`/`_rows`/`_indexes`/`_len` exactly as they
// were, so the retry diffs against uncorrupted state. Consequence of the
// strong-abort ordering: removed rows now dispose AFTER the pass's new rows
// are created (you cannot destroy state before knowing the pass will land).

/** SMALL-MOVE fast path (jfb-reorder profile, 2026-09-02): rotates, swaps,
 * small displacements, and removals leave a keyed window that is the old
 * window SHIFTED, with 32-or-fewer genuinely displaced identities — but the
 * general diff pays O(newLen) regardless (window key-map, four full-length
 * staged arrays, element-copied prefix/suffix): ~50-140µs/op on 1000 rows
 * against ~20µs of actual DOM work.
 *
 * Scoped to the PLAIN identity-keyed mode (no row signals, no index
 * accessors — the hot For shape); other modes keep the general path, which
 * halves this function's size for the same benchmark wins.
 *
 * PHASE 1 (scan, zero allocation beyond two small ledgers): a two-pointer
 * walk records ALIGNED RUNS — at most ledger+1 — realigning at boundaries
 * with bounded lookahead (interleaved splices stack shift offsets past
 * single-step). A compare BUDGET bails hopeless shapes (reverse, shuffle)
 * almost immediately. PHASE 2 (commit, success only): slice() the live
 * arrays (native memcpy keeps the fresh-identity contract downstream change
 * propagation relies on), copy only shifted runs, patch displaced pairs,
 * dispose leftover sources (dif < 0). Unmatched destinations (replacements,
 * insertions) bail with nothing staged. Kept OUT of updateKeyedMap:
 * inlining deoptimized the general path (JIT function-size budget). */
/** Dev-only engagement counter (tests prove the fast path actually ran). */
let smallMoveHits = 0;
/** @internal */
export function __smallMoveHits(): number {
  return smallMoveHits;
}

function trySmallMove<Item, MappedItem>(
  data: MapData<Item, MappedItem>,
  newItems: Item[],
  newLen: number,
  start: number
): boolean {
  const oldItems = data._items;
  const oldEnd = data._len - 1;
  const srcPos: number[] = [];
  const dstPos: number[] = [];
  const runs: number[] = []; // flat triples: oldStart, newStart, length
  let budget = 256;
  let i = start;
  let j = start;
  while (i <= oldEnd && j <= newLen - 1) {
    const oldItem = oldItems[i];
    const newItem = newItems[j];
    if (oldItem === newItem) {
      const from = i;
      do j++;
      while (++i <= oldEnd && j < newLen && oldItems[i] === newItems[j]);
      runs.push(from, j - i + from, i - from);
      continue;
    }
    // Bounded realignment lookahead, shorter distance wins.
    let del = -1;
    let lim = Math.min(32 - srcPos.length, oldEnd - i, budget);
    for (let a = 1; a <= lim; a++) {
      if (oldItems[i + a] === newItem) {
        del = a;
        break;
      }
    }
    budget -= del === -1 ? lim : del;
    let ins = -1;
    lim = Math.min(32 - dstPos.length, newLen - 1 - j, budget);
    for (let a = 1; a <= lim; a++) {
      if (newItems[j + a] === oldItem) {
        ins = a;
        break;
      }
    }
    budget -= ins === -1 ? lim : ins;
    if (del !== -1 && (ins === -1 || del <= ins)) {
      while (del-- > 0) srcPos.push(i++);
      continue;
    }
    if (ins !== -1) {
      while (ins-- > 0) dstPos.push(j++);
      continue;
    }
    if (budget <= 0 || srcPos.length === 32 || dstPos.length === 32) return false;
    srcPos.push(i++);
    dstPos.push(j++);
  }
  for (; i <= oldEnd; i++) {
    if (srcPos.length === 32) return false;
    srcPos.push(i);
  }
  for (; j <= newLen - 1; j++) {
    if (dstPos.length === 32) return false;
    dstPos.push(j);
  }
  return commitSmallMove(data, newItems, newLen, start, srcPos, dstPos, runs);
}

/** PHASE 2 of the small-move path, in its OWN function so that a pass which
 * only SCANS and bails (a full replace: the first structural pass of a page,
 * typically) compiles nothing but the scan — V8 parses and compiles lazily
 * per function, and cold `replace` measured +0.5 ms with both phases in one
 * body. Pairs displaced sources with destinations (an unmatched destination
 * is a replacement/insertion → general path), then commits: slice() the live
 * arrays, copy shifted runs, patch displaced pairs, dispose leftovers. */
function commitSmallMove<Item, MappedItem>(
  data: MapData<Item, MappedItem>,
  newItems: Item[],
  newLen: number,
  start: number,
  srcPos: number[],
  dstPos: number[],
  runs: number[]
): boolean {
  const oldItems = data._items;
  let i: number;
  let j: number;
  let consumed: boolean[] | undefined;
  if (dstPos.length !== 0) {
    consumed = new Array(srcPos.length);
    for (j = 0; j < dstPos.length; j++) {
      let found = -1;
      for (i = 0; i < srcPos.length; i++) {
        if (!consumed[i] && oldItems[srcPos[i]] === newItems[dstPos[j]]) {
          found = i;
          break;
        }
      }
      if (found === -1) return false;
      consumed[found] = true;
      dstPos[j] = (dstPos[j] << 6) | found; // pack pairing (found < 32)
    }
  }
  // DUPLICATES: the general path pairs equal identities by OCCURRENCE ORDER
  // (the chained index map). Displaced↔displaced pairing above is ascending
  // on both sides, so it agrees; but an aligned run was matched by POSITION,
  // and if a displaced identity also occurs inside a run the two algorithms
  // can hand different occurrences different owners (row-local state moves;
  // a shrink could dispose the wrong one). Decline that case — general path.
  // Every displaced identity is a `srcPos` item; any other one in the window sits in a run.
  for (i = 0; i < srcPos.length; i++) {
    const item = oldItems[srcPos[i]];
    // `indexOf` skips holes, which the scan above read as `undefined` rows.
    if (item === undefined) return false;
    for (j = start - 1; (j = oldItems.indexOf(item, j + 1)) !== -1; )
      if (!srcPos.includes(j)) return false;
  }
  // PHASE 2: commit.
  if (__DEV__) smallMoveHits++;
  const oldMappings = data._mappings;
  const oldNodes = data._nodes;
  const mappings = oldMappings.slice(0, newLen);
  const nodes = oldNodes.slice(0, newLen);
  for (let r = 0; r < runs.length; r += 3) {
    const ro = runs[r];
    const rn = runs[r + 1];
    if (ro !== rn) {
      for (let a = 0; a < runs[r + 2]; a++) {
        mappings[rn + a] = oldMappings[ro + a];
        nodes[rn + a] = oldNodes[ro + a];
      }
    }
  }
  for (j = 0; j < dstPos.length; j++) {
    const p = dstPos[j] >> 6;
    const q = srcPos[dstPos[j] & 63];
    mappings[p] = oldMappings[q];
    nodes[p] = oldNodes[q];
  }
  data._mappings = mappings;
  data._nodes = nodes;
  data._len = newLen;
  data._items = newItems;
  // Dispose unmatched sources LAST (general-path ordering).
  for (i = 0; i < srcPos.length; i++) {
    if (consumed === undefined || !consumed[i]) oldNodes[srcPos[i]].dispose();
  }
  return true;
}

/** Stage a PURE REMOVAL without the key map: when the new window is the old
 * window with items dropped, in order (one-item removals, every-nth, the
 * table filters), a two-pointer walk lands every survivor in the window
 * stage with one key call per item and returns the leavers; a shape that is
 * not an ordered subsequence returns null with the node stage cleared, and
 * the map path below starts from scratch (it rewrites every window slot of
 * `temp` / `rows` / `indexes`, so only `tempNodes`' `!== undefined` probe
 * needs the reset). The stage arrays are scratch — nothing live is touched. */
function stageRemoval<Item, MappedItem>(
  data: MapData<Item, MappedItem>,
  newItems: readonly Item[],
  start: number,
  end: number,
  newEnd: number,
  temp: MappedItem[],
  tempNodes: Root[],
  rows: Signal<Item>[] | undefined,
  indexes: Signal<number>[] | undefined
): Root[] | null {
  const key = data._key;
  const oldItems = data._items;
  const nodes = data._nodes;
  const removed: Root[] = [];
  let i = start;
  for (let j = start; j <= newEnd; i++, j++) {
    const nk = key ? key(newItems[j]) : newItems[j];
    while (i <= end && (key ? key(oldItems[i]) : oldItems[i]) !== nk) removed.push(nodes[i++]);
    if (i > end) {
      tempNodes.fill(undefined as any);
      return null;
    }
    temp[j] = data._mappings[i];
    tempNodes[j - start] = nodes[i];
    if (rows) rows[j - start] = data._rows![i];
    if (indexes) indexes[j - start] = data._indexes![i];
  }
  for (; i <= end; i++) removed.push(nodes[i]);
  return removed;
}

/** Land a staged window into the live bookkeeping arrays in place: shift the
 * suffix by `dif` (a loop walked from the side that never overwrites an
 * unread slot), take the window from the stage, write survivors' row and
 * index signals. Its own function so the general path's body stays under
 * the JIT's optimization budget — the inlined commit measured ~10% slower on
 * full-window reorders (the small-move note has the same finding). */
function commitWindow<Item>(
  data: MapData<Item, unknown>,
  newItems: readonly Item[],
  newLen: number,
  start: number,
  end: number,
  newEnd: number,
  tempNodes: Root[],
  rows: Signal<Item>[] | undefined,
  indexes: Signal<number>[] | undefined
): void {
  const nodes = data._nodes;
  const liveRows = data._rows;
  const liveIndexes = data._indexes;
  const oldLen = data._len;
  const dif = newLen - oldLen;
  let i: number, j: number;
  if (dif > 0) {
    // Grow first: a store past the end from the top is a third slower than
    // filling a pre-sized tail (measured on 1k refs, 2026-10-15).
    nodes.length = newLen;
    if (liveRows) liveRows.length = newLen;
    if (liveIndexes) liveIndexes.length = newLen;
    for (i = oldLen - 1, j = newLen - 1; i > end; i--, j--) {
      nodes[j] = nodes[i];
      if (liveRows) liveRows[j] = liveRows[i];
      if (liveIndexes) liveIndexes[j] = liveIndexes[i];
    }
  } else if (dif < 0) {
    for (i = end + 1, j = newEnd + 1; i < oldLen; i++, j++) {
      nodes[j] = nodes[i];
      if (liveRows) liveRows[j] = liveRows[i];
      if (liveIndexes) liveIndexes[j] = liveIndexes[i];
    }
    nodes.length = newLen;
    if (liveRows) liveRows.length = newLen;
    if (liveIndexes) liveIndexes.length = newLen;
  }
  for (j = start; j <= newEnd; j++) {
    nodes[j] = tempNodes[j - start];
    if (liveRows) writeRow((liveRows[j] = rows![j - start]), newItems[j]);
    if (liveIndexes) setSignal((liveIndexes[j] = indexes![j - start]), j);
  }
  for (j = newEnd + 1; j < newLen; j++) {
    if (liveRows) writeRow(liveRows[j], newItems[j]);
    if (liveIndexes && dif !== 0) setSignal(liveIndexes[j], j);
  }
}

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
  const newLen = newItems.length;
  laneRows(this);
  runWithOwner(this._owner, (updateKeyedRows<Item, MappedItem>).bind(this, newItems, newLen));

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
      all ||= [d._items, d._rows, d._indexes, d._nodes, (d._mappings = d._mappings.slice())];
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

/** Put a parked row back under the map's owner (#5609): unlink it from the
 * pass frame's pending chain and clear the zombie marks `park` set. */
function reviveRow(data: MapData, node: Root): void {
  const c = data._owner._parentComputed!;
  let prev: Owner | null = null,
    cur = c._x!._pendingFirstChild;
  while (cur !== null && cur !== node) {
    prev = cur;
    cur = cur._nextSibling;
  }
  if (cur === node) {
    if (prev !== null) prev._nextSibling = node._nextSibling;
    else c._x!._pendingFirstChild = node._nextSibling;
  }
  unmarkZombie(node);
  const head = data._owner._firstChild;
  node._parent = data._owner;
  node._prevSibling = null;
  node._nextSibling = head;
  if (head !== null) head._prevSibling = node;
  data._owner._firstChild = node;
}

function unmarkZombie(o: Owner): void {
  (o as any)._flags &= ~REACTIVE_ZOMBIE;
  for (let ch = o._firstChild; ch !== null; ch = ch._nextSibling) unmarkZombie(ch);
}

// Not a per-call closure: V8 drops a dead closure's optimized code at each major GC.
function updateKeyedRows<Item, MappedItem>(
  this: MapData<Item, MappedItem>,
  list: readonly Item[],
  newLen: number
): void {
  // The next pass's `_items`, taken first: a store list answers each read of a slot through a trap.
  const newItems = list.slice(0);
  let i: number,
    j: number,
    // The stage slot a mapper writes its row/index signal into: `j` on the
    // create-all path, `j - start` on the general path, whose stage arrays
    // are sized to the changed WINDOW, not the list.
    slot: number,
    rows: Signal<Item>[] | undefined,
    indexes: Signal<number>[] | undefined,
    // Mappers write freshly-created row/index signals into the STAGE
    // arrays (`rows`/`indexes`), never into `this._rows`/`this._indexes`.
    mapper = this._rows
      ? this._byIndex
        ? () => {
            rows![slot] = signal(newItems[j], pureOptions);
            return this._map(accessor(rows![slot]), j);
          }
        : () => {
            rows![slot] = signal(newItems[j], pureOptions);
            indexes && (indexes[slot] = signal(j, pureOptions));
            return this._map(
              accessor(rows![slot]),
              indexes ? accessor(indexes[slot]) : (undefined as any)
            );
          }
      : this._indexes
        ? () => {
            const item = newItems[j];
            indexes![slot] = signal(j, pureOptions);
            return this._map(item, accessor<number>(indexes![slot]));
          }
        : () => {
            const item = newItems[j];
            return (this._map as (value: Item) => MappedItem)(item);
          };

  // fast path for empty arrays
  if (newLen === 0) {
    if (this._len !== 0) {
      for (const n of this._nodes) n.dispose();
      this._nodes = [];
      this._items = [];
      this._mappings = [];
      this._len = 0;
      this._rows && (this._rows = []);
      this._indexes && (this._indexes = []);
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
  }
  // fast path for new create
  else if (this._len === 0) {
    const mappings: MappedItem[] = new Array(newLen);
    const nodes: Root[] = new Array(newLen);
    rows = this._rows && new Array(newLen);
    indexes = this._indexes && new Array(newLen);

    try {
      for (j = 0; j < newLen; j++) {
        slot = j;
        mappings[j] = runWithOwner<MappedItem>((nodes[j] = createOwner()), mapper)!;
      }
    } catch (err) {
      for (i = 0; i <= j!; i++) nodes[i] && disposeChildren(nodes[i], true);
      throw err;
    }

    // commit
    if (this._nodes[0]) this._nodes[0].dispose(); // previous fallback
    this._mappings = mappings;
    this._nodes = nodes;
    rows && (this._rows = rows);
    indexes && (this._indexes = indexes);
    this._items = newItems;
    this._len = newLen;
  } else {
    let start: number,
      end: number,
      newEnd: number,
      item: Item,
      key: any,
      newIndices: Map<Item, number>,
      newIndicesNext: number[],
      removed: Root[] | undefined,
      created: Root[] | undefined,
      // Dev (attribution engine installed): the items behind the exited and
      // entered rows, for the list-identity census.
      removedItems: Item[] | undefined,
      createdItems: Item[] | undefined;

    // The pass's write to a per-slot signal (a row accessor in index mode,
    // an index accessor in keyed mode). The list's frame lives in these
    // writes as much as in the computed's result, so under a LANE pass they
    // are the lane's frame too (F1): a plain `setSignal` staged them into
    // the action's transaction and the row readers were served the
    // committed value until the action landed — `<For>` without `keyed`
    // showed the pre-action list for the whole action while the keyed modes
    // showed the optimistic one. The engine publishes the write as a
    // derived override on the slot (lanes stage, A17) and lands or
    // supersedes it when a plain pass later writes a slot still carrying
    // one (A18) — `landOnOverride`'s slot arm. Decided once per pass, not
    // per slot: a lane pass marks the map (`_laneSlots`: its slots may
    // carry overrides), a marked map routes every slot write through the
    // engine while any lane is live — a slot's override resolves with its
    // lane's transaction, or with the batch for an orphan lane
    // (resolveOptimisticNodes, then cleanupCompletedLanes, both before the
    // completion wakes any recompute), so a pass that finds no lane live
    // knows the slots are clean and drops the mark — and an unmarked map
    // takes `writeRow` directly. The engine is installed whenever a lane
    // is active.
    // CARVE 2: the lane-slot arm (`_landOnOverride`, F1) went with the engine.

    // skip common prefix
    for (
      start = 0, end = Math.min(this._len, newLen);
      start < end &&
      (this._items[start] === newItems[start] ||
        (this._rows && compare(this._key, this._items[start], newItems[start])));
      start++
    ) {
      if (this._rows) writeRow(this._rows[start], newItems[start]);
    }

    // skip common suffix — counted only; retained entries land in one pass
    // at commit instead of being staged and copied twice
    for (
      end = this._len - 1, newEnd = newLen - 1;
      end >= start &&
      newEnd >= start &&
      (this._items[end] === newItems[newEnd] ||
        (this._rows && compare(this._key, this._items[end], newItems[newEnd])));
      end--, newEnd--
    );

    // no structural change (every position matched in place at equal
    // length — the common post-reconcile shape): keep the same mapped
    // array identity so downstream consumers don't re-run at all
    if (start === newLen && this._len === newLen) {
      this._items = newItems;
      return;
    }

    // SMALL-MOVE FAST PATH: extracted to its own function — inlining it
    // here bloats updateKeyedMap past the JIT's optimization budget and
    // deoptimizes the GENERAL path (measured 2x on reverse). Gated to
    // LARGE trimmed windows: when the trims already shrank the window
    // (plain removals, tail edits), the general path is window-
    // proportional and cheap — the fast path would only re-walk what the
    // trims proved.
    if (
      newLen <= this._len &&
      end - start > 64 &&
      this._rows === undefined &&
      this._indexes === undefined
    ) {
      // PROBE before the scan: a small move keeps a mid-window item within
      // ±32 of its old position; a REPLACE (all fresh items — the shape
      // every page's first structural pass usually is) has it nowhere.
      // ~65 compares, no allocation, and the scan function is never
      // compiled for a replace (its cold first-call compile was the cost).
      const m = start + ((newEnd - start) >> 1);
      const probe = newItems[m];
      const hi = Math.min(end, m + 32);
      let k = Math.max(start, m - 32);
      while (k <= hi && this._items[k] !== probe) k++;
      if (k <= hi && trySmallMove(this, newItems, newLen, start)) return;
    }

    const dif = newLen - this._len;
    // WINDOW-SIZED STAGING, IN-PLACE COMMIT (2026-10-15). The strong-abort
    // contract (#2903) only needs the pass to touch nothing live before
    // every mapper has succeeded; it never needed four fresh newLen-sized
    // arrays. Only the changed window [start, newEnd] is staged — the
    // prefix and suffix are, by construction, the rows that did not move
    // relative to each other — and at commit the bookkeeping arrays
    // (`_nodes`, `_rows`, `_indexes`) take the window in place with the
    // suffix shifted by a plain loop (`copyWithin` is a generic
    // per-element builtin in V8 — 30× slower than the loop on 1k refs,
    // measured 2026-10-15). `_mappings` alone is
    // rebuilt: its fresh identity is the change signal downstream relies
    // on. A one-row edit on a 500-row list used to allocate ~20 KB of
    // staging plus a position-sized chain array per commit (uibench's
    // one-item tree ops at 4–6× Octane, jfb-reorder `removefirst` at
    // 2.5×); now it stages one slot.
    const wLen = newEnd - start + 1;
    const temp: MappedItem[] = new Array(newLen);
    const tempNodes: Root[] = new Array(wLen);
    rows = this._rows ? new Array(wLen) : undefined;
    indexes = this._indexes ? new Array(wLen) : undefined;

    // A shrinking pass is tried as a pure removal first (stageRemoval: no
    // key map, one key call per item); anything else takes the map path.
    const pure =
      dif < 0
        ? stageRemoval(this, newItems, start, end, newEnd, temp, tempNodes, rows, indexes)
        : null;
    if (pure !== null) {
      // (The list-churn census below wants removals AND creations in one
      // pass; a pure removal has none, so no item ledger is kept here.)
      if (pure.length !== 0) removed = pure;
    } else {
      // 0) prepare a map of all indices in the changed window of newItems,
      // scanning backwards so we encounter them in natural order
      newIndices = new Map<Item, number>();
      newIndicesNext = new Array(wLen);
      for (j = newEnd; j >= start; j--) {
        item = newItems[j];
        key = this._key ? this._key(item) : item;
        i = newIndices.get(key)!;
        newIndicesNext[j - start] = i === undefined ? -1 : i;
        newIndices.set(key, j);
      }

      // 1) step through the old changed window and see if items can be found
      // in the new set; if so, stage them at their new positions; if not,
      // queue them for disposal at commit
      for (i = start; i <= end; i++) {
        item = this._items[i];
        key = this._key ? this._key(item) : item;
        j = newIndices.get(key)!;
        if (j !== undefined && j !== -1) {
          temp[j] = this._mappings[i];
          tempNodes[j - start] = this._nodes[i];
          rows && (rows[j - start] = this._rows![i]);
          indexes && (indexes[j - start] = this._indexes![i]);
          j = newIndicesNext[j - start];
          newIndices.set(key, j);
        } else {
          (removed ??= []).push(this._nodes[i]);
          if (__OBSERVE__ && attrHooks !== null) (removedItems ??= []).push(item);
        }
      }

      // 2) create new rows into the window stage; an abort disposes only these
      try {
        for (j = start; j <= newEnd; j++) {
          if (tempNodes[j - start] !== undefined) continue;
          if (this._removed) {
            const nk = this._key ? this._key(newItems[j]) : newItems[j];
            const entry = this._removed.get(nk);
            if (entry && !(entry.node._flags & REACTIVE_DISPOSED)) {
              this._removed.delete(nk);
              reviveRow(this, entry.node);
              temp[j] = entry.mapping;
              tempNodes[j - start] = entry.node;
              rows && (rows[j - start] = entry.row!);
              indexes && (indexes[j - start] = entry.index!);
              continue;
            }
          }
          (created ??= []).push((tempNodes[j - start] = createOwner()));
          if (__OBSERVE__ && attrHooks !== null) (createdItems ??= []).push(newItems[j]);
          slot = j - start;
          temp[j] = runWithOwner<MappedItem>(tempNodes[j - start], mapper)!;
        }
      } catch (err) {
        if (created) for (i = 0; i < created.length; i++) disposeChildren(created[i], true);
        throw err;
      }
    }

    // Removed rows go to the parked stash before the commit mutates the
    // arrays (#5609): their item keys, mappings and slot signals.
    let parked: [any, RemovedRow][] | undefined;
    if (removed) {
      parked = [];
      for (i = 0; i < removed.length; i++) {
        const node = removed[i];
        const oi = this._nodes.indexOf(node);
        if (oi < 0) continue;
        parked.push([
          this._key ? this._key(this._items[oi]) : this._items[oi],
          {
            node,
            mapping: this._mappings[oi],
            row: this._rows?.[oi],
            index: this._indexes?.[oi]
          }
        ]);
      }
    }

    // 3) commit: the retained prefix and suffix land in the fresh mapped
    // array; the bookkeeping arrays take the staged window IN PLACE (own
    // function: kept out of this body on purpose, see commitWindow); then
    // the exited rows dispose
    for (i = 0; i < start; i++) temp[i] = this._mappings[i];
    for (j = newEnd + 1; j < newLen; j++) temp[j] = this._mappings[j - dif];
    commitWindow(this, newItems, newLen, start, end, newEnd, tempNodes, rows, indexes);
    this._mappings = temp;
    this._len = newLen;
    this._items = newItems;
    if (removed) for (i = 0; i < removed.length; i++) removed[i].dispose();
    if (parked) {
      const stash = (this._removed ??= new Map());
      for (const [k, v] of parked) stash.set(k, v);
      for (const [k, v] of stash) if (v.node._flags & REACTIVE_DISPOSED) stash.delete(k);
    }
    if (
      __OBSERVE__ &&
      attrHooks !== null &&
      removedItems !== undefined &&
      createdItems !== undefined
    )
      attrHooks.listChurn(
        this._owner._parentComputed!,
        removedItems,
        createdItems,
        newLen,
        this._key !== undefined
      );
  }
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

function compare<Item>(key: ((i: any) => any) | undefined, a: Item, b: Item): boolean {
  return key ? key(a) === key(b) : true;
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

interface MapData<Item = any, MappedItem = any> {
  _owner: Root;
  _len: number;
  _list: Accessor<Maybe<readonly Item[]>>;
  _items: Item[];
  _mappings: MappedItem[];
  _nodes: Root[];
  _map: (value: any, index: any) => any;
  _key: ((i: any) => any) | undefined;
  _rows?: Signal<Item>[];
  _indexes?: Signal<number>[];
  _byIndex: boolean;
  _fallback?: Accessor<any>;
  /** A lane pass has run over this map: its slot signals may carry a lane's
   * derived override, so every slot write routes through the engine (F1). */
  /** Rows a held pass removed: parked zombies keyed by item key until the
   * commit that disposes them, so a pass that puts the item back reuses the
   * row instead of rebuilding it (#5609). */
  _removed?: Map<any, RemovedRow>;
}

interface RemovedRow {
  node: Root;
  mapping: any;
  row: Signal<any> | undefined;
  index: Signal<number> | undefined;
}
