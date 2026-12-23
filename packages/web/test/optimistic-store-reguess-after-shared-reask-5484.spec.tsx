/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 */
import { test, expect } from "vitest";
import {
  Show,
  action,
  createMemo,
  createOptimisticStore,
  createSignal,
  flush,
  onFlush,
  refresh
} from "solid-js";
import { render } from "../src/index.js";
const tick = async () => {
  for (let i = 0; i < 4; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};
type Card = { id: number };
test("a column's count follows its store after a move out", async () => {
  // a fake server: every request waits until the test answers its key; one answer settles every request of the key
  const waits: Record<string, ((v: any) => void)[]> = {};
  const ask = (key: string) =>
    new Promise<any>(res => {
      (waits[key] ??= []).push(res);
    });
  const land = async (key: string, v: any) => {
    const rs = waits[key] ?? [];
    if (!rs.length) throw new Error("not asked: " + key);
    waits[key] = [];
    for (const r of rs) r(v);
    await tick();
  };
  const without = (rs: Card[], id: number) => rs.filter(r => r.id != id);
  const insertAt = (rs: Card[], j: number, c: Card) => [...rs.slice(0, j), c, ...rs.slice(j)];
  const A: any = {},
    S: any = {},
    W: any = {};
  let ops: any;
  const c = document.body.appendChild(document.createElement("div"));
  render(() => {
    for (const col of ["todo", "doing", "done"]) {
      const [ans] = createSignal(async () => await ask("fetch " + col), {
        loadingValue: null
      } as any);
      A[col] = ans;
      [S[col], W[col]] = createOptimisticStore(
        () => {
          const a = ans();
          return a == null ? [] : a;
        },
        [] as Card[],
        { key: "id" } as any
      );
    }
    const [selected, setSelected] = createSignal<number | null>(null);
    // a write: guesses on some columns, waits for the server, then re-asks every column
    const write = action(function* (name: string, guesses: Record<string, (rs: Card[]) => Card[]>) {
      for (const k in guesses) W[k](guesses[k]);
      try {
        yield ask(name);
      } catch {}
      refresh(A.todo);
      refresh(A.doing);
      refresh(A.done);
    });
    ops = { write, setSelected, selected };
    const Column = (props: { col: string }) => (
      <>
        <h2 id={props.col}>{S[props.col].length}</h2>
      </>
    );
    return (
      <>
        <Column col="doing" />
        <Show when={selected() != null}>
          {(() => {
            const loc = createMemo(
              () =>
                S.todo.find((x: Card) => x.id == selected()) ??
                S.doing.find((x: Card) => x.id == selected()) ??
                S.done.find((x: Card) => x.id == selected())
            );
            return <p>{loc()?.id}</p>;
          })()}
        </Show>
      </>
    );
  }, c);
  const head = (col: string) => c.querySelector("#" + col)?.textContent;
  await tick();
  await land("fetch doing", [{ id: 3 }, { id: 4 }]);
  expect(head("doing")).toBe("2");
  const { write, setSelected, selected } = ops;
  setSelected(4);
  await tick();
  write("down 3", { doing: (rs: Card[]) => insertAt(without(rs, 3), 1, { id: 3 }) });
  await tick();
  {
    const id = selected();
    onFlush(() => setSelected(null));
    write("archive " + id, { doing: (rs: Card[]) => without(rs, id) });
  }
  await tick();
  expect(head("doing")).toBe("1");
  await land("fetch done", []);
  await land("down 3", {});
  setSelected(5);
  await tick();
  write("left 5", { doing: (rs: Card[]) => insertAt(rs, 1, { id: 5 }) });
  await tick();
  expect(head("doing")).toBe("2");
  await land("fetch todo", [{ id: 1 }, { id: 2 }]);
  write("right 5", { doing: (rs: Card[]) => without(rs, 5) });
  await tick();
  expect(S.doing.length).toBe(1);
  expect(head("doing")).toBe("1");
});
