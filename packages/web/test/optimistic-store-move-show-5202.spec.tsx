/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 */
// #5202: a row moved into another keyed createOptimisticStore renders under
// Show when a per-row createMemo reads the store multiple times while another
// action's refresh() is in flight (D-34, F-11).
import { describe, test, expect } from "vitest";
import {
  For,
  Show,
  Loading,
  action,
  createMemo,
  createOptimisticStore,
  flush,
  refresh
} from "solid-js";
import { render } from "../src/index.js";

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

describe("#5202: keyed optimistic store row moved back under Show with per-row memo", () => {
  test("renders the moved row under Show while a foreign refresh and prior move are in flight, and settles cleanly", async () => {
    const asks: { k: string; res: (v: any) => void; rej: (e: any) => void }[] = [];
    const ask = (k: string) => new Promise<any>((res, rej) => asks.push({ k, res, rej }));
    const find = (k: string) =>
      asks.splice(
        asks.findIndex(a => a.k === k),
        1
      )[0];
    const c = document.body.appendChild(document.createElement("div"));
    let api: any;

    function Board() {
      const L: any = {};
      for (const k of ["todo", "doing", "done"]) {
        const [s, set] = (createOptimisticStore as any)(async () => await ask(k), [], {
          key: "id"
        });
        L[k] = { s, set };
      }
      const move = action(function* (card: Card, from: string, to: string, i: number) {
        if (from !== to) L[from].set((rs: Card[]) => rs.filter(x => x.id !== card.id));
        L[to].set((rs: Card[]) => placed(rs, card, i));
        yield ask(`move:${card.id}`);
        refresh(L.todo.s);
        refresh(L.doing.s);
        refresh(L.done.s);
      });
      api = { L, move };
      const Col = (p: { col: string }) => (
        <Loading fallback="L">
          <p>
            {p.col}({L[p.col].s.length}):
            <For each={L[p.col].s}>
              {(r: Card) => {
                const i = createMemo(() => L[p.col].s.findIndex((x: Card) => x.id === r.id));
                return (
                  <i>
                    <Show
                      when={r.id < 0}
                      fallback={
                        <>
                          [{r.id} {r.t}]<Show when={i() < L[p.col].s.length - 1}>v</Show>
                        </>
                      }
                    >
                      adding
                    </Show>
                  </i>
                );
              }}
            </For>
          </p>
        </Loading>
      );
      return (
        <>
          <Col col="todo" />
          <Col col="doing" />
          <Col col="done" />
        </>
      );
    }

    const dispose = render(() => <Board />, c);
    try {
      await tick();
      find("todo").res([
        { id: 1, t: "a" },
        { id: 2, t: "b" }
      ]);
      await tick();
      api.move(api.L.todo.s[0], "todo", "todo", 1);
      await tick();
      find("doing").res([
        { id: 3, t: "c" },
        { id: 4, t: "d" }
      ]);
      await tick();
      find("done").res([{ id: 5, t: "e" }]);
      await tick();
      api.move(api.L.doing.s[1], "doing", "done", 1);
      await tick();
      find("move:1").res({});
      await tick();
      expect(c.textContent).toBe("todo(2):[2 b]v[1 a]doing(1):[3 c]done(2):[5 e]v[4 d]");

      api.move({ ...api.L.done.s[1] }, "done", "doing", 1);
      await tick();
      expect(c.textContent).toBe("todo(2):[2 b]v[1 a]doing(2):[3 c]v[4 d]done(1):[5 e]");

      // Subsequent reorder while foreign refreshes are still out.
      api.move({ ...api.L.doing.s[1] }, "doing", "doing", 0);
      await tick();
      expect(c.textContent).toBe("todo(2):[2 b]v[1 a]doing(2):[4 d]v[3 c]done(1):[5 e]");

      // Settle all remaining actions and refreshes.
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
      expect(c.textContent).toBe("todo(2):[2 b]v[1 a]doing(2):[4 d]v[3 c]done(1):[5 e]");
    } finally {
      dispose();
      c.remove();
    }
  });

  test("renders the inner Show indicator without an outer Show when moved to index 0", async () => {
    const asks: { k: string; res: (v: any) => void; rej: (e: any) => void }[] = [];
    const ask = (k: string) => new Promise<any>((res, rej) => asks.push({ k, res, rej }));
    const find = (k: string) =>
      asks.splice(
        asks.findIndex(a => a.k === k),
        1
      )[0];
    const c = document.body.appendChild(document.createElement("div"));
    let api: any;

    function Board() {
      const L: any = {};
      for (const k of ["todo", "doing", "done"]) {
        const [s, set] = (createOptimisticStore as any)(async () => await ask(k), [], {
          key: "id"
        });
        L[k] = { s, set };
      }
      const move = action(function* (card: Card, from: string, to: string, i: number) {
        if (from !== to) L[from].set((rs: Card[]) => rs.filter(x => x.id !== card.id));
        L[to].set((rs: Card[]) => placed(rs, card, i));
        yield ask(`move:${card.id}`);
        refresh(L.todo.s);
        refresh(L.doing.s);
        refresh(L.done.s);
      });
      api = { L, move };
      const Col = (p: { col: string }) => (
        <Loading fallback="L">
          <p>
            {p.col}({L[p.col].s.length}):
            <For each={L[p.col].s}>
              {(r: Card) => {
                const i = createMemo(() => L[p.col].s.findIndex((x: Card) => x.id === r.id));
                return (
                  <i>
                    [{r.id} {r.t}]<Show when={i() < L[p.col].s.length - 1}>v</Show>
                  </i>
                );
              }}
            </For>
          </p>
        </Loading>
      );
      return (
        <>
          <Col col="todo" />
          <Col col="doing" />
          <Col col="done" />
        </>
      );
    }

    const dispose = render(() => <Board />, c);
    try {
      await tick();
      find("todo").res([
        { id: 1, t: "a" },
        { id: 2, t: "b" }
      ]);
      await tick();
      api.move(api.L.todo.s[0], "todo", "todo", 1);
      await tick();
      find("doing").res([
        { id: 3, t: "c" },
        { id: 4, t: "d" }
      ]);
      await tick();
      find("done").res([{ id: 5, t: "e" }]);
      await tick();
      api.move(api.L.doing.s[1], "doing", "done", 1);
      await tick();
      find("move:1").res({});
      await tick();

      api.move({ ...api.L.done.s[1] }, "done", "doing", 0);
      await tick();
      expect(c.textContent).toBe("todo(2):[2 b]v[1 a]doing(2):[4 d]v[3 c]done(1):[5 e]");
    } finally {
      dispose();
      c.remove();
    }
  });
});
