import {
  guessedValueOf,
  guessesWaiting,
  guessWrite,
  optimisticWrite,
  pendingGuessOf
} from "../core/guesses.js";
import { covered, underOf } from "../core/truth.js";
import { lanes, readGuesses, setLaneValue } from "../core/lanes.js";
import {
  CONFIG_CHILDREN_FORBIDDEN,
  CONFIG_GUESS,
  CONFIG_HELD,
  CONFIG_OVERRIDE,
  EFFECT_RENDER,
  NOT_PENDING,
  REACTIVE_CHECK,
  REACTIVE_REASK,
  STATUS_PENDING,
  STATUS_UNINITIALIZED
} from "../core/constants.js";
import { link } from "../core/graph.js";
import { devGuardOptimisticBeforeLoad, devWarnOptimisticWhileLoading } from "../core/dev.js";
import {
  computed,
  context,
  joinPassAt,
  read,
  runWithOwner,
  signal,
  untrack,
  throwShown,
  tracking
} from "../core/core.js";
import { dispose } from "../core/owner.js";
import {
  actionDepth,
  clock,
  GlobalQueue,
  insertSubs,
  installStoreHooks,
  joinFuture,
  question,
  laneDirty,
  merge,
  passLane,
  resolveTx,
  staleReader,
  storeCommitHook,
  storeParkHook,
  transactions,
  txOf,
  type Transaction
} from "../core/scheduler.js";
import type { Computed, Signal } from "../core/types.js";
import {
  $STORE,
  installGuesses,
  installList,
  installStands,
  CHAINED,
  chainedRaw,
  linkedTo,
  releaseSettled,
  storeKeyOf as keyOf,
  storeSetter as storeSetter,
  track,
  unwrapStore
} from "./store.js";
import type { StoreFamily } from "./target.js";
import { land, onListGuess, listEngine } from "./list.js";
import { $TRACK, isWrappable } from "./types.js";

import { createProjectionInternal, installAsk } from "./projection.js";
import type { ProjectionOptions, Store } from "./types.js";

/** store/optimistic.ts `echoes`: reconcile would write nothing into `a`
 * from `b` (the server's echo of a guessed row, #3898). A written object is
 * read through its store: its raw is its identity, not its value (#5590). */
function echoes(a: any, b: any, fam?: StoreFamily | null): boolean {
  if (a === b) return true;
  if (!isWrappable(a) || !isWrappable(b)) return false;
  a = unwrapStore(a);
  b = unwrapStore(b);
  if (a === b) return true;
  const map: WeakMap<object, any> | undefined = fam?.map;
  if (chainedRaw(a) || chainedRaw(b) || map?.get(b)?.w) return false;
  if (map?.get(a)?.w) a = map.get(a).p;
  const ak = Object.keys(a);
  if (
    Array.isArray(a) !== Array.isArray(b) ||
    a.length !== b.length || // a sparse list's keys miss its holes
    ak.length !== Object.keys(b).length
  )
    return false;
  for (const k of ak)
    if (!Object.prototype.hasOwnProperty.call(b, k) || !echoes(a[k], b[k], fam)) return false;
  return true;
}
/** Families with a guess out: a commit drops the ones that ended (#5669). */
const guessing = new Set<StoreFamily>();
/** Waits on a new question, not on a `refresh()` (D-34). */
const asksNew = (d: any) => d?._statusFlags & STATUS_PENDING && !reasked(d);
const echo = (GlobalQueue._echoes = installGuesses(
  (n, v) => {
    optimisticWrite(n, v);
    const fam = (n as any)._host._fam;
    guessing.add(fam);
    // Written over a question in flight, it does not answer it (D-34).
    if (asksNew(fam.node)) fam.over = true;
  },
  guessedValueOf,
  underOf,
  echoes
));

/** A setter that read another action's live guess and wrote nothing (the
 * row it would remove is already gone) still depends on that guess landing:
 * its action guesses the family's touch node, so the two entangle as a
 * write beside the read does (D-33, ruled 2026-11-18). */
