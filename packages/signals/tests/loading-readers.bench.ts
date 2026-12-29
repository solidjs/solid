import { bench, describe } from "vitest";
import {
  createLoadingBoundary,
  createMemo,
  createRenderEffect,
  createRoot,
  flush
} from "../src/index.js";

for (const count of [1, 64, 1000, 3000]) {
  describe(`Loading first reveal (${count} row${count === 1 ? "" : "s"})`, () => {
    async function load(order?: number[]) {
      const finish: ((value: number) => void)[] = [];
      const ask = () => new Promise<number>(resolve => finish.push(resolve));
      const shared = order ? undefined : ask();
      let published = 0;
      const frames: string[] = [];
      const dispose = createRoot(dispose => {
        const view = createLoadingBoundary(
          () => {
            for (let i = 0; i < count; i++) {
              const row = createMemo(() => shared ?? ask());
              createRenderEffect(row, () => {
                published++;
              });
            }
            return "ready";
          },
          () => "loading"
        );
        createRenderEffect(view, value => void frames.push(value));
        return dispose;
      });
      flush();
      if (frames[0] !== "loading") throw new Error("Missing fallback");
      if (order) for (const i of order) finish[i](1);
      else finish[0](1);
      await Promise.resolve();
      flush();
      if (published !== count || frames.length !== 2 || frames[1] !== "ready")
        throw new Error("Incomplete reveal");
      dispose();
      flush();
    }

    const ordered = Array.from({ length: count }, (_, i) => i);
    bench("in order", () => load(ordered));
    if (count === 1000) {
      const mixed = ordered.slice();
      let seed = 42;
      for (let i = count - 1; i > 0; i--) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        const j = Math.floor((seed / 2 ** 32) * (i + 1));
        [mixed[i], mixed[j]] = [mixed[j], mixed[i]];
      }
      const reverse = ordered.slice().reverse();
      bench("shuffled", () => load(mixed));
      bench("in reverse", () => load(reverse));
    }
    if (count >= 1000) bench("one shared promise", () => load());
  });
}
