import { expect, test } from "vitest";
import {
  action,
  createLoadingBoundary,
  createMemo,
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
type Item = { id: number; done: boolean };

// #5860: the shown items follow a guess while a new selection loads (F-6, D-34),
// and the selection still waits for its items (F-1).
const guesses: [string, (l: Item[]) => void, string][] = [
  ["ticking an item", l => void (l[0].done = true), "11x,12"],
  ["adding an item", l => void l.push({ id: 13, done: false }), "11,12,13"],
  ["removing an item", l => void l.splice(1, 1), "11"]
];
for (const where of ["outside", "inside"])
  for (const through of ["an effect", "a memo"])
    for (const [name, change, shown] of guesses)
      test(`${name} shows at once ${where} a <Loading>, read by ${through}`, async () => {
        const answer: Record<number, (items: Item[]) => void> = {};
        let select!: (id: number) => void;
        let guess!: () => Promise<void>;
        let more!: () => Promise<void>;
        const saves: (() => void)[] = [];
        let heading = 0;
        let list = "";
        const dispose = createRoot(d => {
          const [selected, setSelected] = createSignal(1);
          const [loaded] = createSignal<Item[]>(() => {
            const id = selected();
            return new Promise<Item[]>(r => (answer[id] = r));
          });
          const [items, setItems] = createOptimisticStore<Item[]>(() => loaded(), [], {
            key: "id"
          });
          select = id => void setSelected(id);
          guess = action(function* () {
            setItems(change);
            yield new Promise<void>(r => saves.push(r));
          });
          more = action(function* () {
            setItems(l => void l.push({ id: 14, done: false }));
            yield new Promise<void>(r => saves.push(r));
          });
          createRenderEffect(selected, v => void (heading = v));
          const detail = () => {
            const text = () => items.map(i => `${i.id}${i.done ? "x" : ""}`).join();
            createRenderEffect(
              through === "a memo" ? createMemo(text) : text,
              v => void (list = v)
            );
          };
          if (where === "inside")
            createRenderEffect(
              createLoadingBoundary(detail as any, () => "loading") as any,
              () => {}
            );
          else detail();
          return d;
        });
        flush();
        await tick();
        answer[1]([
          { id: 11, done: false },
          { id: 12, done: false }
        ]);
        await tick();
        expect([heading, list]).toEqual([1, "11,12"]);

        select(2);
        await tick();
        void guess();
        await tick();
        expect([heading, list]).toEqual([1, shown]);
        void more();
        await tick();
        expect([heading, list]).toEqual([1, `${shown},14`]);

        answer[2]([{ id: 21, done: false }]);
        await tick();
        for (const save of saves) save();
        await tick();
        expect([heading, list]).toEqual([2, "21"]);
        dispose();
      });
