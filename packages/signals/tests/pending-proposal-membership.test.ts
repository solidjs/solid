// A render effect's pending proposal keeps its dependencies while its display
// updates (D-3, D-10, F-1). One hold: x=1 makes m ask; the effect's proposal
// reads m and has no value yet. Unrelated label writes update the display
// only; the proposal still reads m, so the answer lands the hold.
//   const m = createMemo(() => x() ? pending : "a0");
//   <b>{x()}</b> <i>{x() ? m() : label()}</i>
// Split (two effects) and grouped (one effect) must agree.

import { describe, expect, it } from "vitest";
import { createMemo, createRenderEffect, createRoot, createSignal, flush } from "../src/index.js";

const tick = () => new Promise(r => setTimeout(r, 0));
const settle = async () => {
  flush();
  for (let i = 0; i < 3; i++) await tick(), flush();
};

async function run(layout: "split" | "grouped", same: boolean) {
  const [x, setX] = createSignal(0);
  const [label, setLabel] = createSignal("L");
  let resolve!: (v: string) => void;
  let asks = 0;
  const m = createMemo(() =>
    x() ? (asks++, new Promise<string>(r => (resolve = r))) : "a0"
  );
  const disp = () => (same ? label().slice(0, 1) : label());
  let b: unknown, i: unknown;
  createRoot(() => {
    if (layout === "split") {
      createRenderEffect(() => x(), v => void (b = v));
      createRenderEffect(() => (x() ? m() : disp()), v => void (i = v));
    } else
      createRenderEffect(
        () => [x(), x() ? m() : disp()] as const,
        v => void ([b, i] = v),
        { equals: (p, q) => p[0] === q[0] && p[1] === q[1] }
      );
  });
  await settle();
  const out = [`${b}|${i}`];
  setX(1);
  await settle();
  out.push(`${b}|${i}`);
  setLabel("L2");
  await settle();
  out.push(`${b}|${i}`);
  setLabel("L3");
  await settle();
  out.push(`${b}|${i}`);
  resolve("a1");
  await settle();
  out.push(`${b}|${i}`);
  return { out, asks };
}

describe("pending proposal keeps its dependency membership", () => {
  for (const layout of ["split", "grouped"] as const) {
    it(`${layout}: display updates, then the answer lands`, async () => {
      const { out, asks } = await run(layout, false);
      expect(out).toEqual(["0|L", "0|L", "0|L2", "0|L3", "1|a1"]);
      expect(asks).toBe(1);
    });
    it(`${layout}: unchanged display passes, then the answer lands`, async () => {
      const { out, asks } = await run(layout, true);
      expect(out).toEqual(["0|L", "0|L", "0|L", "0|L", "1|a1"]);
      expect(asks).toBe(1);
    });
  }
});

// Readers with no proposal that start reading a held signal mid-hold are
// served the screen and re-run when the hold publishes (D-3, F-1): found at
// the landing through their link to what it publishes.
describe("a screen reader re-runs when the hold publishes", () => {
  for (const mode of ["mount", "switch"] as const) {
    it(mode, async () => {
      const [x, setX] = createSignal(0);
      const [show, setShow] = createSignal(false);
      let resolve!: (v: string) => void;
      const m = createMemo(() => (x() ? new Promise<string>(r => (resolve = r)) : "a0"));
      let held = "",
        seen: unknown = "-";
      createRoot(() => {
        createRenderEffect(() => [x(), m()], v => void (held = v.join("/")));
        if (mode === "switch")
          createRenderEffect(() => (show() ? x() : "hidden"), v => void (seen = v));
      });
      await settle();
      setX(1);
      await settle();
      if (mode === "mount") createRoot(() => createRenderEffect(() => x(), v => void (seen = v)));
      else setShow(true);
      await settle();
      expect([held, seen]).toEqual(["0/a0", 0]);
      resolve("a1");
      await settle();
      expect([held, seen]).toEqual(["1/a1", 1]);
    });
  }
});
