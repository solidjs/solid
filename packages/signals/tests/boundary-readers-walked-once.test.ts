import { onTestFinished } from "vitest";
import {
  createLoadingBoundary,
  createMemo,
  createRenderEffect,
  createRoot,
  createSignal,
  flush
} from "../src/index.js";

/** The steps of every Map iteration until what `settle` settled has landed. */
async function mapSteps(settle: () => void): Promise<number> {
  const proto = Map.prototype as any;
  const iterate = proto[Symbol.iterator];
  let steps = 0;
  proto[Symbol.iterator] = function* (this: Map<unknown, unknown>) {
    for (const entry of { [Symbol.iterator]: () => iterate.call(this) }) yield (steps++, entry);
  };
  settle();
  for (let i = 0; i < 8; i++) await Promise.resolve();
  proto[Symbol.iterator] = iterate;
  return steps;
}

it("a new answer does not walk a Loading that shows content once per reader", async () => {
  const N = 1000;
  const [id, setId] = createSignal(0);
  const texts: number[] = [];
  let answer!: PromiseWithResolvers<number>;
  let shown = "";
  createRoot(dispose => {
    onTestFinished(dispose);
    const value = createMemo(() => (id(), (answer = Promise.withResolvers()).promise));
    const content = () => {
      for (let i = 0; i < N; i++) createRenderEffect(value, v => void (texts[i] = v));
      return "content";
    };
    createRenderEffect(
      createLoadingBoundary(content, () => "loading"),
      v => void (shown = v)
    );
  });
  flush();
  await mapSteps(() => answer.resolve(0));
  setId(1);
  flush();
  expect(shown + texts[N - 1]).toBe("content0");
  expect(await mapSteps(() => answer.resolve(1))).toBeLessThan(4 * N);
  expect(shown + texts[N - 1]).toBe("content1");
});
