/**
 * Results read a guessed filter and a sort another action changes. A landing
 * waits for the results it changes, also while the guess's lane asks for them:
 * no step shows one sort, or one filter, in the results and another beside
 * them (F-1, F-2).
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

function page(rows = false) {
  const asks: { key: string; res: () => void }[] = [],
    steps: string[] = [],
    ends: Record<string, () => void> = {};
  let results = "",
    list: { text: string }[] = [],
    filterLabel = "",
    sortLabel = "";
  let filterBy!: (f: string, keep?: boolean, id?: number) => Promise<void>,
    sortBy!: (s: string) => Promise<void>,
    addRow!: (id: number, sort?: string) => Promise<void>;
  const ask = (key: string) => new Promise<string>(r => asks.push({ key, res: () => r(key) }));
  const step = async () => {
    await tick();
    const shown = `${rows ? list.map(r => r.text).join() : results} | ${filterLabel} ${sortLabel}`;
    if (steps[steps.length - 1] !== shown) steps.push(shown);
  };
  const dispose = createRoot(d => {
    const [saved, setSaved] = createSignal("a");
    const [filter, setFilter] = createOptimistic(() => saved());
    const [sort, setSort] = createSignal("up");
    const [ids, setIds] = createSignal([1]);
    const [shownIds, setShownIds] = createOptimistic(() => ids());
    createRenderEffect(filter, v => void (filterLabel = v));
    createRenderEffect(sort, v => void (sortLabel = v));
    if (rows)
      createRenderEffect(
        mapArray(shownIds, id => {
          const row = { text: "empty" };
          const data = createMemo(() => ask(`${id} ${filter()} ${sort()}`));
          createRenderEffect(data, v => void (row.text = v));
          return row;
        }),
        v => void (list = v)
      );
    else {
      const data = createMemo(() => ask(`${filter()} ${sort()}`));
      createRenderEffect(data, v => void (results = v));
    }
    filterBy = action(function* (f: string, keep?: boolean, id = 1) {
      setFilter(f);
      setShownIds(x => (x.includes(id) ? x : [...x, id]));
      yield new Promise<void>(r => (ends.filter = r));
      if (keep) setSaved(f);
    });
    sortBy = action(function* (s: string) {
      setSort(s);
      yield new Promise<void>(r => (ends.sort = r));
    });
    addRow = action(function* (id: number, s?: string) {
      setShownIds(x => (x.includes(id) ? x : [...x, id]));
      yield new Promise<void>(r => (ends.add = r));
      if (s) setSort(s);
      setIds(x => (x.includes(id) ? x : [...x, id]));
    });
    return d;
  });
  return {
    steps,
    dispose,
    filterBy: (f: string, keep?: boolean, id?: number) => (void filterBy(f, keep, id), step()),
    sortBy: (s: string) => (void sortBy(s), step()),
    addRow: (id: number, s?: string) => (void addRow(id, s), step()),
    end: (k: string) => (ends[k](), step()),
    async answer(key?: string) {
      for (let n = 0; n < 9 && asks.length; n++) {
        const i = key ? asks.findIndex(a => a.key === key) : 0;
        if (key) expect(i, `${key} asked`).not.toBe(-1);
        asks.splice(i, 1)[0].res();
        await step();
        if (key) return;
      }
    }
  };
}

it("a change lands with the results a guess asks for", async () => {
  const p = page();
  await p.answer();
  await p.sortBy("down");
  await p.answer("a down");
  await p.filterBy("b");
  await p.end("sort");
  await p.answer();
  expect(p.steps).toEqual(["a up | a up", "b down | b down"]);
  await p.end("filter");
  await p.answer();
  expect(p.steps.slice(2)).toEqual(["a down | a down"]);
  p.dispose();
});

it("a saved filter shows with its results while another action sorts them", async () => {
  const p = page();
  await p.answer();
  await p.filterBy("b", true);
  await p.sortBy("down");
  await p.end("filter");
  await p.answer();
  expect(p.steps).toEqual(["a up | a up", "b up | b up"]);
  await p.end("sort");
  await p.answer();
  expect(p.steps.slice(2)).toEqual(["b down | b down"]);
  p.dispose();
});

it("results a guess answers show before a change asks for them again", async () => {
  const p = page();
  await p.answer();
  await p.sortBy("down");
  await p.end("sort");
  await p.filterBy("b");
  await p.answer("b up");
  await p.answer();
  expect(p.steps).toEqual(["a up | a up", "b up | b up", "b down | b down"]);
  p.dispose();
});

it("a change waits for results a second guess asks for", async () => {
  const p = page();
  await p.answer();
  await p.filterBy("b");
  await p.sortBy("down");
  await p.end("sort");
  await p.filterBy("c");
  await p.answer();
  expect(p.steps).toEqual(["a up | a up", "c down | c down"]);
  p.dispose();
});

it("a guess does not show a change that another action still holds", async () => {
  const p = page(true);
  await p.answer();
  await p.addRow(2, "down");
  await p.filterBy("b", false, 2);
  await p.end("add");
  await p.answer();
  expect(p.steps.join()).not.toContain("down");
  await p.end("filter");
  await p.answer();
  expect(p.steps[p.steps.length - 1]).toBe("1 a down,2 a down | a down");
  p.dispose();
});
