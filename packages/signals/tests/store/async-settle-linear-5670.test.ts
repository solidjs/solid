import { describe, expect, it } from "vitest";
import type { Computed } from "../../src/core/types.js";
import {
  createEffect,
  createMemo,
  createProjection,
  createRenderEffect,
  createRoot,
  createSignal,
  createStore,
  flush,
  getOwner,
  isPending,
  latest,
  refresh
} from "../../src/index.js";

type Row = { id: number; n: number };
const N = 128;
const rows = (n: number) => Array.from({ length: N }, (_, i) => ({ id: n * N + i, n }));
const tick = async () => {
  await new Promise(resolve => setTimeout(resolve, 0));
  flush();
};

function countReads(reader: Computed<unknown>) {
  let reads = 0;
  for (let link = reader._deps; link; link = link._nextDep) {
    const dep = link._dep;
    Object.defineProperty(link, "_dep", {
      get() {
        reads++;
        return dep;
      }
    });
  }
  return () => reads;
}

describe("async store settlement (#5670)", () => {
  for (const shape of ["direct", "diamond", "verdict", "nested", "stream"]) {
    it(`visits linearly many dependencies on refresh (${shape})`, async ({ onTestFinished }) => {
      const next = Promise.withResolvers<void>();
      let version = 0;
      async function* stream() {
        yield rows(++version);
        if (version === 2) {
          await next.promise;
          yield rows(3);
        }
      }
      let reader!: Computed<unknown>;
      let shown = 0;
      const { store, dispose } = createRoot(dispose => {
        const [store] = createStore<Row[]>(
          shape === "stream" ? stream : async () => rows(++version),
          []
        );
        const data =
          shape === "nested"
            ? createProjection<Row[]>(() => store.map(r => ({ id: r.id, n: r.n })), [])
            : store;
        const last = shape === "diamond" ? createMemo(() => data[N - 1].n) : () => 0;
        const sum = () => {
          let total = 0;
          for (const row of data) total += row.n;
          return total + last();
        };
        createEffect(
          () => {
            reader = getOwner() as Computed<unknown>;
            return shape === "verdict" ? (isPending(sum) ? -1 : latest(sum)) : sum();
          },
          value => {
            shown = value;
          }
        );
        return { store, dispose };
      });
      onTestFinished(dispose);
      flush();
      await tick();
      const initial = shape === "diamond" ? N + 1 : N;
      expect(shown).toBe(initial);
      const reads = countReads(reader);
      refresh(store);
      flush();
      expect(shown).toBe(initial);
      const wake = reads();
      await tick();
      expect(shown).toBe(2 * initial);
      expect(reader._x?._pendingSources).toBeUndefined();
      if (shape === "stream") {
        next.resolve();
        await tick();
        expect(shown).toBe(3 * initial);
      }
      expect(wake).toBeLessThan(64 * N);
      expect(reads() - wake).toBeLessThan(64 * N);
    });
  }

  it.for([
    [1, 1],
    [2, 1],
    [2, 2]
  ])(
    "a memo with %i readers scans the inputs of %i nested projections once",
    async ([readers, projections], { onTestFinished }) => {
      let derive!: Computed<unknown>;
      let shown = 0;
      let version = 0;
      const { store, dispose } = createRoot(dispose => {
        const [store] = createStore<Row[]>(async () => {
          const n = ++version;
          return Array.from({ length: N }, (_, id) => ({ id, n }));
        }, []);
        const data = Array.from({ length: projections }, () =>
          createProjection<Row[]>(() => {
            derive = getOwner() as Computed<unknown>;
            return store.map(r => ({ id: r.id, n: r.n }));
          }, [])
        );
        // Row by row across the projections, so their reads alternate.
        const total = createMemo(() =>
          data[0].reduce((sum, _, i) => sum + data.reduce((n, d) => n + d[i].n, 0), 0)
        );
        for (let i = 0; i < readers; i++)
          createEffect(total, value => {
            shown = value;
          });
        return { store, dispose };
      });
      onTestFinished(dispose);
      flush();
      await tick();
      expect(shown).toBe(projections * N);
      const reads = countReads(derive);
      refresh(store);
      flush();
      await tick();
      expect(shown).toBe(2 * projections * N);
      expect(reads()).toBeLessThan(64 * N);
    }
  );

  it("settles a synchronous replacement in linear work", ({ onTestFinished }) => {
    const [version, setVersion] = createSignal(1);
    let reader!: Computed<unknown>;
    let shown = 0;
    const dispose = createRoot(dispose => {
      const [store] = createStore<Row[]>(
        () => (version() === 2 ? new Promise<Row[]>(() => {}) : rows(version())),
        []
      );
      createEffect(
        () => {
          reader = getOwner() as Computed<unknown>;
          return store.reduce((sum, row) => sum + row.n, 0);
        },
        value => {
          shown = value;
        }
      );
      return dispose;
    });
    onTestFinished(dispose);
    flush();
    setVersion(2);
    flush();
    expect(shown).toBe(N);
    const reads = countReads(reader);
    setVersion(3);
    flush();
    expect(shown).toBe(3 * N);
    expect(reads()).toBeLessThan(64 * N);
  });

  it("retries a reader blocked on the derive even when its leaf is unchanged", ({
    onTestFinished
  }) => {
    const [waiting, setWaiting] = createSignal(false);
    const [offset, setOffset] = createSignal(0);
    const seen: number[] = [];
    const dispose = createRoot(dispose => {
      const [store] = createStore(
        () => (waiting() ? new Promise<{ n: number }>(() => {}) : { n: 1 }),
        { n: 0 }
      );
      createEffect(
        () => offset() + store.n,
        value => void seen.push(value)
      );
      return dispose;
    });
    onTestFinished(dispose);
    flush();
    setWaiting(true);
    flush();
    setOffset(1);
    flush();
    expect(seen).toEqual([1]);
    setWaiting(false);
    flush();
    expect(seen).toEqual([1, 2]);
  });

  it("keeps a second source pending until its own landing", async ({ onTestFinished }) => {
    const data = Promise.withResolvers<Row[]>();
    const extra = Promise.withResolvers<number>();
    const [start, setStart] = createSignal(false);
    const seen: number[] = [];
    let reader!: Computed<unknown>;
    const dispose = createRoot(dispose => {
      const [store] = createStore<Row[]>(() => (start() ? data.promise : rows(1)), []);
      const other = createMemo(() => (start() ? extra.promise : 0));
      createRenderEffect(
        () => {
          reader = getOwner() as Computed<unknown>;
          return store.reduce((sum, row) => sum + row.n, 0) + other();
        },
        value => void seen.push(value)
      );
      return dispose;
    });
    onTestFinished(dispose);
    flush();
    setStart(true);
    flush();
    expect(reader._x?._pendingSources?.size).toBe(2);
    const reads = countReads(reader);
    data.resolve(rows(2));
    await tick();
    expect(reader._x?._pendingSources?.size).toBe(1);
    expect(seen).toEqual([N]);
    extra.resolve(1);
    await tick();
    expect(reader._x?._pendingSources).toBeUndefined();
    expect(seen).toEqual([N, 2 * N + 1]);
    expect(reads()).toBeLessThan(64 * N);
  });

  it("keeps a live path through a leaf when a memo drops the store", async ({ onTestFinished }) => {
    const data = Promise.withResolvers<Row[]>();
    const [start, setStart] = createSignal(false);
    const [skip, setSkip] = createSignal(false);
    const seen: number[] = [];
    const { pending, dispose } = createRoot(dispose => {
      const [store] = createStore<Row[]>(() => (start() ? data.promise : rows(1)), []);
      const conditional = createMemo(() => (skip() ? 1 : store[0].n));
      const total = createMemo(() => conditional() + store[1].n);
      const pending = createMemo(() => isPending(total));
      createRenderEffect(total, value => void seen.push(value));
      createRenderEffect(pending, () => {});
      return { pending, dispose };
    });
    onTestFinished(dispose);
    flush();
    setStart(true);
    flush();
    expect(pending()).toBe(true);
    setSkip(true);
    flush();
    expect(pending()).toBe(true);
    expect(seen).toEqual([2]);
    data.resolve(rows(2));
    await tick();
    expect(pending()).toBe(false);
    expect(seen).toEqual([2, 3]);
  });
});
