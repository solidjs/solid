// Content behind an `isPending` check, built for a guess and still loading: the guess
// waits on it. Re-running the check from the screen would drop that content, and with
// it what the guess waits on (F-1, F-7).
import { afterEach, expect, test } from "vitest";
import {
  action,
  createMemo,
  createOptimistic,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  isPending,
  onCleanup,
  resetErrorHalt
} from "../src/index.js";

let stop: () => void = () => {};
afterEach(() => {
  stop();
  flush();
  resetErrorHalt();
});

/** `selected` picks a panel; `query` is what every request asks. Panel 1 shows "checking"
 * while the data of panel 2 is pending. Panel 2 checks nothing, or a memo of `query`
 * that asks nothing: pending only while a write to `query` waits. */
function page(checked: boolean) {
  let asks: (() => void)[] = [];
  let runs = 0;
  let selected = 0;
  let shown!: { text: string; live: boolean; answer?: string };
  const [query, setQuery] = createSignal(0);
  const [saved, save] = createSignal(1);
  const [guessed, guess] = createOptimistic<number | null>(null);
  const key = () => guessed() ?? saved();
  createRoot(d => {
    stop = d;
    const data = [1, 2].map(i =>
      createMemo(() => {
        const q = query();
        return new Promise<string>(r => asks.push(() => r(`data ${i}/${q}`)));
      })
    );
    const label = createMemo(() => `label ${query()}`.slice(0, 5));
    createRenderEffect(key, v => void (selected = v));
    createRenderEffect(
      () => {
        if (++runs > 200) throw new Error("the flush does not end");
        const k = key();
        const checking = isPending(k === 1 ? data[1] : checked ? label : () => 0);
        const panel: typeof shown = { text: `${checking ? "checking" : "panel"} ${k}`, live: true };
        onCleanup(() => (panel.live = false));
        if (!checking) createRenderEffect(data[k - 1], v => void (panel.answer = v));
        return panel;
      },
      v => void (shown = v)
    );
  });
  const settle = async () => {
    for (let i = 0; i < 5; i++) {
      await new Promise(r => setTimeout(r));
      flush();
    }
  };
  return {
    settle,
    write: async (k: number) => {
      setQuery(q => q + 1);
      save(k);
      flush();
      await settle();
    },
    guess: async (k: number) => {
      let end!: () => void;
      action(function* () {
        guess(k);
        yield new Promise<void>(r => (end = r));
      })();
      flush();
      await settle();
      return async () => (end(), await settle());
    },
    answer: async () => {
      asks.splice(0).forEach(go => go());
      await settle();
    },
    screen: () =>
      `${selected} | ${shown.text}${shown.live ? "" : " cleaned up"} | ${shown.answer ?? "-"}`
  };
}

for (const checked of [false, true])
  test(`the guess shows only with its panel complete (panel 2 checks ${checked ? "a memo" : "nothing"})`, async () => {
    const t = page(checked);
    flush();
    await t.answer();
    expect(t.screen()).toBe("1 | panel 1 | data 1/0");
    await t.write(2);
    expect(t.screen()).toBe("1 | checking 1 | -");
    const end = await t.guess(2);
    expect(t.screen()).toBe("1 | checking 1 | -");
    await t.answer();
    expect(t.screen()).toBe("2 | panel 2 | data 2/1");
    await end();
    await t.answer();
    expect(t.screen()).toBe("2 | panel 2 | data 2/1");
  });
