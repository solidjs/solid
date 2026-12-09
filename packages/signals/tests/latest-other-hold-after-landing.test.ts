import { expect, it } from "vitest";
import {
  action,
  createMemo,
  createOptimistic,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  latest
} from "../src/index.js";

const settle = async () => {
  for (let i = 0; i < 6; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

// A binding reads a guess (action X) and another action's flight (Y) only
// through `latest`. X lands first: its landing re-runs the binding outside
// Y, so the binding reads Y's node as another hold's. That read is ahead,
// so it never holds Y (F-6): Y's write shows when Y ends, its flight still
// out, as it does when Y ends before X lands (#5234's unrelated action).
// The landing's pass of the binding ran over the screen: no lane pass
// follows it (F-9).
it("a latest() reader re-run by one hold's landing does not hold another hold's flight (F-6)", async () => {
  const fetchY = Promise.withResolvers<string>();
  const endX = Promise.withResolvers<void>(),
    endY = Promise.withResolvers<void>();
  const shown: boolean[] = [];
  const bound: string[] = [];
  let runs = 0;
  let setQuery!: (v: boolean) => void;
  let guess!: () => void;
  const dispose = createRoot(d => {
    const [query, set] = createSignal(false);
    setQuery = set;
    const y = createMemo(() => (query() ? fetchY.promise : "y0"));
    const [o, setO] = createOptimistic("a");
    guess = () => setO("g");
    createRenderEffect(query, v => void shown.push(v));
    createRenderEffect(
      () => (runs++, latest(o) + "/" + latest(y)),
      v => void bound.push(v)
    );
    return d;
  });
  await settle();
  const x = action(function* () {
    guess();
    yield endX.promise;
  })();
  await settle();
  const yA = action(function* () {
    setQuery(true);
    yield endY.promise;
  })();
  await settle();
  const before = runs;
  endX.resolve();
  await x;
  await settle();
  // The landing re-runs the binding once: that pass, outside any hold, is the screen's.
  expect(runs - before).toBe(1);
  expect(bound.at(-1)).toBe("a/y0");
  endY.resolve();
  await yA;
  await settle();
  expect(shown).toEqual([false, true]);
  fetchY.resolve("y1");
  await settle();
  expect(bound.at(-1)).toBe("a/y1");
  dispose();
});
