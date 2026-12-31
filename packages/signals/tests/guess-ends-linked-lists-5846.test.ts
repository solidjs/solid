import { expect, test } from "vitest";
import {
  action,
  createErrorBoundary,
  createMemo,
  createOptimisticStore,
  createProjection,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  refresh
} from "../src/index.js";

const tick = async () => {
  for (let i = 0; i < 6; i++) {
    await new Promise(r => setTimeout(r));
    flush();
  }
};

test("guessed edits go away once everything has answered", async () => {
  const server: Record<string, any> = {
    todo: [
      { id: 1, n: 0 },
      { id: 2, n: 0 }
    ],
    doing: [
      { id: 3, n: 0 },
      { id: 4, n: 0 }
    ],
    items: [{ id: 21, n: 0 }]
  };
  const waits: [string, (v: any) => void][] = [];
  const ask = (k: string) => new Promise<any>(r => waits.push([k, r]));
  const land = async (i: number) => {
    const [[k, r]] = waits.splice(i, 1);
    r(structuredClone(server[k]));
    await tick();
  };
  const shown: Record<string, string> = {};
  const steps: Record<string, () => void> = {};

  createRoot(() => {
    const [selected, setSelected] = createSignal<number | null>(null);
    const [todoAnswer] = createSignal<any>(() => ask("todo"), { loadingValue: [] });
    const [doingAnswer] = createSignal<any>(() => ask("doing"), { loadingValue: [] });
    const [itemsAnswer] = createSignal<any>(() => (selected() === null ? [] : ask("items")));
    const [todo, setTodo] = createOptimisticStore<any[]>(() => todoAnswer(), [], { key: "id" });
    const [doing, setDoing] = createOptimisticStore<any[]>(() => doingAnswer(), [], { key: "id" });
    const [items, setItems] = createOptimisticStore<any[]>(() => itemsAnswer(), [], { key: "id" });

    const save = (name: string, guess: () => void, ...again: any[]) => {
      const run = action(function* () {
        guess();
        yield ask(name);
        for (const a of again) refresh(a);
      });
      steps[name] = () => void run();
    };
    steps.select = () => setSelected(2);
    save("add an item", () => setItems(l => [...l, { id: "new", n: 0 }]), todoAnswer, doingAnswer);
    save("edit the item and card 4", () => {
      setItems(l => {
        l[0].n++;
      });
      setDoing(l => {
        l[1].n++;
      });
    });
    save("move card 4 to todo", () => {
      const card = { ...doing[1] };
      setDoing(l => l.filter(r => r.id !== 4));
      setTodo(l => [...l, card]);
    });
    save(
      "move card 4 back",
      () => {
        const card = { ...todo[2] };
        setTodo(l => l.filter(r => r.id !== 4));
        setDoing(l => [...l, card]);
      },
      todoAnswer
    );
    save("edit card 1", () =>
      setTodo(l => {
        l[0].n++;
      })
    );
    save(
      "edit card 2",
      () =>
        setTodo(l => {
          l[1].n++;
        }),
      doingAnswer
    );

    const show = (name: string, list: any[], open = () => true) =>
      createRenderEffect(
        createErrorBoundary(
          () => (open() ? list.map(r => `${r.id}/${r.n}`).join() : "closed"),
          () => "error"
        ) as any,
        (v: any) => void (shown[name] = v)
      );
    const copy = createProjection<any[]>(() => doing.map(r => r), [], { key: "id" });
    show("todo", todo);
    show("doing", copy);
    // Which column holds the selected card.
    createMemo(() =>
      todo.some(r => r.id === selected())
        ? "todo"
        : doing.some(r => r.id === selected())
          ? "doing"
          : null
    );
    show("items", items, () => selected() !== null);
  });
  flush();
  await tick();
  while (waits.length) await land(0);
  const start = async (name: string) => {
    steps[name]();
    await tick();
  };

  await start("select");
  await start("add an item");
  await start("edit the item and card 4");
  await land(1); // the item is added, both lists are asked again
  await start("move card 4 to todo");
  await start("move card 4 back");
  await land(0); // the items
  await start("edit card 1");
  await start("edit card 2");
  while (waits.length) await land(0); // the rest, in the order it was asked

  expect(shown).toEqual({ todo: "1/0,2/0", doing: "3/0,4/0", items: "21/0" }); // todo stays "1/1,2/1"
});
