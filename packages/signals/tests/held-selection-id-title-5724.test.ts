// #5724: linked lanes are one reveal unit. While one of them waits on a held
// selection, a reader of the others that read that selection waits too, so the
// title does not switch ahead of the id beside it (F-1, F-7, D-34 ¶3).
import { test, expect } from "vitest";
import {
  action,
  createOptimisticStore,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  refresh
} from "../src/index.js";
const tick = async () => {
  for (let i = 0; i < 6; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

test("an id and the title read through it switch together", async () => {
  type Row = { id: number; title: string; total: number };
  const waits: Record<string, ((v?: any) => void)[]> = {};
  const ask = (k: string) =>
    new Promise<any>(r => {
      (waits[k] ??= []).push(r);
    });
  const land = async (k: string, v?: any) => {
    for (const r of waits[k].splice(0)) r(v);
    await tick();
  };
  let select: any, addItem: any, rename: any, add: any;
  const seen: any = {};
  createRoot(() => {
    const [todo, setTodo] = createOptimisticStore<Row[]>(() => ask("todo"), []);
    const [done, setDone] = createOptimisticStore<Row[]>(() => ask("done"), []);
    const [selected, setSelected] = createSignal(0);
    select = setSelected;
    const [items, setItems] = createOptimisticStore<number[]>(
      () => (selected() ? ask("items" + selected()) : []),
      []
    );
    const patch = (change: Partial<Row>) =>
      setDone(rows => rows.map(r => (r.id === 5 ? { ...r, ...change } : r)));
    addItem = action(function* () {
      setItems(l => [...l, 9]);
      patch({ total: 4 });
      yield ask("addItem");
      refresh(done);
      refresh(items);
    });
    rename = action(function* () {
      patch({ title: "B" });
      refresh(todo);
    });
    add = action(function* () {
      setTodo(rows => [...rows, { id: -1, title: "New", total: 0 }]);
      yield ask("add");
    });
    const title = () => {
      const id = selected();
      return [...todo, ...done].find(r => r.id === id)?.title;
    };
    createRenderEffect(
      () => done.map(r => r.title + r.total).join(),
      v => {
        seen.done = v;
      }
    );
    createRenderEffect(
      () => selected(),
      v => {
        seen.id = v;
      }
    );
    createRenderEffect(
      () => title(),
      v => {
        seen.title = v;
      }
    );
  });
  await tick();
  await land("done", [
    { id: 5, title: "E", total: 3 },
    { id: 3, title: "C", total: 1 }
  ]);
  await land("todo", [{ id: 1, title: "A", total: 2 }]);
  select(5);
  await tick(); // items5 is never answered
  expect(seen).toEqual({ done: "E3,C1", id: 5, title: "E" });
  addItem();
  await tick();
  await land("addItem"); // accepted: done and items5 are asked again
  rename();
  await tick();
  add();
  await tick();
  select(3);
  await tick();
  await land("items3", [1]);
  expect(seen).toEqual({ done: "B4,C1", id: 5, title: "B" }); // the switch is held
  await land("todo", [{ id: 1, title: "A", total: 2 }]);
  expect({ id: seen.id, title: seen.title }).toEqual({ id: 5, title: "B" });

  await land("add");
  await land("done", [
    { id: 5, title: "B", total: 4 },
    { id: 3, title: "C", total: 1 }
  ]);
  for (const k in waits)
    await land(
      k,
      k === "todo"
        ? [{ id: 1, title: "A", total: 2 }]
        : k === "done"
          ? [
              { id: 5, title: "B", total: 4 },
              { id: 3, title: "C", total: 1 }
            ]
          : [1]
    );
  expect(seen).toEqual({ done: "B4,C1", id: 3, title: "C" });
});
