import { afterAll, bench, describe } from "vitest";
import { createMemo, createRenderEffect, createRoot, createSignal, flush } from "../src/index.js";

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

for (const count of [1, 1000, 3000]) {
  describe(`async hold (${count} row${count === 1 ? "" : "s"})`, () => {
    const [request, setRequest] = createSignal(0);
    const finish: ((value: number) => void)[] = [];
    const ask = () => new Promise<number>(resolve => finish.push(resolve));
    let shared: Promise<number> | undefined;
    let tick = 0;
    let published = 0;
    const dispose = createRoot(dispose => {
      for (let i = 0; i < count; i++) {
        const row = createMemo(() => (request() ? (shared ?? ask()) : 0));
        createRenderEffect(row, () => {
          published++;
        });
      }
      return dispose;
    });
    flush();
    afterAll(dispose);

    async function update(order?: number[]) {
      finish.length = published = 0;
      shared = order ? undefined : ask();
      setRequest(++tick);
      flush();
      if (order) for (const i of order) finish[i](tick);
      else finish[0](tick);
      await Promise.resolve();
      if (published !== count) throw new Error("Incomplete hold");
    }

    const ordered = Array.from({ length: count }, (_, i) => i);
    bench("in order", () => update(ordered));
    if (count > 1) {
      const mixed = shuffled(ordered);
      const reverse = ordered.slice().reverse();
      bench("shuffled", () => update(mixed));
      bench("in reverse", () => update(reverse));
      bench("one shared promise", () => update());
    }
  });
}
