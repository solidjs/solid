import { expect, test } from "vitest";
import {
  action,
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

test("guesses end once every action and refresh has answered", async () => {
  const waits: Record<string, ((v?: any) => void)[]> = {};
  const ask = (k: string) => new Promise<any>(r => (waits[k] ??= []).push(r));
  const land = async (k: string, v?: any) => {
    for (const r of waits[k].splice(0)) r(v);
    await tick();
  };
  let shown = "";
  let start!: (k: string) => void;
  let refreshAll!: () => void;

  createRoot(() => {
    const [todoAnswer] = createSignal<any[]>(() => ask("todo"), { loadingValue: [] });
    const [doingAnswer] = createSignal<any[]>(() => ask("doing"), { loadingValue: [] });
    const [limit] = createSignal<any>(() => ask("limit"), { loadingValue: 0 });
    const [todo, setTodo] = createOptimisticStore<any[]>(() => todoAnswer(), [], { key: "id" });
    const [doing, setDoing] = createOptimisticStore<any[]>(() => doingAnswer(), [], { key: "id" });

    // Every row in doing also reads the limit.
    const rows = mapArray(
      () => doing,
      row => {
        createRenderEffect(limit, () => {});
        return row;
      }
    );
    createRenderEffect(
      () => rows().length,
      () => {}
    );
    createRenderEffect(
      () => todo.map(r => r.id).join(),
      v => void (shown = v)
    );

    const steps: Record<string, () => void> = {
      enter: () => setDoing(l => [...l, { id: 3 }]),
      add: () => setTodo(l => [...l, { id: "guess" }]),
      leave: () => setDoing(l => l.filter(r => r.id !== 3))
    };
    start = action(function* (k: string) {
      steps[k]();
      yield ask(k);
    });
    refreshAll = () => {
      refresh(todoAnswer);
      refresh(doingAnswer);
      refresh(limit);
    };
  });
  flush();
  await tick();
  await land("todo", [{ id: 1 }]);
  await land("doing", []);
  await land("limit", 3);

  for (const step of [() => start("enter"), refreshAll, () => start("add"), () => start("leave")]) {
    step();
    await tick();
  }
  expect(shown).toBe("1,guess");

  await land("todo", [{ id: 1 }]);
  await land("doing", []);
  await land("limit", 3);
  for (const k of ["enter", "add", "leave"]) await land(k);
  expect(shown).toBe("1"); // stays "1,guess" for good
});
