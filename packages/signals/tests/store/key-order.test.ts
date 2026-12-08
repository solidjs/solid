/**
 * Keys a store adds past its raw object (setter, derive or optimistic writes)
 * enumerate in `Reflect.ownKeys` order: array indexes ascending and first,
 * symbols last.
 */
import { describe, expect, it } from "vitest";
import {
  action,
  createMemo,
  createOptimisticStore,
  createProjection,
  createRoot,
  createStore,
  flush,
  snapshot
} from "../../src/index.js";

const plainKeys = (seed: object, write: (o: any) => void) => {
  const o: any = { ...seed };
  write(o);
  return Reflect.ownKeys(o);
};

describe("store key order", () => {
  it("lists an index key added to a record before its named keys", () => {
    const write = (d: any) => {
      d[0] = "x";
    };
    const [s, set] = createStore<any>({ a: 1 });
    set(write);
    flush();
    expect(Reflect.ownKeys(s)).toEqual(plainKeys({ a: 1 }, write));
    expect(Object.keys(s)).toEqual(["0", "a"]);
    expect(JSON.stringify(s)).toBe('{"0":"x","a":1}');
  });

  it("lists an added 2^32 - 1 key as a named key, not an index", () => {
    const write = (d: any) => {
      d[4294967295] = "max";
      d[5] = "i";
    };
    const [s, set] = createStore<any>({ b: 1 });
    set(write);
    flush();
    expect(Reflect.ownKeys(s)).toEqual(plainKeys({ b: 1 }, write));
    expect(Object.keys(s)).toEqual(["5", "b", "4294967295"]);
  });

  it("lists added index keys in ascending order", () => {
    const write = (d: any) => {
      d.byId[3] = "c";
      d.byId[1] = "a";
    };
    const [s, set] = createStore<any>({ byId: { 10: "j", name: "n" } });
    set(write);
    flush();
    expect(Object.keys(s.byId)).toEqual(["1", "3", "10", "name"]);
    expect(Object.keys(s.byId)).toEqual(Object.keys(snapshot(s).byId));
  });

  it("lists a string key added after a symbol of the seed before the symbol", () => {
    const meta = Symbol("meta");
    const write = (d: any) => {
      d.b = 2;
    };
    const [s, set] = createStore<any>({ a: 1, [meta]: true });
    set(write);
    flush();
    expect(Reflect.ownKeys(s)).toEqual(["a", "b", meta]);
    expect(Reflect.ownKeys(s)).toEqual(plainKeys({ a: 1, [meta]: true }, write));
  });

  it("lists a named key added to an array before the array's symbols", () => {
    const meta = Symbol("meta");
    const seed: any = ["x"];
    seed[meta] = true;
    const [s, set] = createStore<any>(seed);
    set((d: any) => {
      d.label = "l";
    });
    flush();
    expect(Reflect.ownKeys(s)).toEqual(["0", "length", "label", meta]);
  });

  it("orders the keys a projection's derive adds", () => {
    const meta = Symbol("meta");
    const [src, setSrc] = createStore({ on: false });
    let p!: any;
    let keys!: () => (string | symbol)[];
    createRoot(() => {
      p = createProjection(
        (d: any) => {
          if (src.on) {
            d[0] = "x";
            d.b = 2;
            d.list[3] = "c";
          }
        },
        { a: 1, [meta]: true, list: { 10: "j" } } as any
      );
      keys = createMemo(() => Reflect.ownKeys(p));
    });
    flush();
    setSrc(d => {
      d.on = true;
    });
    flush();
    expect(keys()).toEqual(["0", "a", "list", "b", meta]);
    expect(Object.keys(p.list)).toEqual(["3", "10"]);
  });

  it("orders the keys a derived store adds over a store seed", () => {
    const meta = Symbol("meta");
    const [inner] = createStore<any>({ a: 1, [meta]: true });
    const [src, setSrc] = createStore({ on: false });
    let keys!: () => (string | symbol)[];
    createRoot(() => {
      const [p] = createStore((d: any) => {
        if (src.on) {
          d[0] = "x";
          d.b = 2;
        }
      }, inner);
      keys = createMemo(() => Reflect.ownKeys(p));
    });
    flush();
    setSrc(d => {
      d.on = true;
    });
    flush();
    expect(keys()).toEqual(["0", "a", "b", meta]);
  });

  it("orders the keys an optimistic write adds", () => {
    const meta = Symbol("meta");
    let o!: any, setO!: any;
    let keys!: () => (string | symbol)[];
    createRoot(() => {
      [o, setO] = createOptimisticStore<any>({ a: 1, [meta]: true, list: { 10: "j" } });
      keys = createMemo(() => Reflect.ownKeys(o));
    });
    flush();
    const act = action(function* () {
      setO((d: any) => {
        d[0] = "x";
        d.b = 2;
        d.list[3] = "c";
      });
      yield new Promise(() => {});
    });
    act();
    flush();
    expect(keys()).toEqual(["0", "a", "list", "b", meta]);
    expect(Object.keys(o.list)).toEqual(["3", "10"]);
  });

  it("re-runs a keys reader into the ordered keys", () => {
    const [s, set] = createStore<any>({ list: { 10: "j" } });
    let keys!: () => string;
    createRoot(() => {
      keys = createMemo(() => Object.keys(s.list).join(","));
    });
    flush();
    expect(keys()).toBe("10");
    set((d: any) => {
      d.list[3] = "c";
    });
    flush();
    expect(keys()).toBe("3,10");
  });
});
