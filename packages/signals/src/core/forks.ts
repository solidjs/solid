import type { Computed, Signal } from "./types.js";
import { setSignal } from "./core.js";
export function isPending(fn: () => unknown): boolean {
  fn();
  return false;
}
export function latest<T>(fn: () => T): T {
  return fn();
}
export function optimisticWrite<T>(el: Signal<T> | Computed<T>, v: T | ((p: T) => T)): T {
  return setSignal(el as any, v as any) as T;
}
