// A key deleted while nobody reads it keeps no node behind: a record used as a
// lookup by ever-new ids (a selection, a cache) stays as small as its live keys.
import { expect, test } from "vitest";
import {
  action,
  createOptimisticStore,
  createProjection,
  createRenderEffect,
  createRoot,
  createSignal,
  createStore,
  flush
} from "../../src/index.js";
import { targetOf } from "../_store/target.js";

const nodes = (s: any) => Object.keys(targetOf(s).n ?? {});

test("a key added and deleted with no reader is released", () => {
  const [s, set] = createStore<Record<number, boolean>>({});
  for (let i = 0; i < 5; i++) {
    set(d => {
      if (i) delete d[i - 1];
      d[i] = true;
    });
    flush();
  }
  expect(nodes(s)).toEqual(["4"]);
  expect(Object.keys(s)).toEqual(["4"]);
});

test("a row removed while selected leaves nothing once its id is deselected", () => {
  const [selected, select] = createStore<Record<number, boolean>>({});
  const removeRow = createRoot(dispose => {
    createRenderEffect(
      () => selected[1],
      () => {}
    );
    return dispose;
  });
  flush();
  select(d => {
    d[1] = true;
  });
  flush();
  removeRow();
  select(d => {
    delete d[1];
    d[2] = true;
  });
  flush();
  expect(nodes(selected)).toEqual(["2"]);
});

test("a held delete is released when it lands, not before", async () => {
  const [s, set] = createStore<Record<string, number>>({});
  set(d => {
    d.a = 1;
  });
  flush();
  let answer!: () => void;
  const done = action(function* () {
    set(d => {
      delete d.a;
    });
    yield new Promise<void>(r => (answer = r));
  })();
  flush();
  expect(s.a).toBe(1);
  expect(Object.keys(s)).toEqual(["a"]);
  answer();
  await done;
  flush();
  expect("a" in s).toBe(false);
  expect(nodes(s)).toEqual([]);
});

test("a deleted initial key stays deleted", () => {
  const [s, set] = createStore<Record<string, number>>({ a: 1, b: 2 });
  set(d => {
    delete d.a;
  });
  flush();
  expect(Object.keys(s)).toEqual(["b"]);
  expect(s.a).toBe(undefined);
});

test("derived and optimistic stores release them too", async () => {
  const [id, setId] = createSignal(0);
  const derived = createRoot(() =>
    createProjection<Record<number, boolean>>(d => {
      const n = id();
      delete d[n - 1];
      d[n] = true;
    }, {})
  );
  flush();
  for (let i = 1; i < 5; i++) {
    setId(i);
    flush();
  }
  expect(Object.keys(derived)).toEqual(["4"]);
  expect(nodes(derived)).toEqual(["4"]);

  const [s, set] = createOptimisticStore<Record<string, number>>({ a: 1 });
  let answer!: () => void;
  const done = action(function* () {
    set(d => {
      d.b = 2;
      delete d.b;
      delete d.a;
    });
    yield new Promise<void>(r => (answer = r));
  })();
  flush();
  expect(Object.keys(s)).toEqual([]);
  answer();
  await done;
  flush();
  expect(Object.keys(s)).toEqual(["a"]);
  expect(nodes(s)).toEqual([]);
});
