/**
 * An optimistic family's lists. A list's rows in order (its arrangement)
 * are one core node, `k`: a setter's structural writes are one guess on it,
 * and the derive's landing is one truth beneath (D-33, D-34). A row keeps
 * its own field nodes. Installed by optimistic.ts, so a bundle without
 * optimistic stores carries none of this.
 */
import {
  CONFIG_GUESS,
  CONFIG_HELD,
  NOT_PENDING,
  REACTIVE_RECOMPUTING_DEPS
} from "../core/constants.js";
import { forEachDependent } from "../core/async.js";
import { context, read, untrack } from "../core/core.js";
import { attrHooks } from "../core/attribution-hooks.js";
import { link } from "../core/graph.js";
import { signalHook } from "../core/identities.js";
import { resolveTx, txOf } from "../core/scheduler.js";
import type { Signal } from "../core/types.js";
import {
  $STORE,
  ABSENT,
  CHAINED,
  DELEGATE,
  carries,
  chainEq,
  chainRaws,
  frameRead,
  inDraft,
  isStoreProxy,
  keyNode,
  noteParent,
  observeSlot,
  placed,
  stageRow,
  subChain,
  rowChains,
  chainStore,
  storeChild as child,
  storeEcho as echo,
  storeGuess as guess,
  storeGuessed as guessed,
  storeInner as inner,
  storeKeyOf as keyOf,
  storeNodeOf as nodeOf,
  storePeek as peek,
  storePut as put,
  storeReplace as replace,
  storeUnder as under,
  storeUserWrite as userWrite,
  wrapStore as wrap,
  storeWriting as writing,
  unwrapStore,
  type ListEngine,
  type Target as Target
} from "./store.js";
import { isWrappable } from "./types.js";

const isObj = (v: any): boolean => v !== null && typeof v === "object";
/** A list key's index: -1 for `length`, -2 for any other key. */
const ix = (key: PropertyKey): number =>
  typeof key === "number"
    ? key
    : key === "length"
      ? -1
      : typeof key === "string" && "" + (+key >>> 0) === key
        ? +key
        : -2;
const protoOf = Object.getPrototypeOf;

function same(t: Target, a: any[], b: any[]): boolean {
  if (a === b) return true;
  if (!Array.isArray(a) || !Array.isArray(b)) return false;
  if (a === CHAINED) a = untrack(() => allRows(t, a));
  if (b === CHAINED) b = untrack(() => allRows(t, b));
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (!Object.is(a[i], b[i])) return false;
  return true;
}
/** Row `i` of `r` (its length for -1), read through the chain for CHAINED. */
function rowAt(t: Target, r: any[], i: number): any {
  if (r === CHAINED && t.c !== null) {
    if (i < 0) return inner(t, () => t.c.length);
    const iv = inner(t, () => (i in t.c ? t.c[i] : ABSENT));
    return isStoreProxy(iv) && iv[$STORE]._fam !== t._fam ? unwrapStore(subChain(t, i, iv)) : iv;
  }
  if (i < 0) return r.length;
  const v = r[i];
  return v === undefined && !(i in r) ? ABSENT : v;
}
function allRows(t: Target, r: any[]): any[] {
  if (r !== CHAINED) return r;
  const out: any[] = [];
  for (let i = 0, n = rowAt(t, r, -1); i < n; i++) out[i] = rowAt(t, r, i);
  return out;
}
/** The rows in the reader's frame: the open setter's copy, else the node's
 * (the raw's while nothing wrote it). */
function rowsOf(t: Target): any[] {
  if (t.da !== null && inDraft(t)) return t.da;
  if (t.k === null) return t.c !== null ? CHAINED : t.v;
  const r = peek(t.k, t);
  return Array.isArray(r) ? r : [];
}
/** A user setter's read of a guessed list. A row the guess moved or made is
 * navigation (`placed`: what the setter reads of the row decides); a length
 * or a plain value the guess changed is a read of the guess (D-33). */
