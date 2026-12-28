// A guess rebuilds content that asks for something, and its action ends before the
// answer: the guess's content was never on screen. What is on screen stays, whole and
// not cleaned up, until what replaces it is ready (F-1, D-34).
import { describe, expect, it } from "vitest";
import {
  action,
  createMemo,
  createOptimistic,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  onCleanup
} from "../src/index.js";

interface Content {
  key: number;
  live: boolean;
  answer?: number;
}

/** One piece of content keyed on `key`, with a request of its own. */
function setup(owner: "memo" | "effect") {
  const asks: (() => void)[] = [];
  const built: Content[] = [];
  let shown!: Content;
  let text!: number;
  let end!: () => void;
  const settle = async () => {
    for (let i = 0; i < 4; i++) {
      await new Promise(r => setTimeout(r));
      flush();
    }
  };
  const [real, setReal] = createSignal(1);
  const [guessed, setGuessed] = createOptimistic<number | null>(null);
  const key = () => guessed() ?? real();
  const dispose = createRoot(d => {
    const content = () => {
      const c: Content = { key: key(), live: true };
      built.push(c);
      onCleanup(() => (c.live = false));
      const answer = createMemo(() => {
        const k = key();
        return new Promise<number>(r => asks.push(() => r(k)));
      });
      createRenderEffect(answer, v => void (c.answer = v));
      return c;
    };
    createRenderEffect(owner === "memo" ? createMemo(content) : content, c => void (shown = c));
    createRenderEffect(key, k => void (text = k));
    return d;
  });
  return {
    settle,
    setReal,
    dispose,
    guess: (v: number, confirm?: boolean) =>
      void action(function* () {
        setGuessed(v);
        yield new Promise<void>(r => (end = r));
        if (confirm) setReal(v);
      })(),
    end: () => end(),
    text: () => text,
    answer: () => asks.splice(0).forEach(f => f()),
    live: () => built.filter(c => c.live).length,
    /** What is on screen has not been cleaned up. */
    expectLive: () => expect(shown.live).toBe(true),
    /** The text, the content and its answer agree, and the content is live. */
    expectWhole(k: number) {
      expect({ text, ...shown }).toEqual({ text: k, key: k, live: true, answer: k });
    }
  };
}

async function started(owner: "memo" | "effect") {
  const t = setup(owner);
  flush();
  t.answer();
  await t.settle();
  t.expectWhole(1);
  return t;
}

describe.each(["memo", "effect"] as const)("content built by a %s", owner => {
  it("keeps what is on screen when a guess ends before its answer", async () => {
    const t = await started(owner);
    t.guess(2);
    flush();
    t.expectWhole(1);
    t.end();
    await t.settle();
    t.expectWhole(1);
    for (let i = 0; i < 3; i++) {
      t.answer();
      await t.settle();
      t.expectWhole(1);
    }
    expect(t.live()).toBe(1);
    t.dispose();
    expect(t.live()).toBe(0);
  });

  it("shows a guess whole when its answer comes just before its end, then goes back", async () => {
    const t = await started(owner);
    t.guess(2);
    flush();
    t.answer();
    t.end();
    for (let i = 0; i < 3; i++) {
      await t.settle();
      t.expectWhole(t.text());
      t.answer();
    }
    t.expectWhole(1);
    expect(t.live()).toBe(1);
    t.dispose();
  });

  it("ends on the confirmed value's content", async () => {
    const t = await started(owner);
    t.guess(2, true);
    flush();
    t.end();
    await t.settle();
    t.expectWhole(1);
    for (let i = 0; i < 3; i++) {
      t.answer();
      await t.settle();
    }
    t.expectWhole(2);
    expect(t.live()).toBe(1);
    t.dispose();
  });

  it("ends on a write made as the guess ends", async () => {
    const t = await started(owner);
    t.guess(2);
    flush();
    t.end();
    t.setReal(3);
    await t.settle();
    for (let i = 0; i < 3; i++) {
      t.answer();
      await t.settle();
    }
    t.expectWhole(3);
    expect(t.live()).toBe(1);
    t.dispose();
  });

  // The guess's pass replaces the held write's content and its request, so the write
  // lands and its run shows the guess's content before its answer. From then on that
  // content is what the screen shows, and it is the one to keep.
  it.each([1, 2, 3])("keeps what a held write's landing showed of a guess (%i)", async v => {
    const t = await started(owner);
    t.setReal(2);
    flush();
    t.guess(v);
    flush();
    t.expectLive();
    await t.settle();
    t.expectLive();
    t.end();
    for (let i = 0; i < 3; i++) {
      await t.settle();
      t.expectLive();
      t.answer();
    }
    await t.settle();
    t.expectWhole(2);
    expect(t.live()).toBe(1);
    t.dispose();
    expect(t.live()).toBe(0);
  });
});
