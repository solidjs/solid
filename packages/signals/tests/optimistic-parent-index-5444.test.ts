/**
 * #5444: overlapping optimistic actions + one memo over their values was
 * O(n^4) because `nestedBlocked` walked every live lane. A parent→kids index
 * keeps that walk O(kids).
 */
import { afterEach, describe, expect, it } from "vitest";
import {
  action,
  createMemo,
  createOptimisticStore,
  createRenderEffect,
  createRoot,
  flush
} from "../src/index.js";
import {
  nestedBlockedScans,
  resetNestedBlockedScans
} from "../src/core/lanes.js";

afterEach(() => flush());

const settle = async () => {
  for (let i = 0; i < 4; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

async function openOverlapping(n: number, withCount: boolean) {
  const saves: Array<() => void> = [];
  const set = createRoot(() => {
    const [state, setState] = createOptimisticStore({
      todos: Array.from({ length: n }, () => ({ done: false }))
    });
    for (let i = 0; i < n; i++) createRenderEffect(() => state.todos[i].done, () => {});
    if (withCount) {
      const remaining = createMemo(() => state.todos.filter(t => !t.done).length);
      createRenderEffect(remaining, () => {});
    }
    return setState;
  });
  flush();

  const toggle = action(function* (i: number) {
    set(s => {
      s.todos[i].done = true;
    });
    yield new Promise<void>(resolve => saves.push(resolve));
  });

  resetNestedBlockedScans();
  for (let i = 0; i < n; i++) {
    toggle(i);
    flush();
  }
  const scans = nestedBlockedScans;
  for (const resolve of saves) resolve();
  await settle();
  return scans;
}

describe("#5444 nestedBlocked parent index", () => {
  it("visits far fewer lanes with a memo than a full lanes scan would", async () => {
    const n = 40;
    // A full scan per nestedBlocked call is O(n) and those calls are O(n^2)
    // per flush across n flushes → ~n^4. The index must stay well below n^3.
    const scans = await openOverlapping(n, true);
    expect(scans).toBeLessThan(n * n * n);
  });

  it("neighboring pairwise memos still show each toggle under a hold", async () => {
    const n = 10;
    let doneCount = 0;
    const saves: Array<() => void> = [];
    const set = createRoot(() => {
      const [state, setState] = createOptimisticStore({
        todos: Array.from({ length: n }, () => ({ done: false }))
      });
      for (let i = 0; i < n - 1; i++) {
        const a = i;
        const b = i + 1;
        createMemo(() => (state.todos[a].done ? 1 : 0) + (state.todos[b].done ? 1 : 0));
      }
      createRenderEffect(
        () => state.todos.filter(t => t.done).length,
        v => void (doneCount = v)
      );
      return setState;
    });
    flush();

    const toggle = action(function* (i: number) {
      set(s => {
        s.todos[i].done = true;
      });
      yield new Promise<void>(resolve => saves.push(resolve));
    });

    for (let i = 0; i < n; i++) {
      toggle(i);
      flush();
    }
    // Pairwise memos link every lane into one group; the screen still shows
    // every guess while the actions are open.
    expect(doneCount).toBe(n);
    for (const resolve of saves) resolve();
    await settle();
    // No server truth was written: guesses revert when the holds end.
    expect(doneCount).toBe(0);
  });
});
