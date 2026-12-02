import { REACTIVE_REASK, STATUS_PENDING, STATUS_UNINITIALIZED } from "../core/constants.js";
import { devGuardOptimisticBeforeLoad } from "../core/dev.js";
import { holdOf, onSeam, optimisticWrite, reguess, standing } from "../core/guesses.js";
import {
  clock,
  flushTransaction,
  installStoreHooks,
  joinFuture,
  liveTx,
  merge,
  question,
  storeCommitHook,
  storeParkHook
} from "../core/scheduler.js";
import type { Computed } from "../core/types.js";
import {
  $THIN,
  DELEGATE,
  chainedRaw,
  installThinGuess,
  installThinList,
  thinRelease,
  thinHasGuess as hasGuess,
  takeRebases,
  thinSeed,
  thinSetter,
  thinUnder as under,
  unwrapThin
} from "./thin.js";
import { onListGuess, thinList } from "./thinList.js";
import { createProjectionInternal, installThinAsk } from "./thinProjection.js";
import { isWrappable, type ProjectionOptions, type Store } from "./types.js";

/** Reconcile would write nothing into `a` from `b` (the server's echo of a guessed row, #3898). */
function echoes(a: any, b: any): boolean {
  if (a === b) return true;
  if (!isWrappable(a) || !isWrappable(b)) return false;
  a = unwrapThin(a);
  b = unwrapThin(b);
  if (a === b) return true;
  if (chainedRaw(a) || chainedRaw(b)) return false;
  const ak = Object.keys(a);
  if (Array.isArray(a) !== Array.isArray(b) || ak.length !== Object.keys(b).length) return false;
  for (const k of ak)
    if (!Object.prototype.hasOwnProperty.call(b, k) || !echoes(a[k], b[k])) return false;
  return true;
}
const echo = (a: unknown, b: unknown): boolean => {
  try {
    return echoes(a, b);
  } catch {
    return false; // a cycle is not plain data
  }
};
/** The open question re-asks the same one (D-34). */
function reasked(d: Computed<any>): boolean {
  if (d._flags & REACTIVE_REASK || d._x?._reask) return true;
  const ps = d._x?._pendingSources;
  if (!ps?.size) return false;
  for (const s of ps)
    if (s === d || !((s as any)._flags & REACTIVE_REASK || (s as any)._x?._reask)) return false;
  return true;
}
/** The rows of a keyed list's guess, made again over `truth` (D-34): the
 * rows it added stay, the keys it removed stay out, the rest is the truth's. */
