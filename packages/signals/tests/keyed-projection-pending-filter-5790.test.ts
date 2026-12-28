import { expect, test } from "vitest";
import {
  action,
  createOptimisticStore,
  createProjection,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  refresh
} from "../src/index.js";

type Row = { id: number; closing?: boolean };
const rows = (ids: number[]) => ids.map(id => ({ id }));

async function settle() {
  for (let i = 0; i < 8; i++) await Promise.resolve();
  flush();
}

for (const reversed of [false, true])
  test(`a keyed projection keeps a later close during a refresh (reversed: ${reversed})`, async () => {
    const initial = Promise.withResolvers<Row[]>();
    const first = Promise.withResolvers<Row[]>();
    const second = Promise.withResolvers<Row[]>();
    const answers = [initial, first, second];
    const seen = { direct: [] as number[], projected: [] as number[] };
    const { close, dispose } = createRoot(dispose => {
      const [answer] = createSignal<Row[]>(() => answers.shift()!.promise);
      const [list, setList] = createOptimisticStore<Row[]>(() => answer(), [], { key: "id" });
      const close = action(function* (id: number, save: Promise<void>) {
        setList(draft => {
          draft.find(row => row.id === id)!.closing = true;
        });
        yield save;
        refresh(answer);
      });
      const open = () => list.filter(row => !row.closing);
      const projected = createProjection(open, [], { key: "id" });
      const id = (row: Row) => row.id;
      createRenderEffect(
        () => open().map(id),
        v => void (seen.direct = v)
      );
      createRenderEffect(
        () => projected.map(id),
        v => void (seen.projected = v)
      );
      return { close, dispose };
    });

    try {
      initial.resolve(rows([1, 2, 3, 4, 5]));
      await settle();
      const a = Promise.withResolvers<void>();
      const b = Promise.withResolvers<void>();
      const doneA = close(2, a.promise);
      await settle();
      expect(seen).toEqual({ direct: [1, 3, 4, 5], projected: [1, 3, 4, 5] });
      a.resolve();
      await settle();
      const doneB = close(5, b.promise);
      await settle();
      expect(seen).toEqual({ direct: [1, 3, 4], projected: [1, 3, 4] });

      first.resolve(rows(reversed ? [5, 4, 3, 1] : [1, 3, 4, 5]));
      await settle();
      expect(seen).toEqual({ direct: [1, 3, 4], projected: [1, 3, 4] });

      b.resolve();
      await settle();
      const ids = reversed ? [4, 3, 1] : [1, 3, 4];
      second.resolve(rows(ids));
      await Promise.all([doneA, doneB]);
      flush();
      expect(seen).toEqual({ direct: ids, projected: ids });
    } finally {
      dispose();
    }
  });

// The answer still has the row open, so the guess is wrong and its close holds the
// answer. Until then a later guess shows beside the list on screen (F-1, F-6).
test("a keyed projection keeps the list on screen when a held answer ends a guess", async () => {
  const answers = [
    [{ id: 1 }, { id: 2 }, { id: 3 }],
    [
      { id: 1, closing: false },
      { id: 2, closing: false },
      { id: 3, closing: false }
    ]
  ];
  const waits: (() => void)[] = [];
  const seen = { direct: "", projected: "" };
  const { edit, again, dispose } = createRoot(dispose => {
    const [answer] = createSignal<any[]>(
      () => new Promise(r => waits.push(() => r(answers.shift()!)))
    );
    const [list, setList] = createOptimisticStore<any[]>(() => answer(), [], { key: "id" });
    const edit = action(function* (id: number, change: object) {
      setList(draft => {
        Object.assign(draft.find(row => row.id === id)!, change);
      });
      yield new Promise(() => {});
    });
    const open = () => list.filter(row => !row.closing);
    const projected = createProjection(open, [], { key: "id" });
    const names = (rows: any[]) => rows.map(row => row.id + (row.name ?? "")).join();
    createRenderEffect(
      () => names(open()),
      v => void (seen.direct = v)
    );
    createRenderEffect(
      () => names(projected),
      v => void (seen.projected = v)
    );
    return { edit, again: () => refresh(answer), dispose };
  });
  await settle();
  waits.shift()!();
  await settle();
  again();
  await settle();
  edit(2, { closing: true });
  await settle();
  expect(seen).toEqual({ direct: "1,3", projected: "1,3" });
  waits.shift()!();
  await settle();
  edit(1, { name: "a" });
  await settle();
  expect(seen).toEqual({ direct: "1a,3", projected: "1a,3" });
  dispose();
});
