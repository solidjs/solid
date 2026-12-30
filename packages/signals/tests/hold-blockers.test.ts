import { createMemo, createRenderEffect, createRoot, createSignal, flush } from "../src/index.js";
import { transactions } from "../src/core/scheduler.js";

it("waits for an earlier request that was asked again while a later one was pending (F-2)", async () => {
  const [a, setA] = createSignal(0);
  const [b, setB] = createSignal(0);
  const finish: (() => void)[] = [];
  const screen: number[] = [];
  const dispose = createRoot(dispose => {
    for (const [i, read] of [a, b].entries()) {
      const row = createMemo(() => {
        const id = read();
        if (!id) return 0;
        return new Promise<number>(resolve => {
          finish[i] = () => resolve(id);
        });
      });
      createRenderEffect(row, value => {
        screen[i] = value;
      });
    }
    return dispose;
  });

  try {
    flush();
    setA(1);
    setB(1);
    flush();
    finish[0]();
    await Promise.resolve();
    expect(screen).toEqual([0, 0]);

    setA(2);
    flush();
    finish[1]();
    await Promise.resolve();
    expect(screen).toEqual([0, 0]);

    finish[0]();
    await Promise.resolve();
    expect(screen).toEqual([2, 1]);
  } finally {
    dispose();
    flush();
  }
});

async function visitsInOrder(count: number): Promise<number> {
  const finish: (() => void)[] = [];
  const [load, setLoad] = createSignal(false);
  let published = 0;
  const dispose = createRoot(dispose => {
    for (let i = 0; i < count; i++) {
      const row = createMemo(() =>
        load() ? new Promise<number>(resolve => finish.push(() => resolve(i + 1))) : 0
      );
      createRenderEffect(row, value => {
        if (value) published++;
      });
    }
    return dispose;
  });

  try {
    flush();
    setLoad(true);
    flush();
    expect(finish).toHaveLength(count);
    expect(transactions).toHaveLength(1);
    const hold = transactions[0];
    let visits = 0;
    hold._nodes = new Proxy(hold._nodes, {
      get(target, key, receiver) {
        if (typeof key === "string" && /^\d+$/.test(key)) visits++;
        return Reflect.get(target, key, receiver);
      }
    });
    for (const resolve of finish) resolve();
    await Promise.resolve();
    flush();
    expect(published).toBe(count);
    return visits;
  } finally {
    dispose();
    flush();
  }
}

it("visits only linearly many held nodes when requests finish in order", async () => {
  // Four times the rows: 4x the visits, not 16x.
  expect(await visitsInOrder(256)).toBeLessThan(6 * (await visitsInOrder(64)));
});
