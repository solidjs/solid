import {
  createOptimisticStore,
  createProjection,
  createRoot,
  createSignal,
  createStore,
  flush
} from "../src/index.js";

type Row = { id: number };
const seed = () => [{ id: 1 }, { id: 2 }, { id: 3 }];

const stores = {
  createStore: (derive: (draft: Row[]) => void) => createStore(derive, seed())[0],
  createOptimisticStore: (derive: (draft: Row[]) => void) =>
    createOptimisticStore(derive, seed())[0],
  createProjection: (derive: (draft: Row[]) => void) => createProjection(derive, seed())
};

describe("#5526 draft row identity", () => {
  for (const [name, create] of Object.entries(stores)) {
    it(`${name} removes the row found by reference`, () => {
      const [remove, setRemove] = createSignal(false);
      const { rows, dispose } = createRoot(dispose => {
        const rows = create(draft => {
          if (!remove()) return;
          const row = draft.find(todo => todo.id === 1)!;
          draft.splice(draft.indexOf(row), 1);
        });
        return { rows, dispose };
      });

      try {
        expect(rows.map(row => row.id)).toEqual([1, 2, 3]);
        setRemove(true);
        flush();
        expect(rows.map(row => row.id)).toEqual([2, 3]);
      } finally {
        dispose();
      }
    });
  }

  it("finds a row captured before an asynchronous continuation", async () => {
    const [remove, setRemove] = createSignal(false);
    const { promise, resolve } = Promise.withResolvers<void>();
    const { rows, dispose } = createRoot(dispose => {
      const rows = createProjection(draft => {
        if (!remove()) return;
        const row = draft[0];
        return promise.then(() => {
          draft.splice(draft.indexOf(row), 1);
        });
      }, seed());
      return { rows, dispose };
    });

    try {
      expect(rows.map(row => row.id)).toEqual([1, 2, 3]);
      setRemove(true);
      flush();
      resolve();
      await new Promise<void>(done => setTimeout(done, 0));
      flush();
      expect(rows.map(row => row.id)).toEqual([2, 3]);
    } finally {
      dispose();
    }
  });
});
