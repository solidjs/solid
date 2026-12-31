import { expect, test } from "vitest";
import {
  action,
  createLoadingBoundary,
  createOptimisticStore,
  createRenderEffect,
  createRoot,
  createSignal,
  flush
} from "../src/index.js";

const tick = async () => {
  for (let i = 0; i < 6; i++) {
    await new Promise(r => setTimeout(r));
    flush();
  }
};

for (const where of ["outside a <Loading>", "inside a <Loading>"])
  test(`an item toggled while the next selection loads shows at once, ${where}`, async () => {
    let answer!: (items: { id: number; done: boolean }[]) => void;
    let select!: (id: number) => void;
    let toggle!: () => Promise<void>;
    let progress = "";
    let card = "";

    createRoot(() => {
      const [selected, setSelected] = createSignal(1);
      const [loaded] = createSignal<any>(() => (selected(), new Promise(r => (answer = r))));
      const [items, setItems] = createOptimisticStore<any[]>(() => loaded(), [], { key: "id" });
      const [cards, setCards] = createOptimisticStore<any[]>([{ id: 1, done: 0 }]);
      select = id => void setSelected(id);
      toggle = action(function* () {
        setItems(l => {
          l[0].done = true;
        });
        setCards(l => {
          l[0].done = 1;
        });
        yield new Promise(() => {});
      });
      createRenderEffect(
        () => `${cards[0].done} done`,
        v => void (card = v)
      );
      const detail = () =>
        createRenderEffect(
          () => `${items.filter(i => i.done).length} done`,
          v => void (progress = v)
        );
      if (where === "inside a <Loading>")
        createRenderEffect(createLoadingBoundary(detail as any, () => "loading") as any, () => {});
      else detail();
    });
    flush();
    await tick();
    answer([
      { id: 11, done: false },
      { id: 12, done: false }
    ]);
    await tick();
    expect([card, progress]).toEqual(["0 done", "0 done"]);

    select(2); // its items are still on their way, so card 1's items stay on screen
    await tick();
    toggle();
    await tick();
    expect([card, progress]).toEqual(["1 done", "1 done"]);
  });
