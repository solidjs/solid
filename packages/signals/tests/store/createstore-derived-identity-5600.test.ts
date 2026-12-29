// #5600: createStore(x) preserves identity and setter semantics for writable family stores.
import { describe, expect, test } from "vitest";
import {
  action,
  createOptimisticStore,
  createProjection,
  createRenderEffect,
  createRoot,
  createSignal,
  createStore,
  flush,
  mapArray
} from "../../src/index.js";

const tick = () => new Promise(r => setTimeout(r, 0));
const settle = async () => {
  for (let i = 0; i < 3; i++) {
    await tick();
    flush();
  }
};

describe("createStore(x) preserves identity over existing stores (#5600)", () => {
  test("plain store control returns x and writes into x", () => {
    const [x] = createStore({ n: 1 });
    const [s, setS] = createStore(x);
    expect(s).toBe(x);
    expect(s.n).toBe(1);
    setS(d => {
      d.n = 9;
    });
    flush();
    expect(x.n).toBe(9);
    expect(s.n).toBe(9);
  });

  test("derived store returns x, follows source, and writes into x", () => {
    const [count, setCount] = createSignal(1);
    const { x, s, setS } = createRoot(() => {
      const [x] = createStore(() => ({ n: count() }), { n: 0 });
      const [s, setS] = createStore(x);
      return { x, s, setS };
    });
    flush();
    expect(s).toBe(x);
    expect(s.n).toBe(1);
    setCount(2);
    flush();
    expect(x.n).toBe(2);
    expect(s.n).toBe(2);
    setS(d => {
      d.n = 9;
    });
    flush();
    expect(x.n).toBe(9);
    expect(s.n).toBe(9);
    setCount(3);
    flush();
    expect(x.n).toBe(3);
    expect(s.n).toBe(3);
  });

  test("async derived store returns x even before first resolution", async () => {
    const [count, setCount] = createSignal(1);
    const { x, s, setS } = createRoot(() => {
      const [x] = createStore(
        async () => {
          const n = count();
          await tick();
          return { n };
        },
        { n: 0 }
      );
      const [s, setS] = createStore(x);
      return { x, s, setS };
    });
    expect(s).toBe(x);
    await settle();
    expect(x.n).toBe(1);
    expect(s.n).toBe(1);
    setCount(2);
    await settle();
    expect(x.n).toBe(2);
    expect(s.n).toBe(2);
    setS(d => {
      d.n = 9;
    });
    await settle();
    expect(x.n).toBe(9);
    expect(s.n).toBe(9);
  });

  test("a projection is followed too, and its setter cannot write it", () => {
    const [count, setCount] = createSignal(1);
    const { x, s, setS } = createRoot(() => {
      const x = createProjection(() => ({ n: count() }), { n: 0 });
      const [s, setS] = createStore(x);
      return { x, s, setS };
    });
    flush();
    expect(s).toBe(x);
    setS(d => {
      d.n = 9;
    });
    flush();
    expect(s.n).toBe(1);
    setCount(2);
    flush();
    expect(s.n).toBe(2);
  });

  test("derived optimistic store returns x and reverts guess when action settles", async () => {
    const [count, setCount] = createSignal(1);
    const { x, s, setS } = createRoot(() => {
      const [x] = createOptimisticStore(() => ({ n: count() }), { n: 0 });
      const [s, setS] = createStore(x);
      return { x, s, setS };
    });
    await settle();
    expect(s).toBe(x);
    expect(s.n).toBe(1);
    setCount(2);
    await settle();
    expect(x.n).toBe(2);
    expect(s.n).toBe(2);
    let end!: () => void;
    const p = action(function* () {
      setS(d => {
        d.n = 9;
      });
      yield new Promise<void>(r => (end = r));
    })();
    await settle();
    expect(x.n).toBe(9);
    expect(s.n).toBe(9);
    end();
    await p;
    await settle();
    expect(x.n).toBe(2);
    expect(s.n).toBe(2);
  });

  test("plain optimistic store returns x and reverts guess when action settles", async () => {
    const { x, s, setS } = createRoot(() => {
      const [x] = createOptimisticStore({ n: 1 });
      const [s, setS] = createStore(x);
      return { x, s, setS };
    });
    expect(s).toBe(x);
    expect(s.n).toBe(1);
    let end!: () => void;
    const p = action(function* () {
      setS(d => {
        d.n = 9;
      });
      yield new Promise<void>(r => (end = r));
    })();
    await settle();
    expect(x.n).toBe(9);
    expect(s.n).toBe(9);
    end();
    await p;
    await settle();
    expect(x.n).toBe(1);
    expect(s.n).toBe(1);
  });

  test("nested proxy of a derived store returns the same proxy and writes into it", () => {
    const [count, setCount] = createSignal(1);
    const { x, s, setS } = createRoot(() => {
      const [x] = createStore(() => ({ child: { n: count() } }), { child: { n: 0 } });
      const [s, setS] = createStore(x.child);
      return { x, s, setS };
    });
    flush();
    expect(s).toBe(x.child);
    expect(s.n).toBe(1);
    setCount(2);
    flush();
    expect(s.n).toBe(2);
    setS(d => {
      d.n = 9;
    });
    flush();
    expect(x.child.n).toBe(9);
  });

  test("nested proxy of an optimistic store keeps identity, guesses, and reverts", async () => {
    const { x, s, setS } = createRoot(() => {
      const [x] = createOptimisticStore({ rows: [{ id: 1, n: 1 }] });
      const [s, setS] = createStore(x.rows[0]);
      return { x, s, setS };
    });
    expect(s).toBe(x.rows[0]);
    let end!: () => void;
    const p = action(function* () {
      setS(d => {
        d.n = 9;
      });
      yield new Promise<void>(r => (end = r));
    })();
    await settle();
    expect(x.rows[0].n).toBe(9);
    expect(s.n).toBe(9);
    end();
    await p;
    await settle();
    expect(x.rows[0].n).toBe(1);
    expect(s.n).toBe(1);
  });

  test("chained derived store returns x, follows source, and writes into x", () => {
    const [base, setBase] = createStore({ n: 1 });
    const [flag, setFlag] = createSignal(false);
    const { x, s, setS } = createRoot(() => {
      const [x] = createStore(() => (flag() ? { n: 10 } : base), base);
      const [s, setS] = createStore(x);
      return { x, s, setS };
    });
    flush();
    expect(s).toBe(x);
    expect(s.n).toBe(1);
    setBase(d => {
      d.n = 2;
    });
    flush();
    expect(x.n).toBe(2);
    expect(s.n).toBe(2);
    setS(d => {
      d.n = 9;
    });
    flush();
    expect(x.n).toBe(9);
    setFlag(true);
    flush();
    expect(x.n).toBe(10);
    expect(s.n).toBe(10);
  });

  test("setter returning a replacement value works on derived and optimistic stores", async () => {
    const [count] = createSignal(1);
    const { dStore, setD, oStore, setO } = createRoot(() => {
      const [dStore] = createStore(() => ({ n: count() }), { n: 0 });
      const [, setD] = createStore(dStore);
      const [oStore] = createOptimisticStore({ n: 1 });
      const [, setO] = createStore(oStore);
      return { dStore, setD, oStore, setO };
    });
    flush();
    setD(() => ({ n: 7 }));
    flush();
    expect(dStore.n).toBe(7);

    let end!: () => void;
    const p = action(function* () {
      setO(() => ({ n: 8 }));
      yield new Promise<void>(r => (end = r));
    })();
    await settle();
    expect(oStore.n).toBe(8);
    end();
    await p;
    await settle();
    expect(oStore.n).toBe(1);
  });

  test("setter from createStore(optimisticStore) entangles overlapping identical guesses (D-33)", async () => {
    let store!: any, setS!: (fn: (d: any) => void) => void;
    let screen = "";
    createRoot(() => {
      [store] = createOptimisticStore<any>([{ id: 1 }, { id: 2 }]);
      [, setS] = createStore(store);
      const rows = mapArray(
        () => store,
        (row: any) => row.id
      );
      createRenderEffect(
        () => rows().join(),
        v => void (screen = v)
      );
    });
    flush();
    const start = screen;
    const remove = (d: any) => {
      const at = d.findIndex((r: any) => r.id === 1);
      if (at >= 0) d.splice(at, 1);
    };
    let endA!: () => void, endB!: () => void;
    const pA = action(function* () {
      setS(remove);
      yield new Promise<void>(r => (endA = r));
    })();
    await settle();
    const guessed = screen;
    expect(guessed).not.toBe(start);
    const pB = action(function* () {
      setS(remove);
      yield new Promise<void>(r => (endB = r));
    })();
    await settle();
    expect(screen).toBe(guessed);
    endA();
    await pA;
    await settle();
    expect(screen).toBe(guessed);
    endB();
    await pB;
    await settle();
    expect(screen).toBe(start);
  });

  test("setter from createStore(asyncOptimisticStore) keeps OPTIMISTIC_WRITE_BEFORE_LOAD dev guard", async () => {
    const { setS } = createRoot(() => {
      const [x] = createOptimisticStore(async () => ({ n: 1 }), { n: 0 });
      const [, setS] = createStore(x);
      return { setS };
    });
    await expect(
      action(function* () {
        setS(d => {
          d.n = 9;
        });
        yield tick();
      })()
    ).rejects.toThrow("OPTIMISTIC_WRITE_BEFORE_LOAD");
  });
});
