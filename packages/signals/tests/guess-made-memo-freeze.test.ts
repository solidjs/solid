// A page that asks `isPending` and builds content reading a guess: a write held beside
// that guess settles instead of rebuilding the page for ever (F-1, F-6, F-7).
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
  resetErrorHalt
} from "../src/index.js";

let stop: () => void = () => {};
afterEach(() => {
  stop();
  flush();
  resetErrorHalt();
});

const settle = async () => {
  for (let i = 0; i < 5; i++) {
    await new Promise(r => setTimeout(r));
    flush();
  }
};

test.each([
  ["a page that reads the written key", true],
  ["a page whose content alone reads it", false]
])("%s is built once per change beside a waiting guess", async (_, own) => {
  let out: (() => void)[] = [];
  const ask = <T>(v: T) => new Promise<T>(r => out.push(() => r(v)));
  const answer = async () => {
    for (const a of out.splice(0)) a();
    await settle();
  };
  const [key, setKey] = createSignal(1);
  const [text, setText] = createOptimistic("old");
  const shown: Record<string, unknown> = {};
  let builds = 0;
  createRoot(d => {
    stop = d;
    const item = createMemo(() => ask(`${key()} ${text()}`));
    createRenderEffect(item, v => void (shown.item = v));
    const data = createMemo(() => ask(key()));
    createRenderEffect(data, v => void (shown.data = v));
    const page = createMemo(() => {
      if (++builds > 50) throw new Error("the page is rebuilt for ever");
      const k = own ? key() : "-";
      isPending(data);
      const line = createMemo(() => `${key()} ${text()}`);
      createRenderEffect(line, v => void (shown.line = v));
      return k;
    });
    createRenderEffect(page, v => void (shown.page = v));
  });
  flush();
  await answer();
  const start = { item: "1 old", data: 1, line: "1 old", page: own ? 1 : "-" };
  expect(shown).toEqual(start);

  let end!: () => void;
  const save = action(function* () {
    setText("new");
    yield new Promise<void>(r => (end = r));
  })();
  flush();
  builds = 0;
  setKey(2);
  flush();
  await settle();
  // The guess and the write wait for their answers together.
  expect(shown).toEqual(start);
  expect(builds).toBeLessThan(4);

  await answer();
  expect(shown).toEqual({ item: "2 new", data: 2, line: "2 new", page: own ? 2 : "-" });

  end();
  await save;
  await settle();
  await answer();
  expect(shown).toEqual({ item: "2 old", data: 2, line: "2 old", page: own ? 2 : "-" });
});
