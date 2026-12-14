// A memo made inside a pass, asking `isPending`, hands its answer to the pass that made it:
// the user-written form of a verdict derivation made per run. Main and the companion spike
// pass it; this branch does not yet (the memo is born in the pass and never shows `true`).
import { expect, it } from "vitest";
import {
  createMemo,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  isPending
} from "../src/index.js";
for (const form of ["plain", "inner memo per run"]) {
  it.fails("isPending in a memo: " + form, async () => {
    const [$x, setX] = createSignal(1);
    let asyncMemo: () => number;
    let pendingMemo: () => boolean;
    const pendingValues: boolean[] = [];
    createRoot(() => {
      asyncMemo = createMemo(async () => {
        const v = $x();
        await Promise.resolve();
        return v * 10;
      });
      createRenderEffect(asyncMemo, () => {});
    });
    flush();
    await new Promise(r => setTimeout(r, 0));
    createRoot(() => {
      pendingMemo = createMemo(() =>
        form === "plain" ? isPending(asyncMemo) : createMemo(() => isPending(asyncMemo))()
      );
      createRenderEffect(pendingMemo, v => {
        pendingValues.push(v);
      });
    });
    expect(pendingMemo!()).toBe(false);
    setX(2);
    flush();
    expect(pendingMemo!()).toBe(true);
    expect(pendingValues).toContain(true);
    await new Promise(r => setTimeout(r, 0));
    expect(pendingMemo!()).toBe(false);
    expect(asyncMemo!()).toBe(20);
  });
}
