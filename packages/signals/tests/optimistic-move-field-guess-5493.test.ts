/**
 * #5493: a field guess on a keyed optimistic store row is lost when a later
 * list guess moves that row to an index whose truth row echoes its raw data
 * (D-33, D-34).
 */
import { describe, expect, test } from "vitest";
import {
  action,
  createOptimisticStore,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  mapArray
} from "../src/index.js";

type Card = { id: number; title: string; meta?: { done: number } };

const tick = async () => {
  for (let i = 0; i < 6; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

function setupList() {
  const waits: Record<string, ((v: any) => void)[]> = {};
  const ask = (key: string) => new Promise<any>(res => (waits[key] ??= []).push(res));
  const answer = async (key: string, v?: any) => {
    const rs = waits[key] ?? [];
    if (!rs.length) throw new Error("not asked: " + key);
    waits[key] = [];
    for (const r of rs) r(v === undefined ? undefined : structuredClone(v));
    await tick();
  };
  let rows!: Card[];
  let setRows!: (fn: (draft: Card[]) => Card[] | void) => void;
  let write!: (key: string, guess: () => void) => Promise<void>;
  let shown = "";
  const dispose = createRoot(d => {
    const [ans] = createSignal<Card[] | null>(() => ask("cards"), {
      loadingValue: null
    } as any);
    [rows, setRows] = createOptimisticStore(
      () => ans() ?? [],
      [] as Card[],
      {
        key: "id"
      } as any
    ) as any;
    write = action(function* (key: string, guess: () => void) {
      guess();
      yield ask(key);
    });
    const items = mapArray(
      () => rows,
      (r: Card) => {
        return () => `${r.id} ${r.title}${r.meta ? ` (${r.meta.done})` : ""}`;
      }
    );
    createRenderEffect(
      () =>
        items()
          .map(f => f())
          .join(" | "),
      v => {
        shown = v;
      }
    );
    return d;
  });
  return {
    answer,
    write,
    setRows: (fn: (draft: Card[]) => Card[] | void) => setRows(fn),
    shown: () => shown,
    rows: () => rows,
    dispose
  };
}

const moved = (rs: Card[], id: number, index: number, row: Card) => {
  const rest = rs.filter(x => x.id !== id);
  return [...rest.slice(0, index), row, ...rest.slice(index)];
};

describe("#5493 field guess on a keyed optimistic store row across a later list move", () => {
  test("preserves a direct field guess when a later move puts the row at its truth index", async () => {
    const s = setupList();
    await tick();
    await s.answer("cards", [
      { id: 2, title: "Fix" },
      { id: 10, title: "Bravo" }
    ]);
    s.write("move 10 up", () => s.setRows(rs => moved(rs, 10, 0, { id: 10, title: "Bravo" })));
    await tick();
    s.write("rename 10", () =>
      s.setRows(draft => {
        draft[0].title = "Alpha";
      })
    );
    await tick();
    expect(s.shown()).toBe("10 Alpha | 2 Fix");
    const row10 = s.rows()[0];
    s.write("move 2 up", () => s.setRows(rs => moved(rs, 2, 0, { id: 2, title: "Fix" })));
    await tick();
    expect(s.shown()).toBe("2 Fix | 10 Alpha");
    expect(s.rows()[1]).toBe(row10);
    s.dispose();
  });

  test("preserves a nested field guess when a later move puts the row at its truth index", async () => {
    const s = setupList();
    await tick();
    await s.answer("cards", [
      { id: 2, title: "Fix", meta: { done: 0 } },
      { id: 10, title: "Bravo", meta: { done: 0 } }
    ]);
    s.write("move 10 up", () =>
      s.setRows(rs => moved(rs, 10, 0, { id: 10, title: "Bravo", meta: { done: 0 } }))
    );
    await tick();
    s.write("bump 10", () =>
      s.setRows(draft => {
        draft[0].meta!.done = 1;
      })
    );
    await tick();
    expect(s.shown()).toBe("10 Bravo (1) | 2 Fix (0)");
    s.write("move 2 up", () =>
      s.setRows(rs => moved(rs, 2, 0, { id: 2, title: "Fix", meta: { done: 0 } }))
    );
    await tick();
    expect(s.shown()).toBe("2 Fix (0) | 10 Bravo (1)");
    s.dispose();
  });

  test("preserves a nested field guess across a shallow copy returned during a move", async () => {
    const s = setupList();
    await tick();
    await s.answer("cards", [
      { id: 2, title: "Fix", meta: { done: 0 } },
      { id: 10, title: "Bravo", meta: { done: 0 } }
    ]);
    s.write("move 10 up", () =>
      s.setRows(rs => moved(rs, 10, 0, { id: 10, title: "Bravo", meta: { done: 0 } }))
    );
    await tick();
    s.write("bump 10", () =>
      s.setRows(draft => {
        draft[0].meta!.done = 1;
      })
    );
    await tick();
    expect(s.shown()).toBe("10 Bravo (1) | 2 Fix (0)");
    s.write("move 2 up", () =>
      s.setRows(rs => [{ id: 2, title: "Fix", meta: { done: 0 } }, { ...rs[0] }])
    );
    await tick();
    expect(s.shown()).toBe("2 Fix (0) | 10 Bravo (1)");
    s.dispose();
  });

  test("preserves a direct field guess when reverse() moves the row back to its truth index", async () => {
    const s = setupList();
    await tick();
    await s.answer("cards", [
      { id: 2, title: "Fix" },
      { id: 10, title: "Bravo" }
    ]);
    s.write("move 10 up", () => s.setRows(rs => moved(rs, 10, 0, { id: 10, title: "Bravo" })));
    await tick();
    s.write("rename 10", () =>
      s.setRows(draft => {
        draft[0].title = "Alpha";
      })
    );
    await tick();
    expect(s.shown()).toBe("10 Alpha | 2 Fix");
    s.write("reverse", () =>
      s.setRows(draft => {
        draft.reverse();
      })
    );
    await tick();
    expect(s.shown()).toBe("2 Fix | 10 Alpha");
    s.dispose();
  });

  test("preserves a direct field guess on a record property when swapped back to its truth key", async () => {
    const waits: Record<string, ((v: any) => void)[]> = {};
    const ask = (key: string) => new Promise<any>(res => (waits[key] ??= []).push(res));
    let state!: { a: Card; b: Card };
    let setState!: (fn: (draft: { a: Card; b: Card }) => void) => void;
    let write!: (key: string, guess: () => void) => Promise<void>;
    let shown = "";
    const dispose = createRoot(d => {
      [state, setState] = createOptimisticStore<{ a: Card; b: Card }>({
        a: { id: 1, title: "One" },
        b: { id: 2, title: "Two" }
      }) as any;
      write = action(function* (key: string, guess: () => void) {
        guess();
        yield ask(key);
      });
      createRenderEffect(
        () => `${state.a.id} ${state.a.title} | ${state.b.id} ${state.b.title}`,
        v => {
          shown = v;
        }
      );
      return d;
    });
    flush();
    expect(shown).toBe("1 One | 2 Two");
    write("swap in new b", () =>
      setState(d => {
        d.a = { id: 2, title: "Two" };
        d.b = { id: 1, title: "One" };
      })
    );
    await tick();
    write("rename a", () =>
      setState(d => {
        d.a.title = "Two!";
      })
    );
    await tick();
    expect(shown).toBe("2 Two! | 1 One");
    write("swap back", () =>
      setState(d => {
        const tmp = d.a;
        d.a = d.b;
        d.b = tmp;
      })
    );
    await tick();
    expect(shown).toBe("1 One | 2 Two!");
    dispose();
  });

  test("settles move and disjoint rename independently, reverting cleanly when all finish", async () => {
    const s = setupList();
    await tick();
    await s.answer("cards", [
      { id: 2, title: "Fix" },
      { id: 10, title: "Bravo" }
    ]);
    s.write("move 10 up", () => s.setRows(rs => moved(rs, 10, 0, { id: 10, title: "Bravo" })));
    await tick();
    s.write("rename 10", () =>
      s.setRows(draft => {
        draft[0].title = "Alpha";
      })
    );
    await tick();
    s.write("move 2 up", () => s.setRows(rs => moved(rs, 2, 0, { id: 2, title: "Fix" })));
    await tick();
    expect(s.shown()).toBe("2 Fix | 10 Alpha");

    await s.answer("move 10 up");
    expect(s.shown()).toBe("2 Fix | 10 Alpha");
    await s.answer("rename 10");
    expect(s.shown()).toBe("2 Fix | 10 Bravo");
    await s.answer("move 2 up");
    expect(s.shown()).toBe("2 Fix | 10 Bravo");
    s.dispose();
  });

  test("entangles rename that read the moved row with the list moves until all settle", async () => {
    const s = setupList();
    await tick();
    await s.answer("cards", [
      { id: 2, title: "Fix" },
      { id: 10, title: "Bravo" }
    ]);
    s.write("move 10 up", () => s.setRows(rs => moved(rs, 10, 0, { id: 10, title: "Bravo" })));
    await tick();
    s.write("rename 10", () =>
      s.setRows(draft => {
        draft[0].title = draft[0].title + "!";
      })
    );
    await tick();
    s.write("move 2 up", () => s.setRows(rs => moved(rs, 2, 0, { id: 2, title: "Fix" })));
    await tick();
    expect(s.shown()).toBe("2 Fix | 10 Bravo!");

    await s.answer("move 10 up");
    expect(s.shown()).toBe("2 Fix | 10 Bravo!");
    await s.answer("rename 10");
    expect(s.shown()).toBe("2 Fix | 10 Bravo!");
    await s.answer("move 2 up");
    expect(s.shown()).toBe("2 Fix | 10 Bravo");
    s.dispose();
  });
});
