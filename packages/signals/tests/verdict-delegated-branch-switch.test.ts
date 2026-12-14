// An async memo that picks its source in the frame and reads it through
// `latest`: `const read = s() ? a : b; return ask(latest(read))`. While a
// hold has `s`, its frame pass asks about `a` and its pass over the screen
// about `b`. The landing keeps the frame's question: nothing is asked again,
// and the frame's answer shows (F-9, D-9).
import { expect, it } from "vitest";
import {
  action,
  createMemo,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  latest,
  refresh
} from "../src/index.js";

const tick = async () => {
  for (let i = 0; i < 3; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

function scene(extracted: boolean) {
  const [s, setS] = createSignal(false);
  const [a, setA] = createSignal("a0");
  const [b, setB] = createSignal("b0");
  const asks: string[] = [];
  const up: (() => void)[] = [];
  const ask = (q: string) => (asks.push(q), new Promise<string>(r => up.push(() => r("=" + q))));
  const land = async () => {
    up.splice(0).forEach(f => f());
    await tick();
  };
  const shown: string[] = [];
  let mm!: () => string;
  const dispose = createRoot(d => {
    // (Extracted: each source's `latest` in a memo of its own, D-25.)
    const la = createMemo(() => latest(a)),
      lb = createMemo(() => latest(b));
    const m = (mm = createMemo(() => {
      if (extracted) return ask(s() ? la() : lb());
      const read = s() ? a : b;
      return ask(latest(read));
    }));
    createRenderEffect(m, v => void shown.push(v));
    return d;
  });
  return { m: mm, setS, setA, setB, asks, shown, land, dispose };
}

async function toLanding(t: ReturnType<typeof scene>, during?: () => Promise<void>) {
  flush();
  await tick();
  await t.land();
  let release!: () => void;
  action(function* () {
    t.setS(true);
    yield new Promise<void>(r => (release = r));
  })();
  await tick();
  await t.land();
  if (during) await during();
  t.asks.length = t.shown.length = 0;
  release();
  await tick();
  await t.land();
}

for (const extracted of [false, true]) {
  const form = extracted ? "extracted" : "inline";
  it(form + ": the landing keeps the frame's question and shows its answer", async () => {
    const t = scene(extracted);
    await toLanding(t);
    expect(t.asks).toEqual([]);
    expect(t.shown).toEqual(["=a0"]);
    // The source the frame chose is the one it follows.
    t.setA("a1");
    await tick();
    await t.land();
    expect(t.asks).toEqual(["a1"]);
    expect(t.shown).toEqual(["=a0", "=a1"]);
    t.dispose();
  });

  // The pass over the screen read `b`; the frame's does not. Once the hold has
  // landed nothing reads `b`, and a write to it asks nothing (F-9).
  it(
    form + ": a write to the source only the screen's pass read asks nothing after the landing",
    async () => {
      const t = scene(extracted);
      await toLanding(t);
      t.asks.length = 0;
      t.setB("b1");
      await tick();
      await t.land();
      expect(t.asks).toEqual([]);
      t.dispose();
    }
  );

  // The same after both sources were written during the hold: the link the pass
  // over the screen read `b` through is neither pass's once the hold has landed.
  it(form + ": nor after both sources were written during the hold", async () => {
    const t = scene(extracted);
    await toLanding(t, async () => {
      t.setB("b1");
      await tick();
      await t.land();
      t.setA("a1");
      await tick();
      await t.land();
    });
    t.asks.length = 0;
    t.setB("b2");
    await tick();
    await t.land();
    expect(t.asks).toEqual([]);
    t.dispose();
  });

  // During the hold the committed frame still reads `b` (D-10): a write to it
  // reaches the memo, which joins the hold (S-12). The hold's question, about
  // `a`, has not changed and is not asked again (F-9); the screen's is.
  it(
    form + ": a write to the screen's source during the hold asks the screen's question alone",
    async () => {
      const t = scene(extracted);
      flush();
      await tick();
      await t.land();
      let release!: () => void;
      action(function* () {
        t.setS(true);
        yield new Promise<void>(r => (release = r));
      })();
      await tick();
      await t.land();
      t.asks.length = t.shown.length = 0;
      t.setB("b1");
      await tick();
      expect(t.asks).toEqual(["b1"]);
      await t.land();
      expect(t.shown).toEqual(["=b1"]);
      release();
      await tick();
      await t.land();
      expect(t.shown).toEqual(["=b1", "=a0"]);
      t.dispose();
    }
  );

  // A refresh in the same flush is a question asked again (F-9: quiet, not
  // optional): the hold asks `a0` again and lands its answer.
  for (const refreshFirst of [false, true])
    it(
      form +
        `: a refresh beside that write asks the hold's question again (${refreshFirst ? "refresh first" : "write first"})`,
      async () => {
        const t = scene(extracted);
        flush();
        await tick();
        await t.land();
        let release!: () => void;
        action(function* () {
          t.setS(true);
          yield new Promise<void>(r => (release = r));
        })();
        await tick();
        await t.land();
        t.asks.length = t.shown.length = 0;
        if (refreshFirst) refresh(t.m);
        t.setB("b1");
        if (!refreshFirst) refresh(t.m);
        await tick();
        expect([...t.asks].sort()).toEqual(["a0", "b1"]);
        // The hold lands the refreshed answer: it waits for it.
        release();
        await tick();
        expect(t.shown).not.toContain("=a0");
        await t.land();
        expect(t.shown[t.shown.length - 1]).toBe("=a0");
        expect([...t.asks].sort()).toEqual(["a0", "b1"]);
        t.dispose();
      }
    );
}
