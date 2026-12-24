// A write made through the setter of a store that holds an optimistic store is
// the optimistic store's guess, as through its own setter (#5601, D-33).
import { afterEach, describe, expect, test, vi } from "vitest";
import {
  action,
  createOptimisticStore,
  createProjection,
  createRenderEffect,
  createRoot,
  createStore,
  flush
} from "../../src/index.js";

const settle = async () => {
  for (let i = 0; i < 3; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

/** Runs `write` in an action and reads the store while it is open and after
 * it failed. */
async function guess<T>(write: () => void, read: () => T): Promise<[during: T, after: T]> {
  let fail!: (e: Error) => void;
  const server = new Promise<void>((_, reject) => (fail = reject));
  const done = action(function* () {
    write();
    yield server;
  })().catch(() => {});
  await settle();
  const during = read();
  fail(new Error("server"));
  await done;
  await settle();
  return [during, read()];
}

describe("an optimistic store written through its holder's setter (#5601)", () => {
  afterEach(() => void vi.restoreAllMocks());

  test("the write shows during the action and reverts when it fails", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const seen: number[] = [];
    const [o, setHolder] = createRoot(() => {
      const [o] = createOptimisticStore({ n: 1 });
      const [, setHolder] = createStore({ o });
      createRenderEffect(
        () => o.n,
        v => void seen.push(v)
      );
      return [o, setHolder] as const;
    });
    flush();
    const result = await guess(
      () => setHolder(d => void (d.o.n = 9)),
      () => o.n
    );
    expect(result).toEqual([9, 1]);
    expect(seen).toEqual([1, 9, 1]);
    expect(warn).not.toHaveBeenCalled();
  });

  test("nested rows, pushes and deletes are guesses too", async () => {
    const [o, setHolder] = createRoot(() => {
      const [o] = createOptimisticStore<{ rows: { id: number; x?: number }[] }>({
        rows: [{ id: 1, x: 1 }]
      });
      const [, setHolder] = createStore({ o });
      return [o, setHolder] as const;
    });
    const result = await guess(
      () =>
        setHolder(d => {
          delete d.o.rows[0].x;
          d.o.rows.push({ id: 2 });
        }),
      () => JSON.stringify(o.rows)
    );
    expect(result).toEqual(['[{"id":1},{"id":2}]', '[{"id":1,"x":1}]']);
  });

  test("a derived optimistic store takes the write", async () => {
    const [o, setHolder] = createRoot(() => {
      const [o] = createOptimisticStore(() => ({ n: 1 }), { n: 0 });
      const [, setHolder] = createStore({ o });
      return [o, setHolder] as const;
    });
    flush();
    const result = await guess(
      () => setHolder(d => void (d.o.n = 9)),
      () => o.n
    );
    expect(result).toEqual([9, 1]);
  });

  test("a projection in the holder stays read-only", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const [p, setHolder] = createRoot(() => {
      const p = createProjection(() => ({ n: 1 }), { n: 0 });
      const [, setHolder] = createStore({ p });
      return [p, setHolder] as const;
    });
    flush();
    setHolder(d => void ((d.p as { n: number }).n = 9));
    flush();
    expect(p.n).toBe(1);
  });
});