function settle(store: any, fn: (draft: any) => any): void {
  const r = readGuesses.length;
  const w = guessesWaiting();
  storeSetter(store, fn);
  if (actionDepth && readGuesses.length > r && guessesWaiting() === w) {
    const fam = store[$STORE]._fam;
    optimisticWrite((fam.tn ??= signal(0)), (x: number) => x + 1);
  }
}
/** The family's guesses still in a lane. */
function live(fam: StoreFamily): Signal<any>[] {
  const out: Signal<any>[] = [];
  if (fam.g)
    for (const n of fam.g)
      if (n._config & CONFIG_OVERRIDE || pendingGuessOf(n) !== NOT_PENDING) out.push(n);
      else {
        fam.g.delete(n);
        const t = (n as any)._host;
        if (t.k === n) t.lg = null;
      }
  return out;
}
/** store/optimistic.ts `reasked`: the open question re-asks the same one (D-34 ¶3). */
function reasked(d: Computed<any>): boolean {
  if (d._flags & REACTIVE_REASK || d._x?._reask) return true;
  const ps = d._x?._pendingSources;
  if (!ps?.size) return false;
  for (const s of ps)
    if (s === d || !((s as any)._flags & REACTIVE_REASK || (s as any)._x?._reask)) return false;
  return true;
}
const sameAction = (a: Transaction, b: Transaction): boolean =>
  resolveTx(a._parent!) === resolveTx(b._parent!);
// store/optimistic.ts `ask`: a new question over guesses that answer the
// old one (D-34, #4336) — stamped with this flush's clock.
installAsk(fam => {
  const g = live(fam);
  if (g.length === 0) return;
  if (reasked(fam.node!)) return (n: any) => n._subs._sub._x?._transaction?._lane;
  let a = ~clock;
  for (const n of g) {
    if (passLane === null) a = clock + 1;
    else if (sameAction(txOf(n), passLane)) return;
  }
  if ((fam._asked = a) > 0) (asked.add(fam), joinFuture(null));
});
// The derive re-asking in a lane of another hold than the one that guessed
// this target writes it: the two holds merge, and the lane reveals with
// them (D-33, D-34).
GlobalQueue._slotMerge = (n: any) => {
  const d = n._host?._fam?.node?._x?._transaction;
  const g = txOf(n);
  if (!d?._lane || sameAction(d, g)) return;
  const h = resolveTx(g._parent!);
  merge(resolveTx(d._parent!), h);
  d.over = resolveTx(h);
  d._held = true;
};
// A truth landing on a keyed list's shown guess folds beneath it (D-34): the
// guess stays the screen's until its hold commits, where rows pair by key;
// the graph outside the lane re-derives from the truth now (`foldedRead`).
// An older question's answer waits beneath (D-34 provenance).
installList(listEngine);
// A keyed list guess is kept as its edit: the rows it added and the keys it
// removed. The answer to a question it was not written over is not its
// truth (D-34): the edit is made again over that answer when it lands.
onListGuess((t: any, view: any[], rows: any[], committed: any[], carried: boolean) => {
  const d = t._fam!.node!;
  const kf = t._fam.key;
  if (!kf) return;
  // Written while the derive asks a new question (an input changed, not a
  // `refresh()`): it does not answer that question.
  if (asksNew(d)) t.over = true;
  const kOf = (r: any) => keyOf(t._fam.map as any, kf, r);
  const kept = new Set(rows.map(kOf));
  const base = new Set(committed);
  const removed = new Set();
  [...view, ...committed].forEach((r, i) => {
    const k = kOf(r);
    if (k !== undefined && (!kept.has(k) || (i < view.length && base.has(r)))) removed.add(k);
  });
  const qs: Set<number> = carried && t.lg ? t.lg.qs : new Set();
  t.lg = { rows, removed, qs: qs.add(question) };
  if (t.c !== null) follow(t);
});
/** While a guess stands on a list read through a chain, the source's list
 * lands beneath it as an ordinary derive's answer does (D-34, #5575). */
