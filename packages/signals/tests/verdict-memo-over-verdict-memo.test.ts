// A plain memo over a memo that asks `isPending` is a verdict reader too
// (D-25, #4050): when a write and a guess open a hold, the verdict memo's
// `true` shows through the memo between, now (F-6, D-23), and ends with the
// answer. Before: the memo between was skipped as its hold's pass, so the
// screen never showed `true`.
import { expect, it } from "vitest";
import {
  createMemo,
  createOptimistic,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  isPending
} from "../src/index.js";

const settle = async () => {
  for (let i = 0; i < 4; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

it("a memo over a verdict memo shows the verdict ahead of the hold", async () => {
  const shown: boolean[] = [];
  const res: (() => void)[] = [];
  let setId!: (v: number) => void, setData!: (v: number) => void;
  createRoot(() => {
    const [id, si] = createSignal(1);
    setId = si;
    const [data, sd] = createOptimistic(() => {
      const v = id() * 10;
      return new Promise<number>(r => res.push(() => r(v)));
    });
    setData = sd;
    const p0 = createMemo(() => isPending(data));
    const p1 = createMemo(() => p0());
    createRenderEffect(p1, v => void shown.push(v));
  });
  flush();
  res.splice(0).forEach(r => r());
  await settle();
  expect(shown).toEqual([false]);
  setId(3);
  setData(30);
  flush();
  expect(shown).toEqual([false, true]);
  res.splice(0).forEach(r => r());
  await settle();
  expect(shown).toEqual([false, true, false]);
});
