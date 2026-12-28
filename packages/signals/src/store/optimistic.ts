import { devGuardOptimisticBeforeLoad, devWarnOptimisticWhileLoading } from "../core/dev.js";
import { joinHeard, guessedValueOf, guessWith, optimisticWrite, truthOf } from "../core/forks.js";
import { listEngine } from "./list.js";
import { createProjectionInternal } from "./projection.js";
import {
  $STORE,
  chainedRaw,
  installGuesses,
  installList,
  storeSetter,
  unwrapStore
} from "./store.js";
import { isWrappable, type ProjectionOptions, type Store } from "./types.js";

/** `reconcile` would write nothing into `a` from `b` (the server's echo of a
 * guessed row, #3898). */
function echoes(a: any, b: any): boolean {
  if (a === b) return true;
  if (!isWrappable(a) || !isWrappable(b)) return false;
  a = unwrapStore(a);
  b = unwrapStore(b);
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
// A slot is an ordinary node: a setter's write is a guess on it, the derive's
// the truth beneath. When either shows is the engine's (core/forks.ts).
installGuesses(optimisticWrite as any, guessedValueOf, truthOf, echo, guessWith);
installList(listEngine);

export function makeOptimisticStore<T extends object = {}>(
  first: any,
  second?: any,
  third?: any
): [Store<T>, (fn: (draft: T) => T | void) => void] {
  const derived = typeof first === "function";
  const store = createProjectionInternal(
    (derived ? first : null) as any,
    (derived ? second : first) as T,
    (derived ? third : second) as ProjectionOptions,
    true
  );
  return [
    store,
    (fn: (draft: T) => T | void) => (
      __DEV__ &&
        derived &&
        (devGuardOptimisticBeforeLoad((store as any)[$STORE]._fam.node),
        devWarnOptimisticWhileLoading((store as any)[$STORE]._fam.node)),
      storeSetter(store, fn),
      // One that found nothing to write in a guess it read depends on it too.
      joinHeard()
    )
  ];
}
