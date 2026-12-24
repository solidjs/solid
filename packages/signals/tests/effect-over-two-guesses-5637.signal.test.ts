// From claude/project-thread-pa6tia-combined (40947eeb), without its fixes: signals only.
// #5637: an effect that reads the truth beneath one guess and then another
// guess shows the screen, as a memo of the same rows does (F-1, D-34).
import { expect, test } from "vitest";
import {
  action,
  createEffect,
  createMemo,
  createOptimistic,
  createRenderEffect,
  createRoot,
  flush,
  refresh
} from "../src/index.js";

type Row = { id: number; who: string };

const tick = async () => {
  for (let i = 0; i < 6; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

const readers: Record<string, (list: Row[]) => string> = {
  "in list order": list => list.map(r => r.id + r.who).join(),
  "from the last row": list =>
    [...list]
      .reverse()
      .map(r => r.id + r.who)
      .reverse()
      .join(),
  "the changed row first": list =>
    [list.find(r => r.id === 3)!.who, list.map(r => r.id + r.who).join()][1]
};

for (const [order, read] of Object.entries(readers))
  test(`an effect reading rows ${order} sees the list on screen`, async () => {
    const waits: Record<string, (v?: unknown) => void> = {};
    const ask = (k: string) =>
      new Promise<any>(r => {
        waits[k] = r;
      });
    const land = async (k: string, v?: unknown) => {
      waits[k](v);
      await tick();
    };
    const rows = (who = "-") => [
      { id: 1, who: "-" },
      { id: 3, who },
      { id: 4, who: "-" }
    ];
    let edit!: (name: string, f: (l: Row[]) => Row[]) => unknown;
    const seen: Record<string, string> = {};
    const all = (v: string) => ({ effect: v, render: v, memo: v });
    createRoot(() => {
      const [list, setList] = createOptimistic<Row[]>(() => ask("list"));
      const memo = createMemo(() => (list().length ? read(list()) : ""));
      createEffect(
        () => (list().length ? read(list()) : ""),
        v => {
          seen.effect = v;
        }
      );
      createRenderEffect(
        () => (list().length ? read(list()) : ""),
        v => {
          seen.render = v;
        }
      );
      createEffect(memo, v => {
        seen.memo = v;
      });
      edit = action(function* (name: string, f: (l: Row[]) => Row[]) {
        setList(f);
        yield ask(name);
        refresh(list);
      });
    });
    await tick();
    await land("list", rows());

    edit("close", l => l.filter(r => r.id !== 1));
    await tick();
    edit("assign", l => l.map(r => (r.id === 3 ? { ...r, who: "bob" } : r)));
    await tick();
    expect(seen).toEqual(all("3bob,4-"));

    // Accepted: the list is asked again while "close" is still out.
    await land("assign");
    await land("list", rows("bob"));
    expect(seen).toEqual(all("3bob,4-"));

    await land("close");
    await land("list", rows("bob").slice(1));
    expect(seen).toEqual(all("3bob,4-"));
  });
