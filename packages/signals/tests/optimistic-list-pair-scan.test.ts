import { describe, expect, it } from "vitest";
import {
  action,
  createOptimisticStore,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  mapArray,
  untrack
} from "../src/index.js";

/** Reads of the rows' keys while the guess of one prepended row reverts. */
async function keyReadsOfRevert(n: number) {
  let reads = 0;
  const rows = Array.from({ length: n }, (_, i) => ({
    get id() {
      reads++;
      return i;
    }
  }));
  const [store, setStore] = createOptimisticStore<{ rows: { id: number }[] }>({ rows });
  let shown = 0;
  const dispose = createRoot(d => {
    createRenderEffect(
      mapArray(
        () => store.rows,
        row => row
      ),
      list => void (shown = list.length)
    );
    return d;
  });
  flush();
  const save = action(function* () {
    setStore(s => void s.rows.unshift({ id: -1 }));
    yield Promise.resolve();
  });
  const saved = save();
  flush();
  expect(shown).toBe(n + 1);
  reads = 0;
  await saved;
  flush();
  expect(shown).toBe(n);
  dispose();
  return reads;
}

describe("a list guess that reverts", () => {
  it("pairs the rows once, not at every row read", async () => {
    const small = await keyReadsOfRevert(20);
    const large = await keyReadsOfRevert(80);
    expect(small).toBeGreaterThan(0);
    expect(large / small).toBeLessThan(6);
  });

  it("reads a record whose held truth is a list", async () => {
    const [source, setSource] = createSignal<any>({ x: 1 });
    let store!: any;
    const dispose = createRoot(d => {
      [store] = createOptimisticStore<any>(() => source(), {});
      createRenderEffect(
        () => Object.keys(store).join(),
        () => {}
      );
      return d;
    });
    flush();
    let land!: () => void;
    const gate = new Promise<void>(r => (land = r));
    const saved = action(function* () {
      setSource([{ id: 1 }]);
      yield gate;
    })();
    flush();
    expect(() => untrack(() => store[0])).not.toThrow();
    land();
    await saved;
    flush();
    expect(untrack(() => store[0].id)).toBe(1);
    dispose();
  });
});
