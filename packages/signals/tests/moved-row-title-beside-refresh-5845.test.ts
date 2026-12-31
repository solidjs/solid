import { expect, test } from "vitest";
import {
  action,
  createMemo,
  createOptimisticStore,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  mapArray,
  refresh
} from "../src/index.js";

const tick = async () => {
  for (let i = 0; i < 6; i++) {
    await new Promise(r => setTimeout(r));
    flush();
  }
};

test("a row moved by a guess keeps its own title in the detail that finds it", async () => {
  const waits: Record<string, ((v: any) => void)[]> = {};
  const ask = (k: string) => new Promise<any>(r => (waits[k] ??= []).push(r));
  const land = async (k: string, v: any) => {
    for (const r of waits[k].splice(0)) r(v);
    await tick();
  };
  const cards = () => [
    { id: 1, title: "Write" },
    { id: 2, title: "Fix" }
  ];
  let reask!: () => void;
  let move!: () => Promise<void>;
  const titles: unknown[] = [];

  createRoot(() => {
    const [answer] = createSignal<any[]>(() => ask("todo"), { loadingValue: [] });
    const [todo, setTodo] = createOptimisticStore<any[]>(() => answer(), [], { key: "id" });
    const [doing, setDoing] = createOptimisticStore<any[]>(() => [{ id: 3, title: "Review" }], [], {
      key: "id"
    });
    const [items] = createSignal<any>(() => ask("items"), { loadingValue: "" });
    const at = (rows: any[]) => rows.findIndex(r => r.id === 1);
    const column = createMemo(() => (at(todo) >= 0 ? todo : doing));
    const index = createMemo(() => at(column()));

    const rows = mapArray(
      () => todo,
      (r: any) => {
        createRenderEffect(
          () => r.title,
          () => {}
        );
        return r;
      }
    );
    createRenderEffect(rows, () => {});
    const open = createMemo(() => index() >= 0, { sync: true } as any);
    const detail = createMemo(() => {
      if (!open()) return;
      createRenderEffect(
        () => column()[index()]?.title,
        v => void titles.push(v)
      );
      createRenderEffect(items, () => {});
      return {};
    });
    createRenderEffect(detail, () => {});

    reask = () => {
      refresh(items);
      refresh(answer);
    };
    move = action(function* () {
      const row = { ...todo[0] };
      setTodo(l => l.filter(r => r.id !== 1));
      setDoing(l => [...l, row]);
      yield new Promise(() => {});
    });
  });
  flush();
  await tick();
  await land("todo", cards());
  await land("items", "1 of 2");
  expect(titles.at(-1)).toBe("Write");

  reask();
  await tick();
  await land("todo", cards()); // the items are still on their way
  move();
  await tick();
  expect(titles.at(-1)).toBe("Write");
});
