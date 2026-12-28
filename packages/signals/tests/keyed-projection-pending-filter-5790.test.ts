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
