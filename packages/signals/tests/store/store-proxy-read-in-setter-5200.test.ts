// #5200 / F-10: the draft sees staged writes; the store proxy does not, even
// while that setter is still open.
import { describe, expect, test } from "vitest";
import { createRoot, createStore, flush } from "../../src/index.js";

describe("#5200 store proxy reads inside an open setter", () => {
  test("the store keeps the committed value while the draft sees the staged one", () => {
    let store!: { seen: number; rows: string[] };
    let setStore!: (fn: (draft: { seen: number; rows: string[] }) => void) => void;
    createRoot(() => {
      [store, setStore] = createStore({ seen: 0, rows: ["a"] });
    });

    const seenSoFar = () => store.seen;
    let draftSeen: number | undefined;
    let storeSeen: number | undefined;
    let helperSeen: number | undefined;
    let draftRows: string[] | undefined;
    let storeRows: string[] | undefined;
    let sameRoot: boolean | undefined;
    let sameRows: boolean | undefined;

    setStore(draft => {
      sameRoot = draft === store;
      sameRows = draft.rows === store.rows;
      draft.seen = 1;
      draft.rows.push("b");
      draftSeen = draft.seen;
      storeSeen = store.seen;
      helperSeen = seenSoFar();
      draftRows = [...draft.rows];
      storeRows = [...store.rows];
    });

    expect(sameRoot).toBe(false);
    expect(sameRows).toBe(false);
    expect(draftSeen).toBe(1);
    expect(storeSeen).toBe(0);
    expect(helperSeen).toBe(0);
    expect(draftRows).toEqual(["a", "b"]);
    expect(storeRows).toEqual(["a"]);
    expect(store.seen).toBe(0);
    expect(store.rows).toEqual(["a"]);

    flush();
    expect(store.seen).toBe(1);
    expect(store.rows).toEqual(["a", "b"]);
  });

  test("a draft can still fold on the values it staged", () => {
    const [store, setStore] = createStore({ seen: 1 });
    setStore(draft => {
      for (const n of [2, 3, 4]) {
        draft.seen = draft.seen + 1;
        expect(draft.seen).toBe(n);
        expect(store.seen).toBe(1);
      }
    });
    flush();
    expect(store.seen).toBe(4);
  });
});
