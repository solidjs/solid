// `createOptimisticStore` is not imported here: only its engine empties the set
// of nodes a hold carried.
import { Session } from "node:inspector/promises";
import { expect, test } from "vitest";
import { createLoadingBoundary } from "../../src/boundaries.js";
import { createRoot } from "../../src/core/index.js";
import { flush } from "../../src/core/scheduler.js";
import { mapArray } from "../../src/map.js";
import { createMemo, createRenderEffect, createSignal } from "../../src/signals.js";
import { makeStore } from "../../src/store/store.js";

type Row = { id: number; label: string };

const settle = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
  flush();
};

async function collectGarbage() {
  // WeakRef targets survive the job that created them.
  await new Promise<void>(resolve => setTimeout(resolve, 0));
  const inspector = new Session();
  inspector.connect();
  try {
    await inspector.post("HeapProfiler.collectGarbage");
    await inspector.post("HeapProfiler.collectGarbage");
  } finally {
    inspector.disconnect();
  }
}

/** Renders `content` beside an answer that every `ask` refetches. */
function page(content: () => void) {
  return createRoot(dispose => {
    const [question, ask] = createSignal(0);
    let answer = Promise.withResolvers<void>();
    const loaded = createMemo(() => {
      const q = question();
      answer = Promise.withResolvers<void>();
      return answer.promise.then(() => q);
    });
    createLoadingBoundary(
      () => {
        createRenderEffect(loaded, () => {});
        content();
      },
      () => null
    )();
    return { ask, dispose, land: () => (answer.resolve(), settle()) };
  });
}

test("a removed row whose edit waited on a flight is collected", async () => {
  const [store, setStore] = makeStore<{ list: Row[] }>({ list: [] });
  const { ask, dispose, land } = page(() => {
    const rows = mapArray(
      () => store.list,
      row => {
        createRenderEffect(
          () => row.label,
          () => {}
        );
        return row;
      }
    );
    createRenderEffect(
      () => rows().length,
      () => {}
    );
  });
  flush();
  await land();
  const refs: WeakRef<object>[] = [];
  for (let i = 1; i <= 3; i++) {
    (() => {
      const row = { id: i, label: "new" };
      refs.push(new WeakRef(row));
      setStore((d: any) => void (d.list = [row]));
    })();
    flush();
    setStore((d: any) => void (d.list[0].label = "edited"));
    ask(i);
    flush();
    expect(store.list[0].label).toBe("new");
    await land();
    expect(store.list[0].label).toBe("edited");
    setStore((d: any) => void (d.list = []));
    flush();
  }
  await collectGarbage();
  // The page is still mounted: disposing it only now keeps it alive until here.
  expect(refs.map(ref => ref.deref())).toEqual([undefined, undefined, undefined]);
  dispose();
  expect(store.list).toEqual([]);
});
