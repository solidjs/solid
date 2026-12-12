// #5192: a row owner created in a held transaction pass of `mapArray` / `repeat`
// has uncommitted held children; a lane pass revealing ahead of that hold must
// not reuse that owner across prefix, suffix, removal, general map, keyed-fn,
// by-index, or repeat paths (F-1).
import { test, expect } from "vitest";
import {
  action,
  createLoadingBoundary,
  createMemo,
  createOptimistic,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  mapArray,
  repeat
} from "../src/index.js";

const settle = async () => {
  for (let i = 0; i < 4; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

type Item = { id: number };

function setupRowText(getItems: () => Item[], options?: any) {
  return mapArray(
    getItems,
    (r: any) => {
      const box = { text: "" };
      const label = createMemo(() => String(typeof r === "function" ? r().id : r.id));
      createRenderEffect(label, v => void (box.text = v));
      return box;
    },
    options
  );
}

test("#5192 mapArray does not reuse held transaction rows in a lane pass", async () => {
  const asks: { k: string; res: (v: any) => void }[] = [];
  const ask = (k: string) => new Promise<any>(res => asks.push({ k, res }));
  const land = (k: string, v: any) =>
    asks
      .splice(
        asks.findIndex(a => a.k === k),
        1
      )[0]
      .res(v);

  let screen: any = "L";
  const view = (k: "k" | "f" | "x" | "r") =>
    typeof screen === "string" ? screen : screen[k].map((it: any) => it.text);
  let toEnd!: (c: Item) => void;
  let remove!: (id: number) => void;
  let add!: (tmp: number) => void;
  let dispose!: () => void;

  createRoot(d => {
    dispose = d;
    const [truth, setTruth] = createSignal<Item[]>(async () => await ask("list"));
    const [list, guess] = createOptimistic(() => truth());
    toEnd = action(function* (c: Item) {
      guess(rs => [...rs.filter(x => x.id != c.id), c]);
      yield ask(`move:${c.id}`);
      setTruth(rs => [...rs.filter(x => x.id != c.id), c]);
    });
    remove = action(function* (id: number) {
      guess(rs => rs.filter(x => x.id != id));
      yield ask(`rm:${id}`);
      setTruth(rs => rs.filter(x => x.id != id));
    });
    add = action(function* (tmp: number) {
      guess(rs => [...rs, { id: tmp }]);
      const r = yield ask("add");
      setTruth(rs => [...rs.filter(x => x.id != tmp), { id: r.id }]);
    });

    const keyedView = setupRowText(() => list());
    const fnView = setupRowText(() => list(), { keyed: (r: Item) => r.id });
    const idxView = setupRowText(() => list(), { keyed: false });
    const repView = repeat(
      () => list().length,
      i => {
        const box = { text: "" };
        createRenderEffect(
          () => String(i),
          v => void (box.text = v)
        );
        return box;
      }
    );

    const b = createLoadingBoundary(
      () => ({
        k: keyedView(),
        f: fnView(),
        x: idxView(),
        r: repView()
      }),
      () => "L"
    );
    createRenderEffect(b, v => void (screen = v));
  });

  await settle();
  expect(screen).toBe("L");

  land("list", [{ id: 1 }, { id: 2 }]);
  await settle();
  add(-1);
  await settle();
  toEnd({ id: 2 });
  await settle();
  remove(1);
  await settle();
  land("add", { id: 6 });
  await settle();
  land("move:2", true);
  await settle();
  toEnd({ id: 4 });
  await settle();

  expect(view("k")).toEqual(["-1", "2", "4"]);
  expect(view("f")).toEqual(["-1", "2", "4"]);
  expect(view("x")).toEqual(["-1", "2", "4"]);
  expect(view("r")).toEqual(["0", "1", "2"]);

  land("rm:1", true);
  await settle();
  land("move:4", true);
  await settle();

  expect(view("k")).toEqual(["6", "2", "4"]);
  expect(view("f")).toEqual(["6", "2", "4"]);
  expect(view("x")).toEqual(["6", "2", "4"]);
  expect(view("r")).toEqual(["0", "1", "2"]);
  dispose();
});

test("#5192 prefix and suffix reuse skips uncommitted held rows during lane pass", async () => {
  const asks: { k: string; res: (v: any) => void }[] = [];
  const ask = (k: string) => new Promise<any>(res => asks.push({ k, res }));
  const land = (k: string, v: any) =>
    asks
      .splice(
        asks.findIndex(a => a.k === k),
        1
      )[0]
      .res(v);

  const a = { id: 1 };
  const b = { id: 2 };
  const c = { id: 3 };
  const d = { id: 4 };
  let screen: any = [];
  const view = () => (typeof screen === "string" ? screen : screen.map((it: any) => it.text));
  let gate!: () => void;
  let holdMove!: () => void;
  let guessTail!: () => void;
  let guessHead!: () => void;
  let dispose!: () => void;

  createRoot(dis => {
    dispose = dis;
    const [truth, setTruth] = createSignal<Item[]>(async () => await ask("list"));
    const [list, guess] = createOptimistic(() => truth());
    const [blocker, setBlocker] = createSignal(false);

    // Held transaction appends `b` (creating a held row for `b`) and stalls on blocker.
    holdMove = action(function* () {
      guess(rs => rs.filter(x => x.id !== 1));
      yield ask("hold");
      setTruth([b]);
      setBlocker(true);
    });
    gate = action(function* () {
      yield ask("gate");
      setTruth([b]);
    });
    guessTail = action(function* () {
      guess(() => [b, c]);
      yield ask("tail");
      setTruth(rs => [...rs, c]);
    });
    guessHead = action(function* () {
      guess(() => [d, b]);
      yield ask("head");
      setTruth(rs => [d, ...rs]);
    });

    const mapped = setupRowText(() => (blocker() ? [...list()] : list()));
    const boundary = createLoadingBoundary(mapped, () => "L");
    createRenderEffect(boundary, v => void (screen = v));
  });

  gate();
  await settle();
  land("list", [a]);
  await settle();
  expect(view()).toEqual(["1"]);

  // Open a hold that creates row `b` in T1 while `gate` keeps T1 open.
  holdMove();
  await settle();
  land("hold", true);
  await settle();

  // Prefix case: `b` matches prefix index 0 when lane sets `[b, c]`.
  guessTail();
  await settle();
  expect(view()).toEqual(["2", "3"]);

  // Suffix case: `b` matches suffix when lane sets `[d, b]`.
  guessHead();
  await settle();
  expect(view()).toEqual(["4", "2"]);

  land("gate", true);
  await settle();
  land("tail", true);
  await settle();
  land("head", true);
  await settle();
  expect(view()).toEqual(["4", "2", "3"]);
  dispose();
});
