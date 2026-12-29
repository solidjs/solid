import { afterAll, bench, describe } from "vitest";
import { createMemo, createRenderEffect, createRoot, createSignal, flush } from "../src/index.js";

// Fixed seed: every run finishes the rows in the same order.
function shuffled(order: number[]) {
  const result = order.slice();
  let seed = 42;
  for (let i = result.length - 1; i > 0; i--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const j = Math.floor((seed / 2 ** 32) * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

const count = 1000;
const ordered = Array.from({ length: count }, (_, i) => i);
const mixed = shuffled(ordered);

describe(`async hold (${count} rows)`, () => {
  const [request, setRequest] = createSignal(0);
  const finish: ((value: number) => void)[] = [];
  let tick = 0;
  let published = 0;
  const dispose = createRoot(dispose => {
    for (let i = 0; i < count; i++) {
      const row = createMemo(() =>
        request() ? new Promise<number>(resolve => finish.push(resolve)) : 0
      );
      createRenderEffect(row, () => {
        published++;
      });
    }
    return dispose;
  });
  flush();
  afterAll(dispose);

  async function update(order: number[]) {
    finish.length = published = 0;
    setRequest(++tick);
    flush();
    for (const i of order) finish[i](tick);
    await Promise.resolve();
    if (published !== count) throw new Error("Incomplete hold");
  }

  bench("in order", () => update(ordered));
  bench("shuffled", () => update(mixed));
});
