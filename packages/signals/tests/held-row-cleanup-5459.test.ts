// #5459: a row a held change removes keeps its cleanups until the hold
// commits, like any frame a held pass replaces (zombie). Its owner is
// disposed by `mapArray`'s own pass, and `dispose()` parks it on that pass.
import { test, expect } from "vitest";
import {
  action,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  mapArray,
  onCleanup,
  repeat
} from "../src/index.js";

const settle = async () => {
  for (let i = 0; i < 4; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

test("#5459 a row removed by a held change keeps its cleanup until the hold commits", async () => {
  let finish!: () => void;
  let screen: number[] = [];
  const log: string[] = [];
  let remove!: (id: number) => void;
  let dispose!: () => void;
  createRoot(d => {
    dispose = d;
    const [list, setList] = createSignal([{ id: 1 }, { id: 2 }, { id: 3 }]);
    remove = action(function* (id: number) {
      setList(rs => rs.filter(r => r.id !== id));
      yield new Promise<void>(r => (finish = r));
    });
    const rows = mapArray(list, r => {
      onCleanup(() => log.push("cleanup " + r.id));
      return r.id;
    });
    createRenderEffect(rows, v => void (screen = v));
  });
  await settle();
  remove(1);
  await settle();
  expect(screen).toEqual([1, 2, 3]);
  expect(log).toEqual([]);
  finish();
  await settle();
  expect(screen).toEqual([2, 3]);
  expect(log).toEqual(["cleanup 1"]);
  dispose();
  expect(log.slice(1).sort()).toEqual(["cleanup 2", "cleanup 3"]);
});

test("#5459 emptying a list or shrinking a repeat under a hold keeps cleanups until it commits", async () => {
  let finish!: () => void;
  let screen: unknown[] = [];
  const log: string[] = [];
  let clear!: () => void;
  createRoot(() => {
    const [list, setList] = createSignal([1, 2]);
    const [count, setCount] = createSignal(2);
    clear = action(function* () {
      setList([]);
      setCount(1);
      yield new Promise<void>(r => (finish = r));
    });
    const rows = mapArray(list, r => {
      onCleanup(() => log.push("row " + r));
      return r;
    });
    const reps = repeat(count, i => {
      onCleanup(() => log.push("rep " + i));
      return i;
    });
    createRenderEffect(
      () => [rows(), reps()],
      v => void (screen = v)
    );
  });
  await settle();
  clear();
  await settle();
  expect(screen).toEqual([
    [1, 2],
    [0, 1]
  ]);
  expect(log).toEqual([]);
  finish();
  await settle();
  expect(screen).toEqual([[], [0]]);
  expect(log.sort()).toEqual(["rep 1", "row 1", "row 2"]);
});

test("#5459 an unheld removal still cleans up within the same flush", () => {
  const log: string[] = [];
  let set!: (v: number[]) => void;
  createRoot(() => {
    const [list, setList] = createSignal([1, 2]);
    set = setList;
    const rows = mapArray(list, r => {
      onCleanup(() => log.push("cleanup " + r));
      return r;
    });
    createRenderEffect(rows, () => {});
  });
  flush();
  set([2]);
  flush();
  expect(log).toEqual(["cleanup 1"]);
});