function navigated(t: Target, i: number, v: any): void {
  const k = t.k;
  if (!userWrite || context !== null || k === null || !(k._config & CONFIG_GUESS)) return;
  const u = rowAt(t, under!(k), i);
  if (Object.is(v, u)) return;
  if (i >= 0 && isWrappable(v)) placed.set(v, [k, u]);
  else read(k);
}
/** An index a plain value was guessed at, over the row beneath. */
function cellOf(t: Target, r: any[], i: number): Signal<any> | undefined {
  return i >= 0 && t.n !== null && i < rowAt(t, r, -1) ? t.n[i] : undefined;
}
function value(t: Target, i: number, mode: number): any {
  const r = rowsOf(t);
  if (r !== t.da) {
    const c = cellOf(t, r, i);
    if (c !== undefined) {
      const v = peek(c, t, mode || 1);
      if (v !== DELEGATE) return v;
    }
  }
  const v = rowAt(t, r, i);
  if (r !== t.da && inDraft(t)) navigated(t, i, v);
  return v;
}
function get(t: Target, i: number, tracked: boolean): any {
  const k = t.k;
  if (k !== null && (k._config & (CONFIG_HELD | CONFIG_GUESS)) === CONFIG_HELD) pairLate(t, k);
  if (!tracked) {
    const v = value(t, i, 1);
    return v === ABSENT ? undefined : shown(t, i, v);
  }
  const r = frameRead(t, keyNode(t), true);
  const c = cellOf(t, r, i);
  if (c !== undefined) {
    const g = frameRead(t, c, true);
    if (g !== DELEGATE) return g;
  }
  const v = rowAt(t, r, i);
  return v === ABSENT ? undefined : shown(t, i, v);
}
function shown(t: Target, i: number, v: any): any {
  if (!isObj(v)) return v;
  const p = child(t, v);
  if ((__OBSERVE__ && attrHooks !== null) || signalHook !== null) noteParent(p, t, i);
  return p;
}
function has(t: Target, i: number, tracked: boolean): boolean {
  return i < 0 || rowAt(t, tracked ? read(observeSlot(keyNode(t))) : rowsOf(t), i) !== ABSENT;
}

/** A user's guess on a list (optimistic.ts keeps its edit, D-34). */
let listGuess:
  | ((t: Target, view: any[], rows: any[], committed: any[], carried: boolean) => void)
  | null = null;
export const onListGuess = (fn: typeof listGuess): void => void (listGuess = fn);

/** The open setters' list copies, written when each closes. */
const drafts: Target[] = [];
function write(t: Target, i: number, v: any): void {
  const cur = rowsOf(t);
  const k = t.k;
  // The truth lands beneath a guess even when it says the same (D-34).
  const lands = !userWrite && cur !== t.da && carries(k);
  if (i < 0) {
    if (rowAt(t, cur, -1) === v && !lands) return;
  } else {
    const p = rowAt(t, cur, i);
    // A row the truth echoes is the truth's row (#3672), unless that row is
    // the one shown: then the value is a rewrite of it under its own key,
    // its fields' guesses below (#5326). A row the store already has is its
    // own, with its fields' guesses (D-33): the setter carried it over.
    if (echo !== null && userWrite && isWrappable(v)) {
      const u = rowAt(t, k === null ? cur : k._config & CONFIG_GUESS ? under!(k) : k._value, i);
      if (u !== v && u !== p && isWrappable(u) && echo(u, v, t._fam) && !t._fam!.map.has(v)) v = u;
    }
    if (userWrite && guess !== null && i < rowAt(t, cur, -1)) {
      // A row rewritten under its own key is its fields' guesses, and a
      // value that is no row is its index's: neither moves the list (D-33).
      const kf = t._fam!.key;
      const pk = kf && isWrappable(p) ? keyOf(t._fam!.map as any, kf, p) : undefined;
      if (pk !== undefined && p !== v && isWrappable(v) && !isStoreProxy(v) && kf!(v) === pk)
        return replace(wrap(p, t._fam, t)[$STORE], v);
      if (t.da === null && !isObj(p) && !isObj(v) && p !== ABSENT && v !== ABSENT) {
        let c = t.n?.[i];
        if (Object.is(c !== undefined ? peek(c, t, 1) : p, v)) return;
        if (c === undefined) {
          c = nodeOf(t, i, DELEGATE);
          if (k !== null) forEachDependent(k as any, sub => link(observeSlot(c!), sub));
        }
        return put(t, c, () => (Object.is(v, p) ? DELEGATE : v));
      }
    }
    if (Object.is(p, v) && !lands) {
      // A write another action's guess already made is a read of it (D-33).
      if (userWrite && context === null && cur !== t.da && carries(k)) read(k!);
      return;
    }
  }
  let d = t.da;
  if (d === null) {
    d = t.da = allRows(t, cur).slice();
    for (let j = 0; j < d.length; j++) if (!(j in d)) d[j] = ABSENT;
    drafts.push(t);
  }
  if (v === ABSENT) t.gone = true;
  if (i < 0) {
    const n = d.length;
    d.length = v;
    for (let j = n; j < v; j++) d[j] = ABSENT;
  } else {
    for (let j = d.length; j < i; j++) d[j] = ABSENT;
    d[i] = v;
  }
  t.w = true;
  if (writing === 0) close(0);
}
function close(from: number): void {
  while (drafts.length > from) {
    const t = drafts.pop()!;
    const d = t.da!;
    const a = keyNode(t);
    const prev = peek(a, t, 1);
    t.da = null;
    const carried = (a._config & CONFIG_GUESS) !== 0;
    // The truth lands beneath a guess even when it says the same (D-34).
    if (same(t, prev, d) && (userWrite || !carried)) continue;
    const committed =
      userWrite && listGuess !== null ? allRows(t, carried ? under!(a) : a._value) : null;
    put(t, a, () => d);
    if (committed !== null) listGuess!(t, allRows(t, prev), d, committed, carried);
  }
}

