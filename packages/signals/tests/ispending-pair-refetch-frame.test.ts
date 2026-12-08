/**
 * A render effect reading an async memo plainly and through isPending shows
 * the committed value beside `true` while a new question is out, in either
 * order of the two reads (A10, S-27). The pass over the screen at the first
 * answer's landing reads nothing (the screen has no value yet); it keeps what
 * the effect's shown pass read ahead.
 */
import { expect, it } from "vitest";
import { createMemo, createRenderEffect, createRoot, createSignal, flush, isPending } from "../src/index.js";

const tick = () => new Promise(r => setTimeout(r, 0));

for (const order of ["plain first", "probe first"] as const)
  it(`[m(), isPending(m)] in a render effect shows [committed, true] during a refetch (${order})`, async () => {
    const asks: (() => void)[] = [];
    const seen: string[] = [];
    let setF!: (v: number) => void;
    createRoot(() => {
      const [f, s] = createSignal(0);
      setF = s;
      const m = createMemo(() => {
        const n = f();
        return new Promise<number>(r => asks.push(() => r(n)));
      });
      createRenderEffect(
        () => {
          if (order === "plain first") return `${m()} ${isPending(m)}`;
          const p = isPending(m);
          return `${m()} ${p}`;
        },
        v => void seen.push(v)
      );
    });
    flush();
    await tick();
    asks.shift()!();
    await tick();
    flush();
    expect(seen).toEqual(["0 false"]);
    setF(1);
    flush();
    await tick();
    flush();
    expect(seen).toEqual(["0 false", "0 true"]);
    asks.shift()!();
    await tick();
    flush();
    expect(seen).toEqual(["0 false", "0 true", "1 false"]);
  });
