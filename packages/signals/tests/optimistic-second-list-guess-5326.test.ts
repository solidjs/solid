/**
 * #5326 (regression from #4906): two whole-list function guesses on a keyed
 * optimistic store, both out. The second guess rewrites row 3 back to the
 * value the truth holds (2 → 1 → 2). Its row echoes the truth's row, and
 * the list write took the truth's row for it (#3672) — the row already
 * shown — so it wrote nothing and the first guess stayed on screen. A row
 * the truth echoes that is the row shown is a rewrite of it under its own
 * key: its fields' guesses (D-33).
 */
import { expect, test } from "vitest";
import {
  action,
  createOptimisticStore,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  mapArray
} from "../src/index.js";

const tick = async () => {
  for (let i = 0; i < 4; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};
type C = { id: number; done: number };

function setup() {
  const asks: { k: string; res: (v?: any) => void }[] = [];
  const ask = (k: string) => new Promise<any>(res => asks.push({ k, res }));
  const answer = (k: string, v?: any) =>
    asks
      .splice(
        asks.findIndex(a => a.k === k),
        1
      )[0]
      .res(v);
  const bump = (rs: C[], id: number, d: number) =>
    rs.map(x => (x.id === id ? { ...x, done: x.done + d } : x));
  const view = { shown: "" };
  let toggle!: (d: number, k: string) => void;
  const dispose = createRoot(d => {
    const [ans] = createSignal<C[] | null>(async () => await ask("list"));
    const [rows, setRows] = createOptimisticStore<C[]>(() => ans() ?? [], [], { key: "id" });
    toggle = action(function* (d: number, k: string) {
      setRows(rs => bump(rs, 3, d));
      yield ask(k);
    });
    const items = mapArray(
      () => rows,
      (r: C) => () => `[${r.id} ${r.done}]`
    );
    createRenderEffect(
      () =>
        items()
          .map(f => f())
          .join(""),
      v => void (view.shown = v)
    );
    return d;
  });
  return { answer, toggle, view, dispose };
}

for (const order of [
  ["t1", "t2"],
  ["t2", "t1"]
]) {
  test(`the second guess shows while both are out; landing ${order.join(" then ")}`, async () => {
    const { answer, toggle, view, dispose } = setup();
    await tick();
    answer("list", [
      { id: 3, done: 2 },
      { id: 4, done: 0 }
    ]);
    await tick();
    expect(view.shown).toBe("[3 2][4 0]");
    toggle(-1, "t1");
    await tick();
    expect(view.shown).toBe("[3 1][4 0]");
    toggle(1, "t2");
    await tick();
    expect(view.shown).toBe("[3 2][4 0]");
    answer(order[0]);
    await tick();
    expect(view.shown).toBe("[3 2][4 0]");
    answer(order[1]);
    await tick();
    // No refetch: the truth was 2 all along.
    expect(view.shown).toBe("[3 2][4 0]");
    dispose();
  });
}

test("a second guess to a value the truth does not hold still shows (control)", async () => {
  const { answer, toggle, view, dispose } = setup();
  await tick();
  answer("list", [
    { id: 3, done: 2 },
    { id: 4, done: 0 }
  ]);
  await tick();
  toggle(-1, "t1");
  await tick();
  toggle(-1, "t2");
  await tick();
  expect(view.shown).toBe("[3 0][4 0]");
  answer("t1");
  answer("t2");
  await tick();
  expect(view.shown).toBe("[3 2][4 0]");
  dispose();
});
