/**
 * #5374, beside `reconcile-nested-resend-5374.test.ts`: the other ways a value
 * shown before comes back to its slot (F-1: the store says what its derive
 * last answered).
 */
import { describe, expect, it } from "vitest";
import {
  createEffect,
  createMemo,
  createProjection,
  createRoot,
  createSignal,
  createStore,
  flush,
  isPending,
  markRaw,
  reconcile
} from "../../src/index.js";

const tick = () => new Promise(r => setTimeout(r, 0));

describe("a value shown before is sent again (#5374)", () => {
  it("under a root that became another entity in between", () => {
    const A = { id: 1, a: { id: 1, n: 1 } };
    const B = { id: 1, a: { id: 1, n: 2 } };
    const C = { id: 2, a: { id: 1, n: 3 } };
    createRoot(dispose => {
      const [source, setSource] = createSignal<typeof A>(A, { ownedWrite: true });
      const store = createProjection(() => source(), {} as typeof A);
      const seen: number[] = [];
      createEffect(
        () => store.a.n,
        n => void seen.push(n)
      );
      flush();
      for (const v of [B, C, A, C, B, A]) {
        setSource(v);
        flush();
        expect(JSON.parse(JSON.stringify(store))).toEqual(v);
      }
      expect(seen).toEqual([1, 2, 3, 1, 3, 2, 1]);
      dispose();
    });
  });

  it("over a tree of parent links whose every row was written", () => {
    const root: any = { id: 0, rows: [] };
    for (let i = 0; i < 5000; i++) root.rows.push({ id: i, n: 0, parent: root });
    const [store, setStore] = createStore<any>({ root });
    for (const r of store.root.rows) r.parent;
    setStore(d => {
      for (const r of d.root.rows) r.n = 1;
    });
    flush();
    setStore(reconcile({ root }));
    flush();
    expect(store.root.rows.every((r: any) => r.n === 0)).toBe(true);
    expect(store.root.rows[4999].parent).toBe(store.root);
  });

  it("in a projection whose rows point back at their root", () => {
    const make = (n: number) => {
      const root: any = { id: 1, n, rows: [] };
      for (let i = 0; i < 3; i++) root.rows.push({ id: i, n, up: root });
      return root;
    };
    const A = make(1);
    const B = make(2);
    createRoot(dispose => {
      const [source, setSource] = createSignal(A, { ownedWrite: true });
      const store = createProjection<any>(() => ({ root: source() }), {});
      flush();
      for (const [v, n] of [
        [B, 2],
        [A, 1]
      ] as const) {
        for (const r of store.root.rows) r.up.n;
        setSource(v);
        flush();
        expect(store.root.rows.map((r: any) => [r.n, r.up.n])).toEqual([1, 1, 1].map(() => [n, n]));
        expect(store.root.rows[2].up).toBe(store.root);
      }
      dispose();
    });
  });

  for (const list of [false, true])
    it(`a held answer replaces a markRaw value (${list ? "row" : "field"})`, async () => {
      const first = markRaw({ id: 1, pages: [1] });
      const next = markRaw({ id: 1, pages: [1, 2] });
      const wrap = (v: any): any => (list ? { value: [v] } : { value: v });
      const { setPage, value, count, dispose } = createRoot(dispose => {
        const [page, setPage] = createSignal(first);
        const store = createProjection<any>(() => {
          const v = page();
          return v === first ? wrap(v) : Promise.resolve(wrap(v));
        }, {});
        const value = () => (list ? store.value[0] : store.value);
        const count = createMemo(() => Promise.resolve(value().pages.length));
        createEffect(
          () => [count(), isPending(value)],
          () => {}
        );
        return { setPage, value, count, dispose };
      });
      flush();
      await tick();
      setPage(next);
      flush();
      await tick();
      flush();
      expect(value()).toBe(next);
      expect(count()).toBe(2);
      dispose();
    });
});
