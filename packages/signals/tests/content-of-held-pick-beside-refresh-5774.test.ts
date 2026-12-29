import { afterEach, expect, test } from "vitest";
import {
  action,
  createMemo,
  createOptimisticStore,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  refresh
} from "../src/index.js";

// Content a held selection opens stays with the selection when a guess changes a
// list it reads, also while that list is only being asked for again (F-7, F-1).

let dispose = () => {};
afterEach(() => dispose());

const tick = async () => {
  for (let i = 0; i < 5; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

for (const through of ["read directly", "read through a memo"])
  for (const change of ["add", "remove"])
    for (const reload of [true, false])
      test(`${change} a row, ${through}${reload ? ", beside a refresh" : ""}`, async () => {
        const waits: Record<string, ((v?: any) => void)[]> = {};
        const ask = (k: string) => new Promise<any>(r => (waits[k] ??= []).push(r));
        const land = async (k: string, v?: unknown) => {
          for (const r of waits[k]?.splice(0) ?? []) r(v);
          await tick();
        };
        const saved = [{ id: 4 }, { id: 5 }];
        const seen: Record<string, unknown> = {};
        let select!: (id: number) => void, again!: () => void, edit!: () => void;
        createRoot(d => {
          dispose = d;
          const [rows, setRows] = createOptimisticStore<{ id: number }[]>(() => ask("rows"), []);
          const [selected, setSelected] = createSignal(0);
          const items = createMemo<string>(() => (selected() ? ask("items") : "none"));
          select = setSelected;
          again = () => refresh(rows);
          edit = action(function* () {
            setRows(l => (change === "add" ? [...l, { id: 9 }] : l.filter(r => r.id !== 5)));
            yield ask("save");
          });
          createRenderEffect(items, v => void (seen.items = v));
          createRenderEffect(selected, v => void (seen.selected = v));
          createRenderEffect(
            () => rows.map(r => r.id).join(),
            v => void (seen.rows = v)
          );
          const open = createMemo(() => selected() !== 0);
          createRenderEffect(
            () => {
              if (!open()) return "closed";
              const has = () => rows.some(r => r.id === selected());
              const known = through === "read directly" ? has : createMemo(has);
              createRenderEffect(
                () => (known() ? "card " + selected() : "no such card"),
                v => void (seen.detail = v),
                { schedule: true }
              );
            },
            v => void (v && (seen.detail = v))
          );
        });
        await tick();
        await land("rows", saved);
        select(4);
        await tick();
        if (reload) again();
        await tick();
        const held = { items: "none", selected: 0, detail: "closed" };
        expect(seen).toEqual({ ...held, rows: "4,5" });
        edit();
        await tick();
        const rows = change === "add" ? "4,5,9" : "4";
        expect(seen).toEqual({ ...held, rows });
        await land("items", "items 4");
        await land("rows", saved);
        await land("save");
        expect(seen).toEqual({ items: "items 4", selected: 4, detail: "card 4", rows: "4,5" });
      });
