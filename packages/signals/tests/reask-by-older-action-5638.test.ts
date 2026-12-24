// #5638: a `refresh()` by an action that started before the guess's asks the
// same question again, after the guess's own action asked it: its answer is no
// older than the guess, so the added row and the server's never show together
// (D-34 provenance, F-1).
import { expect, test } from "vitest";
import {
  action,
  createMemo,
  createOptimistic,
  createOptimisticStore,
  createRenderEffect,
  createRoot,
  flush,
  refresh
} from "../src/index.js";

type Row = { id: number };

const tick = async () => {
  for (let i = 0; i < 6; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

async function setup(kind: "a store" | "a signal over a memo", first: "save" | "add") {
  const waits: Record<string, ((v?: unknown) => void)[]> = {};
  const ask = (k: string) =>
    new Promise<any>(r => {
      (waits[k] ??= []).push(r);
    });
  const land = async (k: string, v?: number[]) => {
    const rs = waits[k];
    delete waits[k];
    for (const r of rs) r(v?.map(id => ({ id })));
    await tick();
  };
  let add!: () => unknown;
  let save!: () => unknown;
  const screens: string[] = [];
  createRoot(() => {
    const list = (name: string) => {
      if (kind === "a store") {
        const [store, set] = createOptimisticStore<Row[]>(() => ask(name), [], { key: "id" });
        return [() => store, set, store] as const;
      }
      const memo = createMemo<Row[]>(() => ask(name));
      const [value, set] = createOptimistic<Row[]>(() => memo());
      return [value, set, memo] as const;
    };
    const [todo, setTodo, todoSource] = list("todo");
    const [done, , doneSource] = list("done");
    createRenderEffect(
      () =>
        todo()
          .map(r => r.id)
          .join(),
      v => {
        screens.push(v);
      }
    );
    createRenderEffect(
      () => done().length,
      () => {}
    );
    add = action(function* () {
      (setTodo as any)((l: Row[]) => [...l, { id: -1 }]);
      yield ask("add");
      refresh(todoSource);
    });
    save = action(function* () {
      yield ask("save");
      refresh(todoSource);
      refresh(doneSource);
    });
  });
  await tick();
  await land("todo", [1]);
  await land("done", [5]);
  for (const name of first === "save" ? [save, add] : [add, save]) {
    void name();
    await tick();
  }
  expect(screens.at(-1)).toBe("1,-1");
  return { land, screens };
}

for (const kind of ["a store", "a signal over a memo"] as const)
  for (const first of ["save", "add"] as const) {
    test(`${kind}, ${first} first: asked again while the guess's own ask is out`, async () => {
      const { land, screens } = await setup(kind, first);
      await land("add");
      await land("save");
      await land("todo", [1, 10]);
      await land("done", [5]);
      expect(screens.at(-1)).toBe("1,10");
      expect(screens).not.toContain("1,-1,10");
    });

    test(`${kind}, ${first} first: asked again before the add is accepted`, async () => {
      const { land, screens } = await setup(kind, first);
      await land("save");
      await land("todo", [1]);
      expect(screens.at(-1)).toBe("1,-1");
      await land("add");
      await land("todo", [1, 10]);
      await land("done", [5]);
      expect(screens.at(-1)).toBe("1,10");
      expect(screens).not.toContain("1,-1,10");
    });
  }
