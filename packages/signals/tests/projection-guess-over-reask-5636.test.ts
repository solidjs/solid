// #5636: a projection over a guess shows it as the memos beside it do, also
// when an answer held beneath left some of its leaves staged at the guess's
// own values (F-6, F-1).
import { expect, test } from "vitest";
import {
  action,
  createMemo,
  createOptimistic,
  createProjection,
  createRenderEffect,
  createRoot,
  createStore,
  flush,
  refresh
} from "../src/index.js";

const tick = async () => {
  for (let i = 0; i < 6; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

type Row = { id: number };
const forms: Record<string, (list: () => number[]) => () => string> = {
  "a projection that returns rows": list => {
    const rows = createProjection(() => list().map(id => ({ id })), [] as Row[], { key: "id" });
    return () => rows.map(r => r.id).join();
  },
  "a derived store that returns rows": list => {
    const [rows] = createStore(() => list().map(id => ({ id })), [] as Row[], { key: "id" });
    return () => rows.map(r => r.id).join();
  },
  "a projection that returns a record": list => {
    const rec = createProjection(
      () => ({ size: list().length, ids: list().join() }),
      { size: 0, ids: "" },
      {}
    );
    return () => (rec.size === rec.ids.split(",").length ? rec.ids : `${rec.size}:${rec.ids}`);
  },
  "a projection that writes its draft": list => {
    const rec = createProjection(
      (d: { size: number; ids: string }) => {
        d.size = list().length;
        d.ids = list().join();
      },
      { size: 0, ids: "" }
    );
    return () => (rec.size === rec.ids.split(",").length ? rec.ids : `${rec.size}:${rec.ids}`);
  }
};

for (const [name, form] of Object.entries(forms))
  test(`${name} shows a guess on the optimistic value it reads`, async () => {
    const waits: Record<string, (v?: unknown) => void> = {};
    const ask = (k: string) =>
      new Promise<any>(r => {
        waits[k] = r;
      });
    const land = async (k: string, v?: number[]) => {
      waits[k](v);
      await tick();
    };
    let edit!: (name: string, f: (l: number[]) => number[]) => unknown;
    const seen: { list?: string; rows?: string } = {};
    createRoot(() => {
      const answer = createMemo<number[]>(() => ask("list"));
      const truth = createMemo(() => answer());
      const [list, setList] = createOptimistic<number[]>(() => truth());
      const rows = form(list);
      createRenderEffect(
        () => list().join(),
        v => {
          seen.list = v;
        }
      );
      createRenderEffect(rows, v => {
        seen.rows = v;
      });
      edit = action(function* (key: string, f: (l: number[]) => number[]) {
        setList(f as any);
        yield ask(key);
        refresh(answer);
      });
    });
    await tick();
    await land("list", [3, 4]);

    edit("move", l => [l[1], l[0]]);
    await tick();
    await land("move");
    edit("remove", l => l.filter(id => id !== 3));
    await tick();
    await land("list", [4, 3]);
    expect(seen).toEqual({ list: "4", rows: "4" });

    edit("add", l => [...l, 2]);
    await tick();
    expect(seen).toEqual({ list: "4,2", rows: "4,2" });

    await land("remove");
    await land("list", [4]);
    await land("add");
    await land("list", [4, 2]);
    expect(seen).toEqual({ list: "4,2", rows: "4,2" });
  });