/** Per list, the shown rows and the pending rows a scan found none to pair in. */
const unpaired = /* @__PURE__ */ new WeakMap<Target, WeakMap<any[], WeakSet<any[]>>>();
/** The held rows that are the committed rows' keys, slot by slot, paired at
 * the list's first read under the hold as the adoption would have (#3712). */
function pairLate(t: Target, node: Signal<any>): void {
  const ov = node._value;
  const nv = node._pendingValue;
  const fam = t._fam!;
  const keyFn = fam.key;
  // A record that became a list commits a key count, not rows.
  if (t.s || !keyFn || !Array.isArray(ov) || !Array.isArray(nv)) return;
  if (ov === CHAINED || nv === CHAINED) return;
  // Each row read asks; a row once proxied never pairs, so the answer stands.
  let scanned = unpaired.get(t);
  if (scanned?.get(ov)?.has(nv)) return;
  let out: any[] | null = null;
  for (let i = 0, n = Math.min(ov.length, nv.length); i < n; i++) {
    const o = ov[i];
    const v = nv[i];
    if (
      o === v ||
      !isWrappable(o) ||
      !isWrappable(v) ||
      Array.isArray(o) !== Array.isArray(v) ||
      protoOf(o) !== protoOf(v) ||
      keyFn(o) !== keyFn(v) ||
      fam.map.has(o) ||
      fam.map.has(v) ||
      nv.includes(o) ||
      ov.includes(v)
    )
      continue;
    if (stageRow(fam, o, v, node)) (out ??= nv.slice())[i] = o;
  }
  if (out === null) {
    if (scanned === undefined) unpaired.set(t, (scanned = new WeakMap()));
    scanned.set(ov, new WeakSet([nv]));
    return;
  }
  if (same(t, ov, out)) {
    node._pendingValue = NOT_PENDING;
    node._config &= ~CONFIG_HELD;
  } else node._pendingValue = out;
}
/** The rows the screen shows while they are not the truth: a live guess, or
 * a corrected one until its hold commits (D-34). */
function screen(t: Target): any[] | null {
  const k = t.k;
  if (guessed === null || k === null) return null;
  const r = carries(k)
    ? guessed(k)
    : k._config & CONFIG_HELD && k._pendingValue !== NOT_PENDING
      ? k._value
      : null;
  return r === null ? null : allRows(t, r);
}

/** Leaving a chain: the rows it showed are the list's own. */
function unchain(t: Target, keys: PropertyKey[], own: (key: PropertyKey) => any): void {
  const rows: any[] = [];
  for (const key of keys) {
    const i = ix(key);
    if (i >= 0) rows[i] = own(key);
  }
  const k = keyNode(t);
  if (k._value === CHAINED) k._value = rows;
  if (k._pendingValue === CHAINED) k._pendingValue = rows;
}
const eq =
  (t: Target) =>
  (a: any[], b: any[]): boolean =>
    same(t, a, b);