function edited(t: any, truth: any[]): any[] {
  const kf = t._fam.key;
  const kOf = (r: any) => (isWrappable(r) ? kf(r) : undefined);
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
/** Families whose derive asked a new question over their guesses in this flush. */
/** Lane-carried nodes nobody reads, released at a commit once nothing carries them (S7). */
const carried: any[] = [];
const asked = new Set<any>();
/** `c` read `n` in its last pass. */
const reads = (c: any, n: any): boolean => {
  for (let s = n?._subs; s; s = s._nextSub) if (s._sub === c && s._gen === c._depGen) return true;
  return false;
};
/** `c` came to `t` through a target that carries no guess: over a new question
 * only a target carrying a guess stands in, so its reader waits there for the answer (F-2, F-6). */
function through(c: any, t: any): boolean {
  for (let p = t.u; p; p = p.u) {
    if (hasGuess(p)) continue;
    if (reads(c, p.k)) return true;
    for (const m of [p.n, p.h])
      if (m) for (const k of Reflect.ownKeys(m)) if (reads(c, m[k])) return true;
  }
  return false;
}
/** What the screen shows of `key` read through `t`'s chain: the committed
 * value, not a hold's staging (X1). */
function shownThrough(t: any, key: PropertyKey): any {
  const it = t.c[$THIN],
    n = it.n?.[key];
  return n === undefined
    ? thinSeed(it, key)
    : n._value === DELEGATE && it.c !== null
      ? shownThrough(it, key)
      : n._value;
}
let installed = false;
function install(): void {
  installed = true;
  // A new question asked over guesses that answer the old one, by another
  // frame than the guesses' hold (D-34, #4336): stamped with this flush's clock.
  installThinAsk(fam => {
    if (!fam.g || reasked(fam.node!)) return;
    const f = flushTransaction && liveTx(flushTransaction);
    let out = false;
    for (const n of fam.g) {
      const h = holdOf(n);
      if (h && h === f) return;
      if (h) out = true;
    }
    if (out) ((fam._asked = clock + 1), asked.add(fam), joinFuture(null));
  });
  // The frame that asked is held with the hold of a guess one of its passes
  // still reads: they show together (D-34).
  const prevPark = storeParkHook,
    prevCommit = storeCommitHook;
  installStoreHooks(
    t => {
      prevPark?.(t);
      for (const fam of asked) {
        if (fam._asked !== clock + 1) {
          asked.delete(fam);
          continue;
        }
        for (const n of fam.g) {
          const h = holdOf(n);
          if (h)
            for (let s = n._subs; s !== null; s = s._nextSub)
              if (s._gen === (s._sub as any)._depGen && !through(s._sub, (n as any)._host)) {
                merge(h, t);
                break;
              }
        }
      }
    },
    () => {
      prevCommit?.();
      // The lane-carried nodes nobody reads go once nothing carries them.
      for (const n of carried.splice(0)) thinRelease(n);
    }
  );
  // A derive's family keeps one: its re-run can bring a displaced guess
  // back (#4336).
  installThinGuess(
    optimisticWrite,
    standing,
    holdOf,
    echo,
    shownThrough,
    n => (holdOf(n) || n._host._fam?.node) && carried.push(n)
  );
  // A list's rows in order are one node, and a structural guess one guess on it (D-33).
  installThinList(thinList);
  // A keyed list guess is kept as its edit: the rows it added and the keys it
  // removed. The answer to a question it was not written over is not its
  // truth (D-34): the edit is made again over that answer when it lands.
  onListGuess((t: any, view: any[], rows: any[], committed: any[], carried: boolean) => {
    const d = t._fam!.node;
    const kf = t._fam.key;
    if (!kf) return;
    if (!carried) t.over = false;
    // Written while the derive asks a new question (an input changed, not a
    // `refresh()`): it does not answer that question.
    if (d && d._statusFlags & STATUS_PENDING && !reasked(d)) t.over = true;
    const kOf = (r: any) => (isWrappable(r) ? kf(r) : undefined);
    const kept = new Set(rows.map(kOf));
    const base = new Set(committed);
    const removed = new Set();
    [...view, ...committed].forEach((r, i) => {
      const k = kOf(r);
      if (k !== undefined && (!kept.has(k) || (i < view.length && base.has(r)))) removed.add(k);
    });
    const qs: Set<number> = carried && t.lg ? t.lg.qs : new Set();
    t.lg = { rows, removed, qs: qs.add(question) };
  });
  // The answer landed beneath a guess it is not the truth of: the guess is
  // made again over it, and shows with that answer's frame (D-34, S-57).
  onSeam(() => {
    const r = takeRebases();
    if (r !== null)
      for (const [t, frame] of r as Map<any, any>) {
        const k = t.k,
          h = k && holdOf(k);
        if (!h || !t.lg) continue;
        const next = edited(t, under(k));
        reguess(k, next, h, frame);
        t.lg.rows = next;
        t.over = false;
      }
  });
}

/**
 * An optimistic store: a derived store (or a plain seed) whose setter writes
 * guesses. A guess is the engine's, one per key written (`optimisticWrite` on
 * the key's node; a list's rows in order are one key, thinList.ts). The
 * derive's writes are the truth beneath.
 */
export function createThinOptimisticStore<T extends object = {}>(
  first: any,
  second?: any,
  third?: any
): [Store<T>, (fn: (draft: T) => T | void) => void] {
  installed || install();
  const derived = typeof first === "function";
  const store = createProjectionInternal(
    (derived ? first : null) as any,
    (derived ? second : first) as T,
    (derived ? third : second) as ProjectionOptions,
    true
  );
  ((store as any)[$THIN]._fam as any).ow = true;
  return [
    store,
    (fn: (draft: T) => T | void): void => {
      // A guess is an edit of an answer: before the first there is none (S-56).
      if (derived && (store as any)[$THIN]._fam.node._statusFlags & STATUS_UNINITIALIZED) {
        if (__DEV__) devGuardOptimisticBeforeLoad();
        return;
      }
      thinSetter(store, fn);
    }
  ];
}