function follow(t: any): void {
  if (t.ln) return;
  let first = true;
  runWithOwner(t._fam.node?._parent ?? null, () => {
    t.ln = computed(() => {
      if (!first && !(t.k._config & CONFIG_GUESS)) return void (dispose(t.ln), (t.ln = null));
      if (t.cv !== null) read(t.cv);
      if (t.c !== null) (t.c[$TRACK], first || untrack(() => guessWrite(t.k, CHAINED)));
      first = false;
    });
  });
}
function edited(t: any, truth: any[]): any[] {
  const kf = t._fam.key;
  const kOf = (r: any) => keyOf(t._fam.map as any, kf, r);
  const { rows, removed } = t.lg;
  const byKey = new Map(truth.map(r => [kOf(r), r]));
  const used = new Set();
  const next: any[] = [];
  for (const g of rows) {
    const k = kOf(g);
    if (k !== undefined && byKey.has(k))
      (next.push(t._fam.map.has(g) ? g : byKey.get(k)), used.add(k));
    else if (k === undefined || !removed.has(k)) next.push(g);
  }
  for (const r of truth) {
    const k = kOf(r);
    if (!used.has(k) && !removed.has(k)) next.push(r);
  }
  return next;
}
GlobalQueue._laneRebase = (el: any, truth: unknown, older: boolean) => {
  const t = el._host;
  if (t === undefined || !t.l || el !== t.k || !t._fam.key) return undefined;
  // The answer to a question the guess was not written over is not its
  // truth: it waits beneath, and its frame is held with the guess's hold.
  // The truth of an action whose own guess is on this list, entangled with
  // a later one's: the hold's own staging, beneath the guesses until the
  // hold commits (D-33).
  if (older && !t.over && t.lg?.qs.has(question)) return true;
  if (t.lg && (t.over || older)) {
    const l = txOf(el);
    const d = t._fam.node?._x?._transaction;
    if (t.over && d) l.over = d;
    const e = edited(t, t.c !== null ? land(t, true) : (truth as any[]));
    if (!listEngine.eq(t)(guessedValueOf(el) as any[], e))
      (setLaneValue(el, l, e), laneDirty(el, l));
    return true;
  }
  // A chain's source is its own store: a landing never holds it.
  return t.c !== null ? land(t, false) : older || fold(el, truth);
};
function fold(el: any, truth: unknown): boolean {
  const l = txOf(el);
  if (!l._shown) return false;
  const guess = guessedValueOf(el);
  if (!el._equals(guess, truth) && !echo(guess, truth)) l.folded = foldedRead;
  else GlobalQueue._confirmed?.(l);
  if (l.folded) insertSubs(el);
  joinFuture(resolveTx(l._parent ?? l));
  return true;
}
function foldedRead(c: Computed<any>, el: any): unknown {
  let o: any = c._statusFlags & STATUS_UNINITIALIZED && c._parent;
  while (o && !o._fn) o = o._parent;
  if (
    !(el._config & CONFIG_GUESS) ||
    passLane !== null ||
    (c as any)._type === EFFECT_RENDER ||
    // A mount's first pass (created by a pass) reads the guess the screen
    // shows, as its render effects do (F-6, F-11, #5520).
    o ||
    c._config & CONFIG_CHILDREN_FORBIDDEN ||
    el._host?._fam?.node === c
  )
    return NOT_PENDING;
  const l = txOf(el);
  joinPassAt(c, resolveTx(l._parent ?? l));
  if (el._pendingValue !== NOT_PENDING) return el._pendingValue;
  return covered(el);
}
// store/optimistic.ts `park`: a new question from mainline over a guess a
// frame still reads holds the flush with the guess's action (D-34, #4336).
const asked = new Set<any>();
const prevPark = storeParkHook;
const prevCommit = storeCommitHook;
installStoreHooks(
  t => {
    prevPark?.(t);
    for (const fam of asked) {
      if (fam._asked !== clock + 1) {
        asked.delete(fam);
        continue;
      }
      for (const n of live(fam))
        for (let s = n._subs; s !== null; s = s._nextSub)
          if (s._gen === (s._sub as any)._depGen) {
            merge(txOf(n)._parent!, t);
            break;
          }
    }
  },
  () => {
    prevCommit?.();
    for (const fam of guessing) if (!live(fam).length) (guessing.delete(fam), (fam.over = false));
    releaseSettled(
      n =>
        pendingGuessOf(n) !== NOT_PENDING ||
        transactions.some(u => u._nodes.includes(n)) ||
        lanes.some(l => l._nodes.includes(n))
    );
  }
);
/** store/optimistic.ts `held`: a derivation a pending render effect reads,
 * through any chain of pending derivations (#4561). */
function held(c: any, seen = new Set()): true | undefined {
  for (let s = c._subs; s; s = s._nextSub) {
    const r: any = s._sub;
    if (
      r._statusFlags & STATUS_PENDING &&
      (r._type === EFFECT_RENDER || (!r._type && !seen.has(r) && (seen.add(r), held(r, seen))))
    )
      return true;
  }
}
/** Packing stride for per-pass `(depGen, standingCode)` tags in `fam.h` (codes 2 and 3). */
const HELD_STRIDE = 4;
/** The pass a re-ask's stand-in (code 3) was judged for, and its run. */
let standR: any = null,
  standG = 0;
