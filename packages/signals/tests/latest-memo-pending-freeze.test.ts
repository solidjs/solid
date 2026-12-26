import { expect, it } from "vitest";
import {
  action,
  createMemo,
  createOptimistic,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  isPending,
  latest
} from "../src/index.js";

// D-25: a display that reads a value and its `isPending` shows
// `[committed, true]` while the value's question is up. F-7: a mount waits
// whole for its first data.

const tick = async () => {
  await new Promise(r => setTimeout(r, 0));
  flush();
};

function reader(fn: (q: () => string, m: () => number) => string) {
  const shown: string[] = [];
  const answers: Array<() => void> = [];
  let asks = 0;
  let set!: (v: number) => void;
  const dispose = createRoot(dispose => {
    const [s, setS] = createSignal(0);
    set = setS;
    const m = createMemo(() => latest(s));
    const q = createMemo(() => {
      const v = m();
      asks++;
      return new Promise<string>(r => answers.push(() => r("q" + v)));
    });
    createRenderEffect(
      () => fn(q, m),
      v => {
        shown.push(v);
      }
    );
    return dispose;
  });
  return { shown, answers, set, dispose, asks: () => asks };
}

for (const [name, fn, idle, busy, done] of [
  ["value, isPending", (q: any) => q() + isPending(q), "q0false", "q0true", "q1false"],
  ["isPending, value", (q: any) => isPending(q) + q(), "falseq0", "trueq0", "falseq1"],
  ["value, latest", (q: any, m: any) => q() + latest(m), "q00", "q01", "q11"]
] as const)
  it(`an async memo over a memo of latest() settles beside its reader: ${name}`, async () => {
    const t = reader(fn);
    flush();
    t.answers.shift()!();
    await tick();
    expect(t.shown).toEqual([idle]);
    t.set(1);
    flush();
    expect(t.shown).toEqual([idle, busy]);
    t.answers.shift()!();
    await tick();
    expect(t.shown).toEqual([idle, busy, done]);
    expect(t.asks()).toBe(2);
    t.dispose();
  });

it("a second write while that memo waits asks the new question", async () => {
  const t = reader(q => q() + isPending(q));
  flush();
  t.answers.shift()!();
  await tick();
  t.set(1);
  flush();
  await tick();
  t.set(2);
  flush();
  for (const a of t.answers.splice(0)) a();
  await tick();
  await tick();
  expect(t.shown[t.shown.length - 1]).toBe("q2false");
  expect(t.shown.some(v => v.startsWith("q1"))).toBe(false);
  t.dispose();
});

for (const answered of [false, true])
  it(`a guess in a mount still waiting on its first data settles: ${answered ? "answered" : "unanswered"} source`, async () => {
    const shown: string[] = [];
    const answers: Record<string, () => void> = {};
    let guess!: () => void;
    let done!: () => void;
    const dispose = createRoot(dispose => {
      const ask = (k: string) => new Promise<string>(r => (answers[k] = () => r(k)));
      const [a, setA] = createOptimistic<string>(() => ask("a"));
      const [b] = createOptimistic<string>(() => ask("b"));
      guess = action(function* () {
        setA("G");
        yield new Promise<void>(r => (done = r));
      });
      const show = (fn: () => string) =>
        createRenderEffect(fn, v => {
          shown.push(v);
        });
      if (answered) show(() => a() + isPending(a) + b() + isPending(b));
      else {
        show(() => a() + isPending(a) + a() + isPending(a));
        show(() => latest(a) + latest(b));
      }
      return dispose;
    });
    flush();
    if (answered) {
      answers.a();
      await tick();
    }
    guess();
    flush();
    await tick();
    expect(shown).toEqual([]);
    done();
    answers.a();
    answers.b();
    await tick();
    await tick();
    expect(shown.slice(-2)).toEqual(answered ? ["afalsebfalse"] : ["afalseafalse", "ab"]);
    dispose();
  });
