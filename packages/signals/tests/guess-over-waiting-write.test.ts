// A guess over a value whose write still waits: the write's answer does not put the
// guess's content on screen before its own answer (F-1, F-7).
import { afterEach, expect, test } from "vitest";
import {
  action,
  createMemo,
  createOptimistic,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  onCleanup,
  resetErrorHalt
} from "../src/index.js";

let stop: () => void = () => {};
afterEach(() => {
  stop();
  flush();
  resetErrorHalt();
});

/** Items made anew for each `id`, each with its own request; `id` and `title` can be
 * guessed. `nested` puts the item in a panel of its own. */
function page(nested: boolean) {
  let asks: { key: number; go: () => void }[] = [];
  const ask = (key: number) => new Promise<number>(r => asks.push({ key, go: () => r(key) }));
  type Item = { id: number; live: boolean; answer?: number };
  const input = (v: number) => {
    const [real, set] = createSignal(v);
    const [guessed, guess] = createOptimistic<number | null>(null);
    return { read: () => guessed() ?? real(), set, guess };
  };
  const id = input(1);
  const title = input(1);
  let text = "";
  let shown: { item?: Item } = {};
  createRoot(d => {
    stop = d;
    const makeItem = () => {
      const item: Item = { id: id.read(), live: true };
      onCleanup(() => (item.live = false));
      createRenderEffect(
        createMemo(() => ask(id.read())),
        v => void (item.answer = v)
      );
      return item;
    };
    const makePanel = (panel: { item?: Item }) => {
      createRenderEffect(createMemo(makeItem), v => void (panel.item = v));
      return panel;
    };
    if (nested)
      createRenderEffect(
        createMemo(() => makePanel({})),
        v => void (shown = v)
      );
    else makePanel(shown);
    createRenderEffect(
      () => `title ${title.read()}, id ${id.read()}`,
      v => void (text = v)
    );
  });
  flush();
  const settle = async () => {
    for (let i = 0; i < 5; i++) {
      await new Promise(r => setTimeout(r));
      flush();
    }
  };
  return {
    id,
    title,
    settle,
    answer: async (key?: number) => {
      const now = asks.filter(a => key === undefined || a.key === key);
      asks = asks.filter(a => !now.includes(a));
      now.forEach(a => a.go());
      await settle();
    },
    guess: async (write: () => void) => {
      let end!: () => void;
      action(function* () {
        write();
        yield new Promise<void>(r => (end = r));
      })();
      flush();
      await settle();
      return async () => (end(), await settle());
    },
    screen: () => {
      const item = shown.item!;
      return `${text} | item ${item.id}${item.live ? "" : " cleaned up"}, answer ${item.answer ?? "missing"}`;
    }
  };
}

for (const nested of [false, true])
  test(`the write's answer leaves the guess waiting (${nested ? "in a panel" : "alone"})`, async () => {
    const t = page(nested);
    await t.answer();
    expect(t.screen()).toBe("title 1, id 1 | item 1, answer 1");
    t.id.set(2);
    flush();
    await t.settle();
    const end = await t.guess(() => t.id.guess(0));
    expect(t.screen()).toBe("title 1, id 1 | item 1, answer 1");
    await t.answer(2);
    expect(t.screen()).toBe("title 1, id 1 | item 1, answer 1");
    await t.answer(0);
    expect(t.screen()).toBe("title 1, id 0 | item 0, answer 0");
    await end();
    await t.answer();
    expect(t.screen()).toBe("title 1, id 2 | item 2, answer 2");
  });

for (const kind of ["write", "guess"] as const)
  test(`with another ${kind} beside them, the item and the text still agree`, async () => {
    const t = page(false);
    await t.answer();
    t.id.set(2);
    flush();
    await t.settle();
    const end = await t.guess(() => t.id.guess(0));
    let endTitle: undefined | (() => Promise<void>);
    if (kind === "guess") endTitle = await t.guess(() => t.title.guess(2));
    else {
      t.title.set(2);
      flush();
      await t.settle();
    }
    const agree = () => {
      const [, id] = /id (\d)/.exec(t.screen())!;
      expect(t.screen()).toContain(`id ${id} | item ${id}, answer ${id}`);
    };
    agree();
    for (const step of [() => t.answer(2), () => t.answer(0), end, () => endTitle?.(), t.answer]) {
      await step();
      agree();
    }
    await t.answer();
    expect(t.screen()).toBe(`title ${kind === "write" ? 2 : 1}, id 2 | item 2, answer 2`);
  });
