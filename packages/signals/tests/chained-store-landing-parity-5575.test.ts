/**
 * An optimistic list over another store shows an action's write to that store
 * as a list derived from a plain array does: beneath the other guesses on it,
 * with the rows they moved, added or removed (D-33, D-34, #5575).
 */
import { afterEach, describe, expect, test } from "vitest";
import {
  action,
  createOptimisticStore,
  createRenderEffect,
  createRoot,
  createSignal,
  createStore,
  flush,
  mapArray
} from "../src/index.js";

type Row = { id: number; who: string };
type Edit = (rows: Row[]) => Row[] | void;
const tick = async () => {
  for (let i = 0; i < 5; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

let dispose: (() => void) | undefined;
afterEach(() => (dispose?.(), (dispose = undefined)));

const firsts: Record<string, Edit | null> = {
  "no guess": null,
  "the written value": d => void (d[0].who = "A"),
  "another value": d => void (d[0].who = "Z"),
  "an added row": d => void d.push({ id: 9, who: "n" }),
  "a removed row": d => d.filter(x => x.id !== 1)
};
const writes: Record<string, Edit> = {
  "sets a field": d => void (d[0].who = "A"),
  "replaces a row": d => d.map(x => (x.id === 1 ? { ...x, who: "A" } : x)),
  "replaces every row": d => d.map(x => ({ ...x, who: x.who.toUpperCase() })),
  "adds a row": d => [...d, { id: 9, who: "n" }],
  "adds a row first": d => [{ id: 9, who: "n" }, ...d],
  "removes a row": d => d.filter(x => x.id !== 1),
  "moves rows": d => [d[2], d[1], d[0]]
};
const guesses: Record<string, Edit> = {
  "a removal": d => d.filter(x => x.id !== 2),
  "an added row": d => void d.push({ id: 7, who: "g" }),
  "a move": d => [d[1], d[0], d[2]].filter(Boolean),
  "a field": d => void (d[1].who = "G")
};

async function run(chained: boolean, first: Edit | null, write: Edit, guess: Edit) {
  const waits: Record<string, () => void> = {};
  const ask = (k: string) => new Promise<void>(r => (waits[k] = r));
  const init = (): Row[] => [
    { id: 1, who: "a" },
    { id: 2, who: "b" },
    { id: 3, who: "c" }
  ];
  let seen = "";
  let rows = "";
  let a!: () => unknown;
  let b!: () => unknown;
  createRoot(d => {
    dispose = d;
    let source: () => Row[];
    let set: (fn: Edit) => void;
    if (chained) {
      const [store, setStore] = createStore(init());
      source = () => store;
      set = fn => setStore(fn as any);
    } else {
      const [value, setValue] = createSignal(init());
      source = value;
      set = fn =>
        setValue(prev => {
          const copy = structuredClone(prev);
          return fn(copy) ?? copy;
        });
    }
    const [view, setView] = createOptimisticStore<Row[]>(source, [], { key: "id" });
    createRenderEffect(
      () => view.map(x => x.id + x.who).join(" "),
      v => void (seen = v)
    );
    const mapped = mapArray(
      () => view,
      x => () => x.id + x.who
    );
    createRenderEffect(
      () =>
        mapped()
          .map(r => r())
          .join(" "),
      v => void (rows = v)
    );
    a = action(function* () {
      if (first) setView(first);
      yield ask("a");
      set(write);
    });
    b = action(function* () {
      setView(guess);
      yield ask("b");
    });
  });
  const log: string[] = [];
  const snap = () => {
    expect(rows).toBe(seen);
    log.push(seen);
  };
  await tick();
  a();
  await tick();
  b();
  await tick();
  snap();
  waits.a();
  await tick();
  snap();
  waits.b();
  await tick();
  snap();
  dispose!();
  dispose = undefined;
  return log;
}

describe("an optimistic list over a store matches one over an array (#5575)", () => {
  for (const f in firsts)
    for (const w in writes)
      test(`an action guesses ${f} and ${w}`, async () => {
        for (const g in guesses) {
          const plain = await run(false, firsts[f], writes[w], guesses[g]);
          expect([g, await run(true, firsts[f], writes[w], guesses[g])]).toEqual([g, plain]);
        }
      });
});

test("an insert and a removal land under another action's guess", async () => {
  expect(await run(true, null, writes["adds a row"], guesses["a removal"])).toEqual([
    "1a 3c",
    "1a 3c 9n",
    "1a 2b 3c 9n"
  ]);
  expect(await run(true, null, writes["removes a row"], guesses["an added row"])).toEqual([
    "1a 2b 3c 7g",
    "2b 3c 7g",
    "2b 3c"
  ]);
});

test("a field guess stays on a row another write replaces", async () => {
  expect(await run(true, null, writes["replaces every row"], guesses["a field"])).toEqual([
    "1a 2G 3c",
    "1A 2G 3C",
    "1A 2B 3C"
  ]);
});
