import { bench, describe } from "vitest";
import {
  createLoadingBoundary,
  createMemo,
  createRenderEffect,
  createRoot,
  flush
} from "../src/index.js";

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

describe(`Loading first reveal (${count} rows)`, () => {
  async function load(order: number[]) {
    const finish: ((value: number) => void)[] = [];
    let published = 0;
    const frames: string[] = [];
    const dispose = createRoot(dispose => {
      const view = createLoadingBoundary(
        () => {
          for (let i = 0; i < count; i++) {
            const row = createMemo(() => new Promise<number>(resolve => finish.push(resolve)));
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
    for (const i of order) finish[i](1);
    await Promise.resolve();
    flush();
    if (published !== count || frames.length !== 2 || frames[1] !== "ready")
      throw new Error("Incomplete reveal");
    dispose();
    flush();
  }

  bench("in order", () => load(ordered));
  bench("shuffled", () => load(mixed));
});
