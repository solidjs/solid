/**
 * A finished change waits for a guess's reveal, and the guess for that change.
 * With nothing else pending both show; before, the screen never changed again
 * (F-1, S-30).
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

function server() {
  const asks: (() => void)[] = [];
  return {
    ask: (q: string) => new Promise<string>(r => asks.push(() => r(q))),
    async answerAll() {
      while (asks.length) {
        asks.splice(0).forEach(a => a());
        await tick();
      }
    }
  };
}

it("a filter changed twice shows, with the write beside the second change", async () => {
  const { ask, answerAll } = server();
  let screen = { results: "", label: "" };
  let change!: (filter: string, sort?: string) => Promise<void>, save!: () => void;
  const dispose = createRoot(d => {
    const [saved, setSaved] = createSignal("a");
    const [filter, setFilter] = createOptimistic(() => saved());
    const [sort, setSort] = createSignal("up");
    const results = createMemo(() => ask(`${filter()} ${sort()}`));
    createRenderEffect(results, v => void (screen.results = v));
    createRenderEffect(
      () => `${filter()} ${sort()}`,
      v => void (screen.label = v)
    );
    change = action(function* (f: string, s?: string) {
      setFilter(f);
      if (s) setSort(s);
      yield new Promise<void>(r => (save = r));
      setSaved(f);
    });
    return d;
  });
  flush();
  await answerAll();
  expect(screen).toEqual({ results: "a up", label: "a up" });

  change("b");
  await tick();
  save();
  await tick();
  // "b" is saved and its results still load.
  change("c", "down");
  await tick();
  expect(screen).toEqual({ results: "a up", label: "a up" });
  await answerAll();
  save();
  await tick();
  expect(screen).toEqual({ results: "c down", label: "c down" });
  dispose();
});

it("a saved row shows when the next guess ends before its data", async () => {
  const { ask, answerAll } = server();
  let rows: { text: string }[] = [],
    total = "";
  const view = () => rows.map(r => r.text).join() + " | " + total;
  let add!: () => void, guessTab!: () => void, save!: () => void;
  const dispose = createRoot(d => {
    const [tab] = createSignal("a");
    const [shownTab, setShownTab] = createOptimistic(() => tab());
    const [saved, setSaved] = createSignal(0);
    const [count, setCount] = createOptimistic(() => saved());
    const [note, setNote] = createSignal("");
    const [ids, setIds] = createSignal([1]);
    const [shownIds, setShownIds] = createOptimistic(() => ids());
    const sum = createMemo(() => ask(`${count()}${shownTab()}`));
    createRenderEffect(sum, v => void (total = v));
    createRenderEffect(
      mapArray(shownIds, id => {
        const row = { text: "empty" };
        const data = createMemo(() => ask(id + shownTab()));
        createRenderEffect(data, v => void (row.text = v));
        return row;
      }),
      v => void (rows = v)
    );
    void note;
    add = action(function* () {
      setCount(1);
      setShownIds([1, 2]);
      setNote("adding");
      yield new Promise<void>(r => (save = r));
      setSaved(1);
      setIds([1, 2]);
    });
    guessTab = action(function* () {
      setShownTab("b");
      yield new Promise<void>(r => (save = r));
      setNote("done");
    });
    return d;
  });
  flush();
  await answerAll();
  expect(view()).toBe("1a | 0a");

  add();
  await tick();
  save();
  await tick();
  guessTab();
  await tick();
  expect(view()).toBe("1a | 0a");
  await answerAll();
  save();
  await tick();
  await answerAll();
  expect(view()).toBe("1a,2a | 1a");
  dispose();
});