const standsOf = (t: any): boolean | 2 | 3 => {
  const f: any = t._fam;
  if (live(f).length === 0) {
    // A first pass about to wait on a re-ask hears the target's keys too: a
    // later guess stands in for the re-ask, and it re-runs on it as a reader
    // with a value does (D-34 ¶3, #5514).
    if ((context as any)?._statusFlags & STATUS_UNINITIALIZED && reasked(f.node)) track(t);
    return ((t as any).over = false);
  }
  const a = f._asked;
  const own = (n: any) => n !== null && n !== undefined && n._config & CONFIG_OVERRIDE;
  const has = () =>
    own(t.k) || (t.n !== null && Reflect.ownKeys(t.n).some(k => own(t.n![k as any])));
  // Over a new question: only a target carrying a guess stands in — whoever
  // asked. A reader that joined another action's lane (it reads that
  // action's guess elsewhere) waits for the answer too, so a `Loading on`
  // region remounted under it shows its fallback (F-2, F-6, #4929).
  if (
    (a === clock + 1 &&
      (passLane === null
        ? !has()
        : !live(f).some(n => n._config & CONFIG_OVERRIDE && sameAction(txOf(n), passLane!)))) ||
    a === ~clock ||
    // A mount shows no old answer for a guess below the root to stand over,
    // however long the new question has been out (F-2, F-4).
    (t.rt === t &&
      (context as any)?._statusFlags & STATUS_UNINITIALIZED &&
      f.node._statusFlags & STATUS_PENDING &&
      !reasked(f.node) &&
      !has())
  )
    return false;
  const c: any = context;
  const d = f.node;
  const foreignReask = () =>
    c?._depsTail !== undefined &&
    c._type !== EFFECT_RENDER &&
    d._x?._reask &&
    d._x._transaction &&
    !live(f).some(n => {
      const l = txOf(n);
      return resolveTx(l._parent ?? l) === txOf(d);
    });
  const keep = (st: 2 | 3) => (
    link(d, c),
    staleReader(c, txOf(d)),
    (f.h ??= new WeakMap()).set(c, c._depGen * HELD_STRIDE + st),
    st
  );
  // Linked by this pass's hold or a foreign refresh's stale-reader link
  // (below): its other reads keep the guess (D-34, F-11).
  if (c?._deps !== undefined && linkedTo(c, d)) {
    const h: number | undefined = f.h?.get(c);
    if (h !== undefined) {
      const st = h - c._depGen * HELD_STRIDE;
      if (st === 2 || st === 3) return st;
      if (h % HELD_STRIDE === 3 && foreignReask()) return keep(3);
      f.h.delete(c);
      return false;
    }
    // A first pass linked only by its earlier pass's wait on the re-ask
    // (`pullFamily`) is not that hold's: the guess stands in (D-34 ¶3, #5514).
    if (!(c._statusFlags & STATUS_UNINITIALIZED)) return false;
    for (let s = d._subs; s !== null; s = s._nextSub)
      if (s._sub === c && s._gen === c._depGen) return false;
  }
  // A guess over a question in flight it does not answer (D-34): a reader
  // in the frame's hold keeps observing the flight (F-1, #4561) — linked as
  // a stale reader of its hold, and served the guess like lane work.
  if (f.over && c?._statusFlags & STATUS_PENDING && !reasked(d)) {
    if (c._type === EFFECT_RENDER) {
      if (!(d._flags & REACTIVE_CHECK)) read(d);
    } else if (held(c)) {
      if (!d._x?._transaction) read(d);
      else return keep(2);
    }
  }
  // #4786 (store/optimistic.ts): guesses standing in (A17) for a
  // `refresh()` another action holds (D-34 ¶3) leave a derivation reading
  // them a stale reader of that refetch (A15): linked, re-derived at the
  // landing (F-11). A render effect reads its memo's frame.
  else if (foreignReask()) return keep(3);
  return reasked(d) ? 3 : true;
};
installStands(
  t => {
    const st = standsOf(t);
    const d = t._fam!.node!;
    // Not over a derive the screen shows failed (F-1, D-41, #5722).
    if (st && d._x?._shownError) (tracking && link(d, context as any), throwShown(d));
    if (st === 3) {
      const c: any = context;
      standG = (standR = c?._root ? c._parentComputed : c)?._depGen ?? 0;
    }
    return st;
  },
  (node, c: any) =>
    (c?._root ? c._parentComputed : c) === standR &&
    standG === standR._depGen &&
    (node._config & (CONFIG_HELD | CONFIG_OVERRIDE)) === CONFIG_HELD
);

export function makeOptimisticStore<T extends object = {}>(
  first: any,
  second?: any,
  third?: any
): [Store<T>, (fn: (draft: T) => T | void) => void] {
  // Over another store (#3672's shape) the view chains to it (a store seed,
  // createProjectionInternal): base commits are the truth beneath the guesses.
  const derived = typeof first === "function";
  const store = createProjectionInternal(
    (derived ? first : null) as any,
    (derived ? second : first) as T,
    (derived ? third : second) as ProjectionOptions,
    true
  );
  const set = ((store as any)[$STORE]._fam.set = (at: any, fn: (draft: any) => any): void => {
    if (__DEV__ && derived) {
      const node = (store as any)[$STORE]._fam.node;
      devGuardOptimisticBeforeLoad(node);
      devWarnOptimisticWhileLoading(node);
    }
    settle(at, fn);
  });
  return [store, fn => set(store, fn)];
}
