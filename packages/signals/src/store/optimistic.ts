/** Stores are outside the bounded build (execution forks, core/forks.ts):
 * an optimistic store needs store-level forks, not written yet. */
export function makeOptimisticStore(..._: any[]): any {
  throw new Error("createOptimisticStore is not part of the execution-fork experiment");
}
