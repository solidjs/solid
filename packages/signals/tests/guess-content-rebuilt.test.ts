// Content a guess is waiting to show, rebuilt by a second change: every step shows one
// whole page, with the answer for its own item (F-1, F-7).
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

const input = (v: number) => {
  const [real, set] = createSignal(v);
  const [guessed, guess] = createOptimistic<number | null>(null);
  return { read: () => guessed() ?? real(), set, guess };
};
const settle = async () => {
  for (let i = 0; i < 5; i++) {
    await new Promise(r => setTimeout(r));
    flush();
  }
};
function server() {
  let out: (() => void)[] = [];
  const asked: unknown[] = [];
  return {
    asked,
    ask<T>(v: T) {
      asked.push(v);
      return new Promise<T>(r => out.push(() => r(v)));
    },
    async answer() {
      out.splice(0).forEach(go => go());
      await settle();
    }
  };
}
/** Guesses now; returns what ends the action. */
function guess(now: () => void) {
  let end!: () => void;
  action(function* () {
    now();
    yield new Promise<void>(r => (end = r));
  })();
  flush();
  return () => end();
}

/** A page made anew for each `page`, holding an item made anew for each `item` with its
 * own request. `memo`: the item is made by a memo, or by the effect that shows it. */
function setup(memo: boolean) {
  const page = input(1);
  const item = input(1);
  const s = server();
  type Item = { key: number; live: boolean; answer?: number };
  type Page = { key: number; live: boolean; item?: Item };
  let shown!: Page;
  let text = "";
  const made = <T extends { live: boolean }>(o: T) => {
    onCleanup(() => (o.live = false));
    return o;
  };
  createRoot(d => {
    stop = d;
    const makeItem = () => {
      const o: Item = made({ key: item.read(), live: true });
      createRenderEffect(
        createMemo(() => s.ask(item.read())),
        v => void (o.answer = v)
      );
      return o;
    };
    const makePage = () => {
      const o: Page = made({ key: page.read(), live: true });
      createRenderEffect(memo ? createMemo(makeItem) : makeItem, v => void (o.item = v));
      return o;
    };
    createRenderEffect(createMemo(makePage), v => void (shown = v));
    createRenderEffect(
      () => `page ${page.read()}, item ${item.read()}`,
      v => void (text = v)
    );
  });
  flush();
  const screen = () => {
    const i = shown.item;
    expect(`page ${shown.key}, item ${i?.key}`).toBe(text);
    expect([shown.live, i!.live, i!.answer]).toEqual([true, true, i!.key]);
    return text;
  };
  return { page, item, screen, ...s };
}

for (const memo of [true, false]) {
  const by = memo ? "a memo" : "an effect";

  test(`a write rebuilds an item made by ${by} in the page a guess waits for`, async () => {
    const t = setup(memo);
    await t.answer();
    const end = guess(() => t.page.guess(2));
    expect(t.screen()).toBe("page 1, item 1");
    t.item.set(2);
    flush();
    await settle();
    expect(t.screen()).toBe("page 1, item 1");
    // The page on screen, the guessed page, and the new item: each asked once.
    expect(t.asked).toEqual([1, 1, 2]);
    await t.answer();
    expect(t.screen()).toBe("page 2, item 2");
    end();
    await settle();
    await t.answer();
    expect(t.screen()).toBe("page 1, item 2");
  });

  test(`a second guess makes a page around an item made by ${by} that is guessed too`, async () => {
    const t = setup(memo);
    await t.answer();
    const ends = [guess(() => t.item.guess(2)), guess(() => t.page.guess(2))];
    expect(t.screen()).toBe("page 1, item 1");
    await t.answer();
    expect(t.screen()).toBe("page 2, item 2");
    ends.forEach(end => end());
    await settle();
    for (let i = 0; i < 2; i++) await t.answer();
    expect(t.screen()).toBe("page 1, item 1");
  });
}
