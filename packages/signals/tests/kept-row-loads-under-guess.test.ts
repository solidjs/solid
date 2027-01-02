/**
 * A guess adds a row whose request reads another guess still waiting. The row
 * turns out real and its guess ends first: the row still waits for its data,
 * and so does the list that shows it (F-1, F-2).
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

/** `extra`: an async memo beside the list reads the guess and a signal `addRow` writes. */
async function setup(extra = false) {
  const asks: { q: string; answer: () => void }[] = [];
  let rows: { text: string }[] = [];
  let beside = "";
  const view = () => rows.map(r => r.text).join() + beside;
  const ends: (() => void)[] = [];
  let guessTab!: (v: string) => void, addRow!: () => void;
  const dispose = createRoot(d => {
    const [tab] = createSignal("a");
    const [shownTab, setShownTab] = createOptimistic(() => tab());
    const [filter, setFilter] = createSignal("x");
    if (extra) {
      const data = createMemo(() => {
        const q = `extra ${filter()}${shownTab()}`;
        return new Promise<string>(r => asks.push({ q, answer: () => r(q) }));
      });
      createRenderEffect(data, v => void (beside = "," + v));
    }
    const [ids, setIds] = createSignal([1]);
    const [shownIds, setShownIds] = createOptimistic(() => ids());
    createRenderEffect(
      mapArray(shownIds, id => {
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
    });
    addRow = action(function* () {
      setShownIds([1, 2]);
      setFilter("y");
      yield new Promise<void>(r => ends.push(r));
      setIds([1, 2]);
    });
    return d;
  });
  const answer = async (q: string) => {
    for (const a of asks) if (a.q === q) a.answer();
    await tick();
    return view();
  };
  const end = async (i: number) => {
    ends[i]();
    await tick();
    return view();
  };
  flush();
  await answer("extra xa");
  expect(await answer("1a")).toBe(extra ? "1a,extra xa" : "1a");
  guessTab("b");
  flush();
  addRow();
  await tick();
  return { answer, end, dispose };
}

it("shows the row with the other guess's data", async () => {
  const { answer, end, dispose } = await setup();
  expect(await end(1)).toBe("1a");
  expect(await answer("1b")).toBe("1a");
  expect(await answer("2b")).toBe("1b,2b");
  dispose();
});

it("asks again when the other guess ends first", async () => {
  const { answer, end, dispose } = await setup();
  expect(await end(1)).toBe("1a");
  expect(await end(0)).toBe("1a");
  expect(await answer("1a")).toBe("1a");
  expect(await answer("2a")).toBe("1a,2a");
  dispose();
});

it("waits for the other guess's reveal when only the row has its answer", async () => {
  const { answer, end, dispose } = await setup();
  expect(await answer("2b")).toBe("1a");
  expect(await end(1)).toBe("1a");
  expect(await answer("1b")).toBe("1b,2b");
  dispose();
});

it("shows the row and a held write's answer together while the other guess waits", async () => {
  const { answer, end, dispose } = await setup(true);
  expect(await end(1)).toBe("1a,extra xa");
  expect(await answer("extra yb")).toBe("1a,extra xa");
  expect(await answer("1b")).toBe("1a,extra xa");
  expect(await answer("2b")).toBe("1b,2b,extra yb");
  dispose();
});
