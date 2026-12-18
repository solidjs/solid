import { test, expect } from "vitest";
import {
  action,
  createLoadingBoundary,
  createMemo,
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

test("a row removed by a held change keeps its cleanup until the hold commits (#5459)", async () => {
  let finish!: () => void;
  let screen: number[] = [];
  const log: string[] = [];
  let remove!: (id: number) => void;
  createRoot(() => {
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
});

test("held multi-row dispose keeps newest-first cleanup order (#5459)", async () => {
  let finish!: () => void;
  let screen: number[] = [];
  const log: string[] = [];
  let clear!: () => void;
  createRoot(() => {
    const [list, setList] = createSignal([{ id: 1 }, { id: 2 }, { id: 3 }]);
    clear = action(function* () {
      setList([]);
      yield new Promise<void>(r => (finish = r));
    });
    const rows = mapArray(list, r => {
      onCleanup(() => log.push("cleanup " + r.id));
      return r.id;
    });
    createRenderEffect(rows, v => void (screen = v));
  });
  await settle();
  clear();
  await settle();
  expect(screen).toEqual([1, 2, 3]);
  expect(log).toEqual([]);
  finish();
  await settle();
  expect(screen).toEqual([]);
  // dispose(false) walks newest-first; parked drain must match (#3572).
  expect(log).toEqual(["cleanup 3", "cleanup 2", "cleanup 1"]);
});

test("a row inserted under one hold still parks cleanup when removed under a later hold (#5459)", async () => {
  let finishInsert!: () => void;
  let finishRemove!: () => void;
  let screen: number[] = [];
  const log: string[] = [];
  let insert!: () => void;
  let remove!: () => void;
  const row1 = { id: 1 };
  const row2 = { id: 2 };
  createRoot(() => {
    const [list, setList] = createSignal([row1]);
    insert = action(function* () {
      setList([row1, row2]);
      yield new Promise<void>(r => (finishInsert = r));
    });
    remove = action(function* () {
      setList([row1]);
      yield new Promise<void>(r => (finishRemove = r));
    });
    const rows = mapArray(list, r => {
      onCleanup(() => log.push("cleanup " + r.id));
      return r.id;
    });
    createRenderEffect(rows, v => void (screen = v));
  });
  await settle();
  insert();
  await settle();
  finishInsert();
  await settle();
  expect(screen).toEqual([1, 2]);
  expect(log).toEqual([]);

  remove();
  await settle();
  expect(screen).toEqual([1, 2]);
  expect(log).toEqual([]);
  finishRemove();
  await settle();
  expect(screen).toEqual([1]);
  expect(log).toEqual(["cleanup 2"]);
});

test("an aborted held insert runs cleanup at abort, not at commit (#5459/#2903)", async () => {
  let finish!: () => void;
  let resolveRow!: (v: string) => void;
  const created: string[] = [];
  const log: string[] = [];
  let screen = "";
  let insert!: () => void;
  createRoot(() => {
    const [list, setList] = createSignal(["a"]);
    const pending = createMemo(() => new Promise<string>(r => (resolveRow = r)));
    insert = action(function* () {
      setList(["a", "x"]);
      yield new Promise<void>(r => (finish = r));
    });
    const rows = mapArray(list, item => {
      created.push(item);
      onCleanup(() => log.push("cleanup " + item));
      if (item === "x") return `x:${pending()}`;
      return item;
    });
    const view = createLoadingBoundary(
      () => rows().join(","),
      () => "loading"
    );
    createRenderEffect(view, v => void (screen = v));
  });
  await settle();
  expect(screen).toBe("a");
  insert();
  await settle();
  expect(created.filter(i => i === "x").length).toBeGreaterThan(0);
  // Pass aborted on "x"; the never-shown row must already be cleaned up.
  expect(log).toEqual(["cleanup x"]);
  expect(screen).toBe("a");
  resolveRow("go");
  finish();
  await settle();
  expect(log.filter(e => e === "cleanup x").length).toBe(1);
});

test("a repeat row removed by a held change keeps its cleanup until the hold commits (#5459)", async () => {
  let finish!: () => void;
  let screen: number[] = [];
  const log: string[] = [];
  let shrink!: () => void;
  createRoot(() => {
    const [count, setCount] = createSignal(3);
    shrink = action(function* () {
      setCount(2);
      yield new Promise<void>(r => (finish = r));
    });
    const rows = repeat(count, i => {
      onCleanup(() => log.push("cleanup " + i));
      return i;
    });
    createRenderEffect(rows, v => void (screen = v));
  });
  await settle();
  shrink();
  await settle();
  expect(screen).toEqual([0, 1, 2]);
  expect(log).toEqual([]);
  finish();
  await settle();
  expect(screen).toEqual([0, 1]);
  expect(log).toEqual(["cleanup 2"]);
});
