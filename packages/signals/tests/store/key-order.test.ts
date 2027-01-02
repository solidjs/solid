/**
 * Index keys a store adds past its raw object (setter, derive or optimistic
 * writes) enumerate in `Reflect.ownKeys` order: ascending and before the
 * named keys, as a plain object lists them.
 */
import { describe, expect, it } from "vitest";
import {
  action,
  createEffect,
  createMemo,
  createOptimisticStore,
  createProjection,
  createRoot,
  createSignal,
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
  it("orders newly added properties by writes, even if they were read first", () => {
    const [state, setState] = createStore<Record<string, boolean>>({});
    const dispose = createRoot(dispose => {
      for (const key of ["third", "second"])
        createEffect(
          () => state[key],
          () => {}
        );
      return dispose;
    });

    try {
      flush();
      for (const key of ["first", "second", "third"]) {
        setState(draft => {
          draft[key] = true;
        });
        flush();
      }
      expect(Object.keys(state)).toEqual(["first", "second", "third"]);
    } finally {
      dispose();
    }
  });

  it("orders a derived store's and an optimistic store's added keys by writes too", () => {
    const order = ["first", "second", "third"];
    const [step, setStep] = createSignal(0);
    const [opt, setOpt] = createOptimisticStore<Record<string, boolean>>({});
    let derived!: Record<string, boolean>;
    const dispose = createRoot(dispose => {
      derived = createProjection<Record<string, boolean>>(d => {
        for (const key of order.slice(0, step())) d[key] = true;
      }, {});
      for (const key of ["third", "second"])
        for (const s of [derived, opt])
          createEffect(
            () => s[key],
            () => {}
          );
      return dispose;
    });
    flush();
    for (let i = 1; i <= 3; i++) {
      setStep(i);
      flush();
    }
    expect(Object.keys(derived)).toEqual(order);

    let seen!: string[];
    setOpt(d => {
      for (const key of order) d[key] = true;
      seen = Object.keys(d);
    });
    expect(seen).toEqual(order);
    flush();
    dispose();
  });

  it("keeps a shown key's place while its delete and re-add waits", async () => {
    const [s, set] = createStore<Record<string, number>>({});
    set(d => {
      d.a = 1;
      d.b = 2;
    });
    flush();
    let answer!: () => void;
    const done = action(function* () {
      set(d => {
        delete d.a;
        d.a = 2;
      });
      yield new Promise<void>(r => (answer = r));
    })();
    expect(Object.keys(s)).toEqual(["a", "b"]);
    flush();
    expect([s.a, Object.keys(s)]).toEqual([1, ["a", "b"]]);
    answer();
    await done;
    flush();
    expect(s.a).toBe(2);
  });

  it("keeps the truth's order once a guess that deleted and re-added a key ends", async () => {
    const [s, set] = createRoot(() =>
      createOptimisticStore<Record<string, number>>(() => ({ a: 1, b: 2 }), {})
    );
    flush();
    let answer!: () => void;
    const done = action(function* () {
      set(d => {
        delete d.a;
        d.a = 2;
      });
      yield new Promise<void>(r => (answer = r));
    })();
    flush();
    expect(s.a).toBe(2);
    answer();
    await done;
    flush();
    expect([s.a, Object.keys(s)]).toEqual([1, ["a", "b"]]);
  });

  it("lists a key set twice in one write where it was first set", () => {
    const [s, set] = createStore<Record<string, number>>({});
    void s.b;
    createRoot(() =>
      createEffect(
        () => [s.b, s.a],
        () => {}
      )
    );
    flush();
    set(d => {
      d.a = 1;
      d.b = 2;
      d.a = 3;
    });
    flush();
    expect(Object.keys(s)).toEqual(["a", "b"]);
  });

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
