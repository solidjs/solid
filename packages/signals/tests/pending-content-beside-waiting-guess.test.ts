/**
 * A render effect that builds content and calls `isPending` beside a guess that
 * waits: it re-runs from the screen only when its verdict is about held work
 * (F-6, #4284). Re-run anyway, it replaced live content with an equal copy, and
 * the copy showed before its own memos had a value (F-1, F-7).
 */
import { describe, expect, it } from "vitest";
import {
  action,
  createMemo,
  createOptimistic,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  isPending,
  latest,
  onCleanup
} from "../src/index.js";

async function tick() {
  for (let i = 0; i < 3; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
}

type Verdict = "settled" | "asked" | "latest";

function setup(verdict: Verdict, first = false) {
  const asks: (() => void)[] = [];
  const ask = (v: string) => new Promise<string>(r => asks.push(() => r(v)));
  let end!: () => void;
  let guess!: (k: number) => void;
  let built = 0;
  let panel!: { key: number; verdict: unknown; live: boolean; text?: string };
  const dispose = createRoot(d => {
    const [key, setKey] = createOptimistic(1);
    const names = [1, 2].map(k => createMemo(() => ask("name " + k)));
    const other = createMemo(() => ask("other " + key()));
    createRenderEffect(other, () => {});
    const answer = (k: number) =>
      verdict === "settled"
        ? isPending(names[k - 1])
        : verdict === "asked"
          ? isPending(other)
          : latest(key);
    createRenderEffect(
      () => {
        let v = first && verdict !== "settled" ? answer(0) : undefined;
        const k = key();
        v ??= answer(k);
        const o: typeof panel = { key: k, verdict: v, live: true };
        built++;
        onCleanup(() => (o.live = false));
        const name = createMemo(() => names[(verdict === "settled" ? key() : k) - 1]());
        createRenderEffect(name, t => void (o.text = t));
        return o;
      },
      o => void (panel = o)
    );
    guess = action(function* (k: number) {
      setKey(k);
      yield new Promise<void>(r => (end = r));
    });
    return d;
  });
  const answer = async () => {
    for (const a of asks.splice(0)) a();
    await tick();
  };
  return { dispose, answer, guess, end: () => end(), panel: () => panel, built: () => built };
}

describe("content that calls isPending beside a guess that waits", () => {
  it("stays as it is when its verdict has not changed", async () => {
    const t = setup("settled");
    flush();
    await t.answer();
    await t.answer();
    const before = t.panel();
    const built = t.built();
    void t.guess(2);
    flush();
    await tick();
    expect(t.panel()).toBe(before);
    expect(before.live).toBe(true);
    // The guess's own pass, and no copy for the screen.
    expect(t.built()).toBe(built + 1);
    t.dispose();
  });

  it("never shows empty when the guess ends before it has shown", async () => {
    const t = setup("settled");
    flush();
    await t.answer();
    await t.answer();
    void t.guess(2);
    flush();
    await tick();
    t.end();
    for (let i = 0; i < 4; i++) {
      await tick();
      expect(t.panel()).toMatchObject({ key: 1, live: true, text: "name 1" });
      await t.answer();
    }
    t.dispose();
  });

  for (const first of [false, true])
    for (const [verdict, shown] of [
      ["asked", true],
      ["latest", 2]
    ] as const)
      it(`shows a changed verdict at once (${verdict}, read ${first ? "first" : "last"})`, async () => {
        const t = setup(verdict, first);
        flush();
        await t.answer();
        await t.answer();
        void t.guess(2);
        flush();
        await tick();
        expect(t.panel()).toMatchObject({ key: 1, verdict: shown, live: true });
        t.dispose();
      });
});
