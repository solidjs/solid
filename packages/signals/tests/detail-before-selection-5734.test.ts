// #5734: a list being asked again keeps the change held with it off the screen,
// also after an optimistic update re-ran what shows the list (F-1).
import { expect, test } from "vitest";
import {
  action,
  createLoadingBoundary,
  createMemo,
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

// The title effect reads the lists before the selection, or after it.
test.each([true, false])(
  "a detail does not open before the selection that opens it, lists first: %s",
  async listsFirst => {
    type Row = { id: number; n: number };
    const waits: Record<string, ((v?: any) => void)[]> = {};
    const ask = (k: string) =>
      new Promise<any>(r => {
        (waits[k] ??= []).push(r);
      });
    const land = async (k: string, v?: any) => {
      for (const r of waits[k].splice(0)) r(v);
      await tick();
    };
    const rows = [
      { id: 3, n: 0 },
      { id: 5, n: 0 }
    ];
    let select!: (id: number) => void, reload!: () => void, bump!: () => void;
    const seen: any = {};
    createRoot(() => {
      const [todo] = createOptimisticStore<Row[]>(() => ask("todo"), []);
      const [done, setDone] = createOptimisticStore<Row[]>(() => ask("done"), []);
      const [selected, setSelected] = createSignal(0);
      select = setSelected;
      const items = createMemo<string>(() => (selected() ? ask("items") : "none"));
      reload = () => {
        refresh(todo);
        refresh(done);
      };
      bump = action(function* () {
        setDone(l => l.map(r => (r.id === 3 ? { ...r, n: 1 } : r)));
        yield ask("bump");
      });
      const detail = createMemo(() => {
        // <Show when={selected()}>
        if (!selected()) return () => "closed";
        const body = createMemo(() => {
          // <Show when={the card is in done}>
          if (!done.some(r => r.id === selected())) return () => "none";
          const list = createLoadingBoundary(
            () => items(),
            () => "loading"
          );
          return () => selected() + ": " + list();
        });
        return () => body()();
      });
      createRenderEffect(
        () => selected(),
        v => {
          seen.id = v;
        }
      );
      createRenderEffect(
        () => {
          if (!listsFirst && !selected()) return;
          return [...todo, ...done].find(r => r.id === selected())?.n;
        },
        () => {}
      );
      createRenderEffect(
        () => detail()(),
        v => {
          seen.detail = v;
        }
      );
      createRenderEffect(
        () => [...todo, ...done].map(r => r.id + "/" + r.n).join(),
        v => {
          seen.rows = v;
        }
      );
    });
    await tick();
    await land("todo", []);
    await land("done", rows);
    reload();
    await tick();
    await land("done", rows); // todo is still out
    select(5);
    await tick();
    expect(seen).toEqual({ id: 0, detail: "closed", rows: "3/0,5/0" }); // held
    bump();
    await tick(); // a guess on card 3
    expect(seen).toEqual({ id: 0, detail: "closed", rows: "3/1,5/0" });
    await land("items", "items of 5");
    expect([
      { id: 0, detail: "closed" },
      { id: 5, detail: "5: items of 5" }
    ]).toContainEqual({ id: seen.id, detail: seen.detail });
    await land("todo", []);
    expect({ id: seen.id, detail: seen.detail }).toEqual({ id: 5, detail: "5: items of 5" });
  }
);
