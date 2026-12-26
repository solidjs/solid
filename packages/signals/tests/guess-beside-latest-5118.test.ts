import { expect, test } from "vitest";
import {
  action,
  createOptimistic,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  isPending,
  latest,
  untrack
} from "../src/index.js";

// #5118: a guess over a value derived through `latest()` lives in the lane its
// hold's other `latest()` readers use. Judging it must leave them alone.

function desk() {
  let open: { key: string; res: (v: string) => void }[] = [];
  const asked: string[] = [];
  const settle = async () => {
    for (let i = 0; i < 4; i++) {
      await new Promise(r => setTimeout(r, 0));
      flush();
    }
  };
  return {
    asked,
    settle,
    ask: (key: string) => {
      asked.push(key);
      return new Promise<string>(res => open.push({ key, res }));
    },
    drain: async () => {
      await settle();
      for (let n = 0; n < 20 && open.length; n++) {
        const now = open;
        open = [];
        for (const a of now) a.res(a.key);
        await settle();
      }
    }
  };
}
const run = (body: () => Generator<any, any, any>) => void action(body)();

test("a render effect waiting on another `latest()` answer runs once the guess is judged", async () => {
  const d = desk();
  const shown: string[] = [];
  const { setA, setB, setO } = createRoot(() => {
    const [a, setA] = createSignal(0);
    const [b, setB] = createSignal(0);
    const [q] = createSignal(() => d.ask("q:" + latest(a)));
    const [, setO] = createOptimistic(() => d.ask("o:" + latest(b)));
    createRenderEffect(q, v => void shown.push(v));
    return { setA, setB, setO };
  });
  await d.settle();
  run(function* () {
    setB(1);
    setO("guess");
    setA(1);
  });
  await d.drain();
  expect(shown).toEqual(["q:1"]);
  // The guess did not send its neighbour's question again (F-9).
  expect(d.asked.filter(k => k === "q:1")).toHaveLength(1);
});

test("a wrong guess gives way to the value `latest()` derives, not the one before it", async () => {
  const d = desk();
  const shown: string[] = [];
  const { s, set, setO } = createRoot(() => {
    const [s, set] = createSignal(0);
    const [o, setO] = createOptimistic(() => "o:" + latest(s));
    createRenderEffect(o, v => void shown.push(v));
    return { s, set, setO };
  });
  flush();
  run(function* () {
    set(1);
    setO("guess");
  });
  await d.drain();
  expect(untrack(s)).toBe(1);
  expect(shown.at(-1)).toBe("o:1");
});

test("a guess over a first load that waits on another hold's write lands with it", async () => {
  const d = desk();
  const shown: string[] = [];
  const { set, setO } = createRoot(() => {
    const [s, set] = createSignal(0);
    const [q] = createSignal(() => d.ask("q:" + latest(s)));
    const [o, setO] = createOptimistic(() => "o:" + latest(q));
    createRenderEffect(
      () => q() + " " + o(),
      v => void shown.push(v)
    );
    return { set, setO };
  });
  await d.settle();
  run(function* () {
    set(1);
  });
  await d.settle();
  run(function* () {
    setO("guess");
  });
  await d.drain();
  expect(shown).toEqual(["q:1 o:q:1"]);
});

test("two linked lanes don't wait on each other for a first show", async () => {
  const d = desk();
  const shown: Record<string, string> = {};
  const { setA, setB, setP, setO } = createRoot(() => {
    const [a, setA] = createSignal(0);
    const [b, setB] = createSignal(0);
    const [p, setP] = createOptimistic(() => d.ask("p:" + latest(a)));
    const [q] = createSignal(() => d.ask("q:" + latest(b)));
    const [o, setO] = createOptimistic(() => "o:" + latest(q));
    const [m] = createSignal(() => "m:" + o());
    createRenderEffect(p, v => void (shown.p = v));
    createRenderEffect(
      () => o() + " " + q(),
      v => void (shown.o = v)
    );
    createRenderEffect(
      () => m() + " " + isPending(m),
      v => void (shown.m = v)
    );
    return { setA, setB, setP, setO };
  });
  await d.settle();
  run(function* () {
    setA(1);
    setB(1);
  });
  await d.settle();
  run(function* () {
    setO("guess 1");
    yield d.ask("saved 1");
  });
  await d.settle();
  run(function* () {
    yield d.ask("saved 2");
  });
  await d.settle();
  run(function* () {
    setP("guess 2");
    setO("guess 3");
  });
  await d.drain();
  expect(shown).toEqual({ p: "p:1", o: "o:q:1 q:1", m: "m:o:q:1 false" });
});
