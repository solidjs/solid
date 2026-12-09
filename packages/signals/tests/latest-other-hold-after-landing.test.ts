import { expect, it } from "vitest";
import {
  action,
  createMemo,
  createOptimistic,
  createEffect,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  latest,
  refresh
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

// A memo over `latest()` of a guess that X keeps (an outside refresh landed a
// different truth beneath it) is X's: X's pass read the truth. Y's write
// re-runs it through `latest(y)` alone: that pass publishes like a frame
// and joins nothing, so X and Y stay apart and Y's write shows when Y ends,
// its flight still out (F-6).
it("a memo over latest() of a kept guess does not tie another action to it (F-6)", async () => {
  let server = "B";
  const fetchY = Promise.withResolvers<string>();
  const endX = Promise.withResolvers<void>(),
    endY = Promise.withResolvers<void>();
  const shown: boolean[] = [];
  const seen: string[] = [];
  let setQuery!: (v: boolean) => void;
  let x!: () => string;
  let setX!: (v: string) => void;
  const dispose = createRoot(d => {
    [x, setX] = createOptimistic(async () => server);
    const [query, set] = createSignal(false);
    setQuery = set;
    const y = createMemo(() => (query() ? fetchY.promise : "y0"));
    createRenderEffect(x, () => {});
    createRenderEffect(query, v => void shown.push(v));
    const both = createMemo(() => latest(x) + "/" + latest(y));
    createEffect(both, v => void seen.push(v));
    return d;
  });
  await settle();
  const saveX = action(function* () {
    setX("G");
    yield endX.promise;
  })();
  await settle();
  server = "S";
  refresh(x);
  await settle();
  const saveY = action(function* () {
    setQuery(true);
    yield endY.promise;
  })();
  await settle();
  endX.resolve();
  await saveX;
  await settle();
  endY.resolve();
  await saveY;
  await settle();
  expect(shown).toEqual([false, true]);
  fetchY.resolve("y1");
  await settle();
  expect(seen.at(-1)).toBe("S/y1");
  dispose();
});
