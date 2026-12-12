import {
  REACTIVE_DISPOSED,
  REACTIVE_REASK,
  STATUS_PENDING,
  STATUS_UNINITIALIZED
} from "../core/constants.js";
import { devGuardOptimisticBeforeLoad, devWarnOptimisticWhileLoading } from "../core/dev.js";
import { holdOf, optimisticWrite, standing } from "../core/guesses.js";
import {
  GlobalQueue,
  installStoreHooks,
  joinFuture,
  liveTx,
  merge,
  storeCommitHook,
  storeParkHook
} from "../core/scheduler.js";
import {
  $THIN,
  DELEGATE,
  chainedRaw,
  installThinGuess,
  installThinList,
  thinRelease,
  thinHasGuess as hasGuess,
  thinSeed,
  thinSetter,
  unwrapThin
} from "./thin.js";
import { thinList } from "./thinList.js";
import type { Computed } from "../core/types.js";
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
/** Families whose derive has a question out. */
const asked = new Set<any>();
/** Lane-carried nodes nobody reads, released at a commit once nothing carries them (S7). */
const carried: any[] = [];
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
/** The open question re-asks the same one (D-34). */
function reasked(d: Computed<any>): boolean {
  if (d._flags & REACTIVE_REASK || d._x?._reask) return true;
  const ps = d._x?._pendingSources;
  if (!ps?.size) return false;
  for (const s of ps)
    if (s === d || !((s as any)._flags & REACTIVE_REASK || (s as any)._x?._reask)) return false;
  return true;
}
let installed = false;
function install(): void {
  installed = true;
  GlobalQueue._echoes = echo;
  // A new question asked under a family's guesses, or a guess written
  // while it is open, waits for the guesses' actions: the frame
  // that asked is held with their holds (base rule, D-34).
  // (A `refresh()` re-asks the same question: it holds nothing new.)
  installThinAsk(fam => {
    if (reasked(fam.node)) return;
    asked.add(fam);
    // (Asked outside any frame: the question gets one to be held in.)
    if (fam.g) for (const n of fam.g) if (holdOf(n)) return joinFuture(null);
  });
  const prevPark = storeParkHook,
    prevCommit = storeCommitHook;
  installStoreHooks(
    t => {
      prevPark?.(t);
      for (const fam of asked) {
        const d = fam.node,
          q = d._x?._transaction && liveTx(d._x._transaction);
        if (
          !(d._statusFlags & STATUS_PENDING) ||
          d._flags & REACTIVE_DISPOSED ||
          reasked(d) ||
          !q
        ) {
          asked.delete(fam);
          continue;
        }
        if (fam.g)
          for (const n of fam.g) {
            const h = holdOf(n);
            if (h && h !== q) merge(h, q);
          }
      }
    },
    () => {
      prevCommit?.();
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
      if (__DEV__ && derived) devWarnOptimisticWhileLoading((store as any)[$THIN]._fam.node);
      thinSetter(store, fn);
    }
  ];
}
