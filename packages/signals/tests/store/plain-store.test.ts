// `createPlainStore`: what the compiler's plain-store pass turns `createStore(value)` into.
import { describe, expect, it, vi } from "vitest";
import {
  createEffect,
  createOptimisticStore,
  createPlainStore,
  createProjection,
  createRenderEffect,
  createRoot,
  createStore,
  flush,
  reconcile,
  snapshot
} from "../../src/index.js";

type Engine = typeof import("../../src/index.js");

async function freshEngine(): Promise<Engine> {
  vi.resetModules();
  return import("../../src/index.js");
}

const json = (v: unknown) => JSON.parse(JSON.stringify(v));

describe("createPlainStore is createStore of a value", () => {
  it("shares the raw's one proxy, and its setter writes the same store", () => {
    const raw = { a: { n: 1 }, list: [1, 2] };
    const [plain, setPlain] = createPlainStore(raw);
    const [store, setStore] = createStore(raw);
    expect(plain).toBe(store);
    const seen: string[] = [];
    createRoot(() => {
      createRenderEffect(
        () => `${plain.a.n}/${plain.list.length}`,
        v => void seen.push(v)
      );
    });
    flush();
    setPlain((d: any) => void d.list.push(3));
    flush();
    setStore(d => void (d.a.n = 2));
    flush();
    expect(seen).toEqual(["1/2", "1/3", "2/3"]);
    expect(raw).toEqual({ a: { n: 1 }, list: [1, 2] });
  });

  it("takes the options, and a store it is given is that store", () => {
    const row = { id: 1 };
    expect(createPlainStore([row], { shallow: true })[0][0]).toBe(row);
    const [plain] = createStore({ a: 1 });
    expect(createPlainStore(plain)[0]).toBe(plain);
    createRoot(dispose => {
      const derived = createProjection<{ a: number }>(d => void (d.a = 1), { a: 0 });
      const [optimistic] = createOptimisticStore({ a: 1 });
      expect(createPlainStore(derived)[0]).toBe(derived);
      expect(createPlainStore(optimistic)[0]).toBe(optimistic);
      dispose();
    });
  });

  for (const value of [undefined, null, 1, "a"])
    it(`answers ${JSON.stringify(value)} as createStore does`, () => {
      const outcome = (create: any) => {
        try {
          return typeof create(value)[0];
        } catch (error) {
          return String(error);
        }
      };
      expect(outcome(createPlainStore)).toBe(outcome(createStore));
    });
});

// The engine skips its derived-store branches until the first derived store.
describe("plain stores and the first derived store of the page", () => {
  async function scenario(derivedFirst: boolean): Promise<unknown[]> {
    const s = await freshEngine();
    const log: unknown[] = [];
    let dispose!: () => void;
    const rows = [
      { id: 1, tags: ["a"] },
      { id: 2, tags: ["b"] }
    ];
    if (derivedFirst) s.createRoot(d => (s.createProjection(() => {}, {}), d()));
    const [store, setStore] = s.createPlainStore({ rows, n: 0, held: { x: 1 } }) as any;
    const [other, setOther] = s.createPlainStore({ row: store.rows[0] }) as any;
    s.createRoot(d => {
      dispose = d;
      s.createRenderEffect(
        () => json(store),
        v => void log.push("plain", v)
      );
      s.createRenderEffect(
        () => ["held" in store, Object.keys(store).join(), other.row.tags.length],
        v => void log.push("shape", v)
      );
    });
    s.flush();
    const write = (label: string, fn: () => void) => {
      log.push(label);
      fn();
      s.flush();
    };
    write("before", () => setStore((d: any) => void (d.rows[1].tags.push("c"), delete d.held)));
    write("reconcile", () =>
      setStore(s.reconcile({ rows: [{ id: 2, tags: ["b"] }, rows[0]], n: 1 }, "id"))
    );
    const [view, setView, optimistic, setOptimistic] = s.createRoot(() => {
      const total = s.createProjection<any>(
        d => void ((d.total = store.rows.length), (d.first = store.rows[0])),
        {}
      );
      const view = s.createStore<any>(() => store);
      const optimistic = s.createOptimisticStore<any>(store);
      s.createRenderEffect(
        () => [json(total), json(view[0]), json(optimistic[0])],
        v => void log.push("derived", v)
      );
      return [...view, ...optimistic] as const;
    });
    s.flush();
    write("after", () => setStore((d: any) => void (d.rows.push({ id: 3, tags: [] }), d.n++)));
    write("through the other holder", () => setOther((d: any) => void (d.row.tags = ["z"])));
    write("the view", () => setView((d: any) => void (d.n = 5)));
    write("a guess", () => setOptimistic((d: any) => void (d.n = 9)));
    write("returned", () => setStore(() => ({ rows: [rows[1]], n: 0 }) as any));
    log.push(json(s.snapshot(store)), json(view), json(optimistic), json(other));
    dispose();
    return log;
  }

  it("read and write the same whichever came first", async () => {
    const plainFirst = await scenario(false);
    expect(plainFirst.length).toBeGreaterThan(20);
    expect(plainFirst).toEqual(await scenario(true));
  });
});

