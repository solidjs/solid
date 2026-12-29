// #5621: a memo over an async memo and a guess. A new question is out, so
// `isPending` of the memo is true; a guess that re-runs the memo does not
// answer that question (D-23: true while a new question about it has no
// committed answer; a guess is verdict-inert).
import { expect, test } from "vitest";
import {
  action,
  createMemo,
  createOptimistic,
  createOptimisticStore,
  createProjection,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  isPending
} from "../src/index.js";

const tick = async () => {
  for (let i = 0; i < 6; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

type Row = { id: number };
type Ids = () => number[];
type Sources = { issues: () => Row[]; closed: () => number };
const open = (p: Sources) => createMemo(() => p.issues().filter(r => r.id !== p.closed()));
const shapes: Record<string, (p: Sources) => Ids> = {
  "a memo": p => {
    const rows = open(p);
    return () => rows().map(r => r.id);
  },
  "a memo of the memo": p => {
    const rows = open(p);
    const ids = createMemo(() => rows().map(r => r.id));
    return ids;
  },
  "a memo that reads the guess first": p => {
    const rows = createMemo(() => {
      const closed = p.closed();
      return p.issues().filter(r => r.id !== closed);
    });
    return () => rows().map(r => r.id);
  },
  "a projection of the memo": p => {
    const rows = open(p);
    const list = createProjection<Row[]>(() => rows(), [], { key: "id" });
    return () => list.map(r => r.id);
  },
  "an optimistic store over the memo": p => {
    const rows = open(p);
    const [list] = createOptimisticStore<Row[]>(() => rows(), [], { key: "id" });
    return () => list.map(r => r.id);
  }
};

const rows = (...ids: number[]) => ids.map(id => ({ id }));

function setup(shape: (p: Sources) => Ids) {
  const waits: Record<string, (v?: any) => void> = {};
  const ask = (k: string) => new Promise<any>(r => (waits[k] = r));
  const seen = { list: "", pending: false };
  let api!: { filter: (v: string) => void; close: (id: number) => unknown };
  const dispose = createRoot(dispose => {
    const [filter, setFilter] = createSignal("open");
    const [closed, setClosed] = createOptimistic(0);
    const issues = createMemo<Row[]>(() => ask(filter()));
    const ids = shape({ issues, closed });
    createRenderEffect(
      () => ids().join(" "),
      v => void (seen.list = v)
    );
    createRenderEffect(
      () => isPending(ids),
      v => void (seen.pending = v)
    );
    api = {
      filter: setFilter,
      close: action(function* (id: number) {
        setClosed(id);
        yield ask("close");
      })
    };
    return dispose;
  });
  return {
    seen,
    dispose,
    filter: (v: string) => (api.filter(v), tick()),
    close: (id: number) => (void api.close(id), tick()),
    land: (k: string, v?: any) => (waits[k](v), tick())
  };
}

for (const name of Object.keys(shapes)) {
  const start = async () => {
    const t = setup(shapes[name]);
    await tick();
    await t.land("open", rows(1, 3, 4));
    expect(t.seen).toEqual({ list: "1 3 4", pending: false });
    return t;
  };

  test(`${name}: a guess alone is not pending`, async () => {
    const t = await start();
    await t.close(3);
    expect(t.seen).toEqual({ list: "1 4", pending: false });
    await t.land("close");
    expect(t.seen).toEqual({ list: "1 3 4", pending: false });
    t.dispose();
  });

  for (const first of ["the answer", "the action"])
    test(`${name}: stays pending under a guess, ${first} lands first`, async () => {
      const t = await start();
      await t.filter("closed");
      expect(t.seen).toEqual({ list: "1 3 4", pending: true });
      await t.close(3);
      expect(t.seen).toEqual({ list: "1 4", pending: true });
      if (first === "the action") {
        await t.land("close");
        expect(t.seen.pending).toBe(true);
        await t.land("closed", rows(3, 7));
      } else {
        await t.land("closed", rows(3, 7));
        expect(t.seen).toEqual({ list: "7", pending: false });
        await t.land("close");
      }
      expect(t.seen).toEqual({ list: "3 7", pending: false });
      t.dispose();
    });

  test(`${name}: an equal answer ends it`, async () => {
    const t = await start();
    await t.filter("closed");
    await t.close(3);
    await t.land("closed", rows(1, 3, 4));
    expect(t.seen).toEqual({ list: "1 4", pending: false });
    t.dispose();
  });

  test(`${name}: a question asked while the guess is out`, async () => {
    const t = await start();
    await t.close(3);
    await t.filter("closed");
    expect(t.seen).toEqual({ list: "1 4", pending: true });
    await t.land("closed", rows(3, 7));
    expect(t.seen).toEqual({ list: "7", pending: false });
    t.dispose();
  });
}