/** A record that became a list: its key node is its arrangement. */
function root(t: Target): void {
  if (t.k !== null) ((t.k._equals = eq(t)), put(t, t.k, () => t.v));
}
/** The rows a guess made answer the truth's rows of their keys: a row
 * keeps its proxy and readers (D-34). */
function made(t: Target, byKey: Map<any, any>, keyOf: (row: any) => any): Set<any> | null {
  const shown = screen(t);
  let out: Set<any> | null = null;
  if (shown !== null)
    for (const g of shown) {
      const k = keyOf(g);
      if (k !== undefined && !byKey.has(k)) (byKey.set(k, g), (out ??= new Set()).add(g));
    }
  return out;
}
/** The rows the list shows and those a guess is written on, by key; one map
 * for a whole landing. */
let landing: Map<any, any> | null = null;
function shownKeys(t: Target, kf: (row: any) => any): Map<any, any> | null {
  const rows = screen(t) ?? [];
  const map: any = t._fam!.map;
  const byKey = new Map();
  const add = (g: any) => {
    const k = isObj(g) && !isStoreProxy(g) ? keyOf(map, kf, g) : undefined;
    if (k !== undefined && !byKey.has(k)) byKey.set(k, g);
  };
  rows.forEach(add);
  // A row's own guess keeps the row, as an ordinary derive's landing does.
  for (const n of (t._fam as any).g ?? []) if (carries(n) && n._host.u === t) add(n._host.v);
  return byKey.size ? byKey : null;
}
/** A chained list's source row answers the row a guess made of its key:
 * the guessed row becomes the source row's view, keeping its proxy and
 * readers (D-34). A reader of a key the chain leaves unchanged is not
 * re-run, so it hears the source's key from here on. */
function pair(
  t: Target,
  row: any,
  rows: WeakMap<object, Target>,
  views?: boolean
): Target | undefined {
  const fam = t._fam!;
  const kf = fam.key;
  const byKey = kf ? (landing ?? shownKeys(t, kf)) : null;
  if (byKey === null) return;
  const g = byKey.get(untrack(() => kf!(row)));
  if (g === undefined) return;
  const e: Target = wrap(g, fam, t)[$STORE];
  if (e._fam !== fam) return;
  // A view of a source row that was replaced reads the one that replaced it.
  if (e.c !== null) return e.u === t ? (rows.set(row, e), chainStore(e.p, row), e) : undefined;
  if (views || protoOf(g) !== protoOf(unwrapStore(row))) return;
  chainRaws.add(g);
  rows.set(row, e);
  // A key the source says the same of reads through the chain unheard;
  // its readers hear the source's key from here on.
  const n = e.n;
  if (n !== null)
    for (const key of Reflect.ownKeys(n)) {
      const c = n[key as any];
      const sv = untrack(() => row[key]);
      if (
        c._pendingValue !== NOT_PENDING ||
        c._config & (CONFIG_GUESS | CONFIG_HELD) ||
        !Object.is(c._value, isStoreProxy(sv) ? unwrapStore(sv) : sv)
      )
        continue;
      c._value = DELEGATE;
      c._equals = chainEq(e, key);
      for (let s = c._subs; s !== null; s = s._nextSub)
        if (!(s._sub._flags & REACTIVE_RECOMPUTING_DEPS))
          for (let p = row; isStoreProxy(p); p = p[$STORE].c)
            link(observeSlot(nodeOf(p[$STORE], key)), s._sub);
    }
  chainStore(e.p, row);
  return e;
}
/** The source's rows, landing beneath a guess on the list. Without `all`,
 * only those that replaced a row the list shows: the rest wait with it. */
export function land(t: Target, all: boolean): any {
  const rows = rowChains.get(t);
  landing = shownKeys(t, t._fam!.key!);
  try {
    if (all) return allRows(t, CHAINED);
    untrack(() => {
      for (const r of t.c) if (isStoreProxy(r) && rows?.has(r) === false) pair(t, r, rows, true);
    });
    return true;
  } finally {
    landing = null;
  }
}
const hold = (t: Target): any => resolveTx(txOf(t.k!)._parent ?? txOf(t.k!));

export const listEngine: ListEngine = {
  ix,
  eq,
  unchain,
  root,
  made,
  hold,
  value,
  get,
  has,
  write,
  mark: () => drafts.length,
  close,
  screen,
  pair
};
