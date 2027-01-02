import { afterEach, describe, expect, it } from "vitest";
import {
  createEffect,
  createMemo,
  createOptimisticStore,
  createProjection,
  createRoot,
  createStore,
  flush,
  untrack
} from "../src/index.js";

// #5889: a projection that mirrors another store's list starts or stops
// mirroring it when its derive runs. A read that is first to run the derive in
// an update must read it as it is after that run.
let dispose: (() => void) | undefined;
afterEach(() => (dispose?.(), (dispose = undefined)));

const sources = {
  createProjection: (fn: () => any) => createProjection(fn, [] as any[], { key: "sku" }),
  "createStore(fn)": (fn: () => any) => createStore(fn, [] as any[], { key: "sku" })[0],
  "createOptimisticStore(fn)": (fn: () => any) =>
    createOptimisticStore(fn, [] as any[], { key: "sku" })[0]
};

const reads: Record<string, (rows: any) => unknown> = {
  length: rows => rows.length,
  index: rows => rows[0]?.sku,
  method: rows => rows.map((r: any) => r.sku).join(),
  in: rows => 0 in rows,
  keys: rows => Object.keys(rows).join(),
  spread: rows => [...rows].length,
  "own key": rows => Object.hasOwn(rows, "0"),
  descriptor: rows => Object.getOwnPropertyDescriptor(rows, "length")!.value,
  "untracked length": rows => untrack(() => rows.length)
};

const apple = () => [{ sku: "apple" }];
const both = () => [{ sku: "pear" }, { sku: "fig" }];

describe.each(Object.entries(sources))("first read in the update, %s", (_, derive) => {
  for (const [name, get] of Object.entries(reads))
    for (const [change, from, to] of [
      ["filled", null, apple],
      ["emptied", apple, null],
      ["replaced", apple, both]
    ] as const)
      it(`${name} of a list ${change}`, () => {
        const shown: unknown[] = [];
        let set!: (fn: (s: any) => any) => void;
        dispose = createRoot(d => {
          const [state, setState] = createStore<any>({
            cart: from && { lines: from() },
            on: false
          });
          set = setState;
          const lines = createMemo(() => (state.cart ? state.cart.lines : []));
          const rows = derive(() => lines());
          // `cart` first: this runs before the projection hears of the change.
          const value = createMemo(() => (state.cart, state.on ? get(rows) : "off"));
          createEffect(value, v => void shown.push(v));
          return d;
        });
        flush();
        set(s => {
          s.on = true;
          s.cart = to && { lines: to() };
        });
        flush();
        expect(shown).toEqual(["off", get(to ? to() : [])]);

        // And it still listens: the next change reaches it.
        set(s => {
          s.cart = { lines: [...both(), ...apple()] };
        });
        flush();
        if (name !== "untracked length") expect(shown.at(-1)).toEqual(get([...both(), ...apple()]));
      });
});

it("a count first read in the update that fills a projection is the new count", () => {
  const shown: boolean[] = [];
  let setCart!: (fn: (s: any) => any) => void, canOrder!: () => boolean, rows!: any[];
  dispose = createRoot(d => {
    const [state, set] = createStore<any>({ cart: null });
    setCart = set;
    const lines = createMemo(() => (state.cart ? state.cart.lines : []));
    rows = createProjection(() => lines(), [] as any[], { key: "sku" });
    canOrder = createMemo(() => state.cart !== null && rows.length > 0);
    createEffect(canOrder, v => void shown.push(v));
    return d;
  });
  flush();
  setCart(s => {
    s.cart = { lines: apple() };
  });
  flush();
  expect(rows.length).toBe(1);
  expect(canOrder()).toBe(true);
  expect(shown).toEqual([false, true]);
});
