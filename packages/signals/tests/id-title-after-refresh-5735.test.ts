// #5735: an id and the title found with it switch together, also right after an
// action that refreshed another list (F-1).
import { expect, test } from "vitest";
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
    await new Promise(r => setTimeout(r));
    flush();
  }
};

test("an id and the title found with it switch together", async () => {
  type Row = { id: number; title: string; n: number };
  const waits: Record<string, ((v?: any) => void)[]> = {};
  const ask = (k: string) =>
    new Promise<any>(r => {
      (waits[k] ??= []).push(r);
    });
  const land = async (k: string, v?: any) => {
    for (const r of waits[k].splice(0)) r(v);
    await tick();
  };
  let select!: (id: number) => void, bump!: () => void;
  const seen: any = {};
  createRoot(() => {
    const [todo] = createOptimisticStore<Row[]>(() => ask("todo"), []);
    const [done, setDone] = createOptimisticStore<Row[]>(() => ask("done"), []);
    const [selected, setSelected] = createSignal(5);
    select = setSelected;
    bump = action(function* () {
      setDone(l => l.map(r => (r.id === 5 ? { ...r, n: 1 } : r)));
      refresh(todo);
    });
    createRenderEffect(
      () => selected(),
      v => {
        seen.id = v;
      }
    );
    createRenderEffect(
      () => {
        const id = selected();
        return [...todo, ...done].find(r => r.id === id)?.title;
      },
      v => {
        seen.title = v;
      }
    );
    createRenderEffect(
      () => [...todo, ...done].map(r => r.n).join(),
      v => {
        seen.n = v;
      }
    );
  });
  await tick();
  await land("todo", [{ id: 1, title: "A", n: 0 }]);
  await land("done", [
    { id: 5, title: "E", n: 0 },
    { id: 3, title: "C", n: 0 }
  ]);
  expect(seen).toEqual({ id: 5, title: "E", n: "0,0,0" });
  bump();
  await tick(); // a guess on card 5; todo is asked again
  expect(seen).toEqual({ id: 5, title: "E", n: "0,1,0" });
  select(3);
  await tick();
  expect([
    { id: 5, title: "E" },
    { id: 3, title: "C" }
  ]).toContainEqual({ id: seen.id, title: seen.title });
  await land("todo", [{ id: 1, title: "A", n: 0 }]);
  expect(seen).toEqual({ id: 3, title: "C", n: "0,0,0" });
});
