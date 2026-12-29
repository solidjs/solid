/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 */
import { test, expect } from "vitest";
import {
  For,
  Show,
  action,
  createMemo,
  createOptimisticStore,
  createSignal,
  flush,
  refresh
} from "solid-js";
import { render } from "@solidjs/web";

type Card = { id: number; title: string };
const tick = async () => {
  for (let i = 0; i < 6; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

test("a memo created while an action's re-asks are out misses a later guess on the store it reads", async () => {
  // fake server: every ask waits until the test answers it by key
  const waits = new Map<string, ((v: any) => void)[]>();
  const ask = (key: string) =>
    new Promise<any>(res => {
      if (!waits.has(key)) waits.set(key, []);
      waits.get(key)!.push(res);
    });
  const settle = async (key: string, v: any) => {
    const rs = waits.get(key);
    if (!rs) throw new Error("not asked: " + key);
    waits.delete(key);
    for (const r of rs) r(structuredClone(v));
    await tick();
  };
  let api: any;
  const el = document.body.appendChild(document.createElement("div"));
  render(() => {
    // two columns, each a keyed optimistic store over its own async answer
    const col = (name: string) => {
      const [ans] = createSignal<Card[] | null>(() => ask(name), { loadingValue: null } as any);
      const [rows, setRows] = createOptimisticStore(
        () => ans() ?? [],
        [] as Card[],
        { key: "id" } as any
      );
      return { ans, rows, setRows };
    };
    const cols: Record<string, ReturnType<typeof col>> = { doing: col("doing"), done: col("done") };
    const [selected, setSelected] = createSignal<number | null>(null);
    // a move guesses on both columns, then re-asks both
    const move = action(function* (row: Card, from: string, to: string, i: number) {
      const without = (rs: Card[]) => rs.filter(r => r.id !== row.id);
      if (from !== to) cols[from].setRows(without);
      cols[to].setRows((rs: Card[]) => [...without(rs).slice(0, i), row, ...without(rs).slice(i)]);
      yield ask("move");
      refresh(cols.doing.ans);
      refresh(cols.done.ans);
    });
    api = { move, setSelected };
    return (
      <>
        <p id="doing">
          <For each={cols.doing.rows}>{c => <span>#{c.id} </span>}</For>
        </p>
        <p id="done">
          <For each={cols.done.rows}>{c => <span>#{c.id} </span>}</For>
        </p>
        <Show when={selected()}>
          {sel => {
            // the selected card's column, read from the same stores: one memo per column, and one over both
            const inDoing = createMemo(() => cols.doing.rows.some(r => r.id === sel()));
            const inDone = createMemo(() => cols.done.rows.some(r => r.id === sel()));
            const where = createMemo(() => (inDoing() ? "Doing" : inDone() ? "Done" : "nowhere"));
            return <p id="where">in {where()}</p>;
          }}
        </Show>
      </>
    );
  }, el);
  const text = (id: string) => el.querySelector("#" + id)?.textContent?.trim();

  await tick();
  await settle("doing", [
    { id: 3, title: "a" },
    { id: 4, title: "b" }
  ]);
  await settle("done", [{ id: 5, title: "c" }]);
  api.move({ id: 3, title: "a" }, "doing", "doing", 1); // reorder within Doing
  await tick();
  await settle("move", {}); // accepted: the action re-asks doing and done, still out
  api.setSelected(3); // select #3 while those re-asks are out
  await tick();
  expect([text("doing"), text("done"), text("where")]).toEqual(["#4 #3", "#5", "in Doing"]);
  api.move({ id: 3, title: "a" }, "doing", "done", 1); // move #3 to Done
  await tick();
  // both columns show the guess, but the memo over the same stores still says Doing
  expect([text("doing"), text("done"), text("where")]).toEqual(["#4", "#5 #3", "in Done"]); // fails: "in Doing"
});
