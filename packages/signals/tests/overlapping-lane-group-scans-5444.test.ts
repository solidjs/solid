import { afterEach, expect, it } from "vitest";
import {
  action,
  createMemo,
  createOptimisticStore,
  createRenderEffect,
  createRoot,
  flush
} from "../src/index.js";
import { lanes } from "../src/core/lanes.js";

afterEach(() => flush());

const settle = async () => {
  for (let i = 0; i < 4; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

/** `n` rows with a save each. Every memo reads the rows `reads` gives it. */
function board(n: number, reads: number[][]) {
  const saves: (() => void)[] = [];
  let done = 0;
  const set = createRoot(() => {
    const [state, set] = createOptimisticStore({
      todos: Array.from({ length: n }, () => ({ done: false }))
    });
    for (const rows of reads) {
      const count = createMemo(() => rows.filter(i => state.todos[i].done).length);
      createRenderEffect(count, () => {});
    }
    createRenderEffect(
      () => state.todos.filter(t => t.done).length,
      v => void (done = v)
    );
    return set;
  });
  flush();
  const toggle = action(function* (i: number) {
    set(s => {
      s.todos[i].done = true;
    });
    yield new Promise<void>(resolve => saves.push(resolve));
  });
  return { toggle, saves, done: () => done };
}

const all = (n: number) => [Array.from({ length: n }, (_, i) => i)];
const pairs = (n: number) => Array.from({ length: n - 1 }, (_, i) => [i, i + 1]);

for (const [name, reads] of [
  ["one memo over every row", all],
  ["memos over neighboring rows", pairs]
] as const)
  it(`one more overlapping action does not rescan every lane per linked lane: ${name}`, async () => {
    const n = 30;
    const b = board(n, reads(n));
    for (let i = 0; i < n - 1; i++) {
      b.toggle(i);
      flush();
    }
    expect(lanes.length).toBe(n - 1);

    let scanned = 0;
    for (const l of lanes) {
      const parent = l._parent;
      Object.defineProperty(l, "_parent", { get: () => (scanned++, parent), configurable: true });
    }
    b.toggle(n - 1);
    flush();
    // Before #5444's fix this was about n^3.
    expect(scanned).toBeLessThan(n * n);

    expect(b.done()).toBe(n);
    for (const save of b.saves) save();
    await settle();
    expect(b.done()).toBe(0);
    expect(lanes.length).toBe(0);
  });
