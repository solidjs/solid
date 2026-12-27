import { describe, expect, test } from "vitest";
import { createStore, flush } from "../../src/index.js";

describe("an untracked record read", () => {
  test("asks a raw value for one descriptor and one get", () => {
    const traps: string[] = [];
    const raw = new Proxy(
      { name: "a" },
      {
        get: (t, k, r) => (k === "name" && traps.push("get"), Reflect.get(t, k, r)),
        getOwnPropertyDescriptor: (t, k) => (
          k === "name" && traps.push("descriptor"),
          Reflect.getOwnPropertyDescriptor(t, k)
        )
      }
    );
    const [store] = createStore({ item: raw });
    const item = store.item;
    traps.length = 0;
    expect(item.name).toBe("a");
    expect(traps).toEqual(["descriptor", "get"]);
  });

  test("runs an own getter and a class getter against the store", () => {
    class Item {
      n = 2;
      get double() {
        return this.n * 2;
      }
    }
    const [store, setStore] = createStore({
      item: new Item(),
      plain: {
        n: 1,
        get next() {
          return this.n + 1;
        }
      }
    });
    expect([store.item.double, store.plain.next]).toEqual([4, 2]);
    setStore(s => {
      s.item.n = 5;
      s.plain.n = 6;
    });
    flush();
    expect([store.item.double, store.plain.next]).toEqual([10, 7]);
  });

  test("returns the same child proxy as a second read, and functions as they are", () => {
    const fn = () => 1;
    const [store] = createStore({ child: { a: 1 }, fn, slice: Array.prototype.slice });
    expect(store.child).toBe(store.child);
    expect(store.child).not.toBe(undefined);
    expect(store.fn).toBe(fn);
    expect(store.slice).toBe(Array.prototype.slice);
  });

  test("an own key that shadows a prototype member reads the own value", () => {
    const [store] = createStore({ map: { toString: "text", constructor: 1 } as any });
    expect(store.map.toString).toBe("text");
    expect(store.map.constructor).toBe(1);
  });
});
