// #5202: a derivation reading a keyed optimistic store multiple times in one
// pass (e.g. `Array.prototype.findIndex`) while a live guess stands in for a
// foreign action's `refresh()` (D-34, F-11) links the derive as a stale reader
// on the first read (#4786). Subsequent reads in the same pass — and re-runs
// while that refresh stays foreign — must keep standing in instead of hitting
// the `linkedTo(c, d)` fall-through and suspending an uninitialized memo on
// `NotReadyError`.
import { describe, expect, it } from "vitest";
import {
  action,
  createLoadingBoundary,
  createMemo,
  createOptimisticStore,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  mapArray,
  refresh
} from "../src/index.js";

const tick = async () => {
  for (let i = 0; i < 4; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

type Card = { id: number; t: string };

const placed = (rs: Card[], c: Card, i: number) => {
  const n = rs.filter(x => x.id !== c.id);
  n.splice(i, 0, c);
  return n;
};

describe("#5202: derivation reading keyed optimistic store during foreign refresh", () => {
  it("uninitialized per-row memo reading the store via findIndex does not suspend on second trap read", async () => {
    const asks: { k: string; res: (v: any) => void }[] = [];
    const ask = (k: string) => new Promise<any>(res => asks.push({ k, res }));
    const find = (k: string) =>
      asks.splice(
        asks.findIndex(a => a.k === k),
        1
      )[0];

    const shown: Record<string, string> = {};
    let L!: Record<string, { s: Card[]; set: (fn: (rs: Card[]) => Card[]) => void }>;
    let move!: (card: Card, from: string, to: string, i: number) => Promise<unknown>;

    const dispose = createRoot(dispose => {
      L = {};
      for (const k of ["todo", "doing", "done"]) {
        const [s, set] = (createOptimisticStore as any)(async () => await ask(k), [], {
          key: "id"
        });
        L[k] = { s, set };
      }
      move = action(function* (card: Card, from: string, to: string, i: number) {
        if (from !== to) L[from].set(rs => rs.filter(x => x.id !== card.id));
        L[to].set(rs => placed(rs, card, i));
        yield ask(`move:${card.id}`);
        refresh(L.todo.s as any);
        refresh(L.doing.s as any);
        refresh(L.done.s as any);
      });

      for (const col of ["todo", "doing", "done"]) {
        const out = createLoadingBoundary(
          () => {
            const rows = mapArray(
              () => L[col].s,
              (r: Card) => {
                const idx = createMemo(() => L[col].s.findIndex(x => x.id === r.id));
                const text = createMemo(
                  () => `[${r.id} ${r.t}]${idx() < L[col].s.length - 1 ? "v" : ""}`
                );
                return text;
              }
            );
            return () =>
              `${col}(${L[col].s.length}):${rows()
                .map(t => t())
                .join("")}`;
          },
          () => "L"
        );
        createRenderEffect(out, v => {
          shown[col] = v;
        });
      }
      return dispose;
    });

    try {
      await tick();
      find("todo").res([
        { id: 1, t: "a" },
        { id: 2, t: "b" }
      ]);
      await tick();
      move(L.todo.s[0], "todo", "todo", 1);
      await tick();
      find("doing").res([
        { id: 3, t: "c" },
        { id: 4, t: "d" }
      ]);
      await tick();
      find("done").res([{ id: 5, t: "e" }]);
      await tick();
      move(L.doing.s[1], "doing", "done", 1);
      await tick();
      find("move:1").res({});
      await tick();
      expect(shown.doing).toBe("doing(1):[3 c]");
      expect(shown.done).toBe("done(2):[5 e]v[4 d]");

      // Move #4 back into doing while move:1's refreshes and the first move:4 are still out.
      move({ ...L.done.s[1] }, "done", "doing", 1);
      await tick();
      expect(shown.doing).toBe("doing(2):[3 c]v[4 d]");
      expect(shown.done).toBe("done(1):[5 e]");

      // Re-run the same row memos on a second flush while move:1's refreshes are still out.
      move({ ...L.doing.s[1] }, "doing", "doing", 0);
      await tick();
      expect(shown.doing).toBe("doing(2):[4 d]v[3 c]");

      // Settle all remaining flights cleanly.
      while (asks.length) {
        const next = asks.shift()!;
        if (next.k === "todo")
          next.res([
            { id: 2, t: "b" },
            { id: 1, t: "a" }
          ]);
        else if (next.k === "doing")
          next.res([
            { id: 4, t: "d" },
            { id: 3, t: "c" }
          ]);
        else if (next.k === "done") next.res([{ id: 5, t: "e" }]);
        else next.res({});
        await tick();
      }
      expect(shown.todo).toBe("todo(2):[2 b]v[1 a]");
      expect(shown.doing).toBe("doing(2):[4 d]v[3 c]");
      expect(shown.done).toBe("done(1):[5 e]");
    } finally {
      dispose();
    }
  });

  it("nested memos reading the same store during a foreign refresh do not clobber each other", async () => {
    const asks: { k: string; res: (v: any) => void }[] = [];
    const ask = (k: string) => new Promise<any>(res => asks.push({ k, res }));
    const find = (k: string) =>
      asks.splice(
        asks.findIndex(a => a.k === k),
        1
      )[0];

    let s!: Card[];
    let set!: (fn: (rs: Card[]) => Card[]) => void;
    let triggerForeignRefresh!: () => Promise<unknown>;
    let guessMove!: (c: Card) => Promise<unknown>;
    let setShowNested!: (v: boolean) => void;
    let rendered = "";

    const dispose = createRoot(dispose => {
      [s, set] = (createOptimisticStore as any)(async () => await ask("list"), [], { key: "id" });
      const [showNested, _setShowNested] = createSignal(false);
      setShowNested = _setShowNested;

      triggerForeignRefresh = action(function* () {
        yield ask("foreign");
        refresh(s as any);
      });
      guessMove = action(function* (card: Card) {
        set(rs => [...rs, card]);
        yield ask("guess");
        refresh(s as any);
      });

      const out = createLoadingBoundary(
        () => {
          const panel = createMemo(() => {
            if (!showNested()) return `base:${s.length}`;
            // Inner memo reads `s` multiple times; outer memo reads `s` before AND after.
            const inner = createMemo(() => s.findIndex(x => x.id === 3));
            const outer = createMemo(() => {
              const before = s.length;
              const at = inner();
              const after = s[at]?.t ?? "?";
              return `${before}:${at}:${after}`;
            });
            return outer();
          });
          return () => panel();
        },
        () => "L"
      );
      createRenderEffect(out, v => {
        rendered = v;
      });
      return dispose;
    });

    try {
      await tick();
      find("list").res([
        { id: 1, t: "a" },
        { id: 2, t: "b" }
      ]);
      await tick();
      expect(rendered).toBe("base:2");

      triggerForeignRefresh();
      await tick();
      guessMove({ id: 3, t: "c" });
      await tick();
      expect(rendered).toBe("base:3");

      // Foreign action lands and starts a refresh(s) while guessMove's guess is live.
      find("foreign").res({});
      await tick();

      // Mount both uninitialized nested memos while the foreign refresh is in flight.
      setShowNested(true);
      await tick();
      expect(rendered).toBe("3:2:c");

      // Settle everything cleanly.
      find("guess").res({});
      await tick();
      while (asks.length) {
        asks.shift()!.res([
          { id: 1, t: "a" },
          { id: 2, t: "b" },
          { id: 3, t: "c" }
        ]);
        await tick();
      }
      expect(rendered).toBe("3:2:c");
    } finally {
      dispose();
    }
  });
});
