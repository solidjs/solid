import { afterEach, expect, it } from "vitest";
import {
  action,
  createMemo,
  createOptimistic,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  resetErrorHalt
} from "../src/index.js";
const gates: Array<() => void> = [];
afterEach(async () => {
  for (let g; (g = gates.pop()); ) g();
  await tick();
  resetErrorHalt();
  flush();
});
const tick = async () => {
  for (let i = 0; i < 4; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};
const defer = <T = void>() => {
  let res!: (v: T) => void;
  let rej!: (e: unknown) => void;
  const p = new Promise<T>((a, b) => {
    res = a;
    rej = b;
  });
  gates.push(() => res(undefined as T));
  return { p, res, rej };
};
// #5505 review: an error that answers a NEW question the hold asked stays with
// that hold (D-33); only a re-ask's error follows a later guess.
it("a new question's held error stays with its hold under a later guess (#5505)", async () => {
  const calls: string[] = [];
  const asks: any[] = [];
  const frames: string[] = [];
  let setSel!: (v: number) => void;
  let setOpt!: (v: number) => void;
  createRoot(() => {
    const [sel, ss] = createSignal(1);
    setSel = ss;
    const [opt, so] = createOptimistic(0);
    setOpt = so as any;
    const data = createMemo(async () => {
      const s = sel();
      const o = opt();
      calls.push(`${s}:${o}`);
      const d = defer<string>();
      asks.push(d);
      return d.p;
    });
    createRenderEffect(
      () => `${opt()} ${data()}`,
      v => void frames.push(v),
      { error: (e: any) => void frames.push("ERR " + e?.message) } as any
    );
  });
  await tick();
  asks[0].res("v1");
  await tick();
  const gA = defer();
  const gB = defer();
  const a = action(function* () {
    setSel(2);
    yield gA.p;
  });
  a();
  await tick();
  asks.at(-1).rej(new Error("boom"));
  await tick();
  const before = calls.length;
  const b = action(function* () {
    setOpt(1);
    yield gB.p;
  });
  b();
  await tick();
  expect(calls.slice(before)).toEqual(["2:1"]);
});