describe("a setter's returned value", () => {
  const make = () => ({ a: { n: 1 }, list: [{ id: 1, t: "a" }] });
  type State = ReturnType<typeof make>;
  it.each([
    ["plain", (raw: State) => createStore(raw)],
    ["derived", (raw: State) => createStore<State>(() => {}, raw)]
  ] as const)("undoes a write below its own raw that nothing tracked: %s", (_, create) => {
    const raw = make();
    const [store, setStore] = createRoot(() => create(raw));
    flush();
    setStore(d => void ((d.a.n = 2), (d.list[0].t = "b")));
    flush();
    expect(json(store)).toEqual({ a: { n: 2 }, list: [{ id: 1, t: "b" }] });
    setStore(() => raw);
    flush();
    expect(json(store)).toEqual(make());
  });

  it("does not merge a row's own object into the one another row lent it", () => {
    const rows = [{ t: { x: 1 } }, { t: { x: 2 } }];
    const [store, setStore] = createStore<any>({ list: [...rows], c: null });
    createRoot(() => {
      createRenderEffect(
        () => store.list[0]?.t.x,
        () => {}
      );
    });
    flush();
    setStore((d: any) => void (d.list[1].t = rows[0].t));
    flush();
    expect(json(store.list)).toEqual([{ t: { x: 1 } }, { t: { x: 1 } }]);
    setStore(() => ({ list: [rows[0]], c: rows[1] }));
    flush();
    expect(json(store)).toEqual({ list: [{ t: { x: 1 } }], c: { t: { x: 2 } } });
    expect(json(snapshot(store))).toEqual(json(store));
  });

  it("returns a written tree whose rows point back at their root", () => {
    const root: any = { n: 0, rows: [] };
    for (let i = 0; i < 3; i++) root.rows.push({ id: i, n: 0, up: root });
    const [store, setStore] = createStore<any>({ root });
    for (const r of store.root.rows) r.up.n;
    setStore((d: any) => {
      d.root.n = 1;
      for (const r of d.root.rows) r.n = 1;
    });
    flush();
    setStore(() => ({ root }));
    flush();
    expect(store.root.n).toBe(0);
    expect(store.root.rows.map((r: any) => [r.n, r.up.n])).toEqual([
      [0, 0],
      [0, 0],
      [0, 0]
    ]);
    expect(store.root.rows[2].up).toBe(store.root);
  });

  it("finishes a returned value whose getter threw, when it is sent again", () => {
    const raw = { a: { n: 1, m: 1 }, b: { n: 1 } };
    const [store, setStore] = createStore<any>(raw);
    const seen: string[] = [];
    createRoot(() => {
      createEffect(
        () => JSON.stringify(store),
        v => void seen.push(v)
      );
    });
    flush();
    setStore((d: any) => void ((d.a.n = 2), (d.a.m = 2), (d.b.n = 2)));
    flush();
    let fail = true;
    const next = {
      a: raw.a,
      get b() {
        if (fail) throw new Error("not yet");
        return raw.b;
      }
    };
    expect(() => setStore(() => next)).toThrow("not yet");
    fail = false;
    setStore(() => next);
    flush();
    expect(json(store)).toEqual({ a: { n: 1, m: 1 }, b: { n: 1 } });
    expect(seen.at(-1)).toBe(JSON.stringify({ a: { n: 1, m: 1 }, b: { n: 1 } }));
  });

  it("restores a re-sent row's prototype and hidden keys", () => {
    class Row {
      id = 1;
      constructor(public n: number) {}
      get double() {
        return this.n * 2;
      }
    }
    class Other extends Row {
      get double() {
        return -1;
      }
    }
    const hide = (row: Row, hidden: number) =>
      Object.defineProperty(row, "hidden", {
        value: hidden,
        enumerable: false,
        writable: true,
        configurable: true
      });
    const row = hide(new Row(1), 1);
    const [store, setStore] = createStore<any>({ row, other: 0 });
    createRoot(() => {
      createRenderEffect(
        () => [store.row.double, store.row.hidden, Object.keys(store.row).length],
        () => {}
      );
    });
    flush();
    const shown = () => [store.row.double, store.row.hidden, store.row.n];
    setStore(reconcile({ row: hide(new Other(5), 5), other: 0 }, "id"));
    flush();
    expect(shown()).toEqual([-1, 5, 5]);
    setStore((d: any) => void (d.row.hidden = 6));
    flush();
    setStore(() => ({ row, other: 1 }));
    flush();
    expect(shown()).toEqual([2, 1, 1]);
    expect(Object.keys(store.row)).toEqual(Object.keys(row));
    expect(Object.getPrototypeOf(store.row)).toBe(Row.prototype);
    const copy = snapshot(store).row;
    expect(Object.getOwnPropertyDescriptor(copy, "hidden")).toMatchObject({
      value: 1,
      enumerable: false
    });
  });

  it("agrees with reconcile on the same value", () => {
    const make = () => ({
      rows: [
        { id: 1, t: { x: 1 } },
        { id: 2, t: { x: 2 } }
      ],
      n: 0
    });
    const results = [false, true].map(keyed => {
      const raw = make();
      const [store, setStore] = createStore<any>(raw);
      createRoot(() => {
        createRenderEffect(
          () => JSON.stringify(store),
          () => {}
        );
      });
      flush();
      setStore((d: any) => void ((d.rows[0].t.x = 9), d.rows.reverse(), (d.n = 3)));
      flush();
      setStore(keyed ? reconcile(raw, "id") : () => raw);
      flush();
      return json(store);
    });
    expect(results).toEqual([make(), make()]);
  });
});
