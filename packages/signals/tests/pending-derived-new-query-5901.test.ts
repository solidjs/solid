import {
  createMemo,
  createProjection,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  isPending,
  refresh
} from "../src/index.js";
import { expect, it } from "vitest";

const settle = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
  flush();
};

for (const refreshed of [false, true])
  it(`a new query is pending for what derives from the answer${refreshed ? ", also while the old one is refetched" : ""}`, async () => {
    const asks: ((v: string[]) => void)[] = [];
    let searching = false,
      answer!: () => string[],
      setQuery!: (q: string) => void;
    createRoot(() => {
      const [query, set] = createSignal("a");
      setQuery = set;
      answer = createMemo(() => {
        query();
        return new Promise<string[]>(ok => asks.push(ok));
      });
      const rows = createMemo(() => answer());
      createRenderEffect(
        () => isPending(rows),
        v => {
          searching = v;
        }
      );
      createRenderEffect(rows, () => {});
    });
    flush();
    asks[0](["ann"]);
    await settle();
    if (refreshed) {
      refresh(answer);
      await settle();
    }

    setQuery("budget");
    await settle();
    expect(asks.length).toBe(refreshed ? 3 : 2);
    expect(searching).toBe(true);
  });

const shapes: Record<string, (answer: () => string[]) => () => unknown> = {
  "a chain of memos": answer => {
    const rows = createMemo(() => answer());
    const count = createMemo(() => rows().length);
    return createMemo(() => count() + 1);
  },
  "an async memo": answer =>
    createMemo(() => {
      const rows = answer();
      return Promise.resolve(rows.length);
    }),
  "a projection": answer => {
    const s = createProjection<{ x: string }>(
      d => {
        d.x = answer().join();
      },
      { x: "" }
    );
    return () => s.x;
  },
  "a memo over a projection": answer => {
    const s = createProjection<{ x: string }>(
      d => {
        d.x = answer().join();
      },
      { x: "" }
    );
    return createMemo(() => s.x);
  }
};
for (const shape in shapes)
  it(`a refetch is quiet, then a new query is pending, through ${shape}`, async () => {
    const asks: ((v: string[]) => void)[] = [],
      log: boolean[] = [];
    let answer!: () => string[], setQuery!: (q: string) => void;
    createRoot(() => {
      const [query, set] = createSignal("a");
      setQuery = set;
      answer = createMemo(() => {
        query();
        return new Promise<string[]>(ok => asks.push(ok));
      });
      const rows = shapes[shape](answer);
      const pending = createMemo(() => isPending(rows));
      createRenderEffect(pending, v => {
        log.push(v);
      });
      createRenderEffect(rows, () => {});
    });
    flush();
    asks[0](["ann"]);
    await settle();
    await settle();
    refresh(answer);
    await settle();
    expect(log).toEqual([false]);
    setQuery("budget");
    await settle();
    expect(log).toEqual([false, true]);
    asks[2](["bob", "bea"]);
    await settle();
    await settle();
    expect(log).toEqual([false, true, false]);
  });
