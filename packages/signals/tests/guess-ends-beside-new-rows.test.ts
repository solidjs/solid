/**
 * A guess adds a row while another guess still waits, and the row reads both.
 * When the other guess ends, the row asks again with the real value. It is
 * still the work of the guess that added it, so it shows with its data (F-1, F-7).
 */
import { expect, it } from "vitest";
import {
  action,
  createMemo,
  createOptimistic,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  mapArray
} from "../src/index.js";

async function tick() {
  for (let i = 0; i < 4; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
}

it.each([
  ["reverts", "a"],
  ["lands another value", "c"]
])("a new row shows with its data when a guess it reads %s", async (_, real) => {
  const asks: { q: string; answer: () => void }[] = [];
  let rows: { text: string }[] = [];
  const view = () => rows.map(r => r.text).join();
  let guessTab!: (v: string) => void, guessIds!: (v: number[]) => void;
  const ends: (() => void)[] = [];
  const dispose = createRoot(d => {
    const [tab, setTab] = createSignal("a");
    const [shownTab, setShownTab] = createOptimistic(() => tab());
    const [ids, setIds] = createOptimistic([1]);
    createRenderEffect(
      mapArray(ids, id => {
        const row = { text: "empty" };
        const data = createMemo(() => {
          const q = id + shownTab();
          return new Promise<string>(r => asks.push({ q, answer: () => r(q) }));
        });
        createRenderEffect(data, v => void (row.text = v));
        return row;
      }),
      v => void (rows = v)
    );
    guessTab = action(function* (v: string) {
      setShownTab(v);
      yield new Promise<void>(r => ends.push(r));
      if (real !== tab()) setTab(real);
    });
    guessIds = action(function* (v: number[]) {
      setIds(v);
      yield new Promise<void>(r => ends.push(r));
    });
    return d;
  });
  const answer = async (q: string) => {
    for (const a of asks) if (a.q === q) a.answer();
    await tick();
  };
  flush();
  await answer("1a");
  expect(view()).toBe("1a");

  guessTab("b");
  flush();
  guessIds([1, 2]);
  await tick();
  expect(view()).toBe("1a");

  const seen = [];
  ends[0]();
  await tick();
  seen.push(view());
  for (const q of ["1" + real, "2" + real]) {
    await answer(q);
    seen.push(view());
  }
  expect(seen).toEqual(["1a", "1" + real, `1${real},2${real}`]);

  ends[1]();
  await tick();
  expect(view()).toBe("1" + real);
  dispose();
});
