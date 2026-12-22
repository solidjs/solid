/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 */
import { test, expect } from "vitest";
import {
  Loading,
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

test("a fresh render effect over a held keyed optimistic store waits under Loading on(key) (#5532)", async () => {
  // a fake server: two columns of cards and a checklist per card
  const srv: Record<string, Card[]> = {
    todo: [
      { id: 1, title: "Write spec" },
      { id: 2, title: "Fix login" }
    ],
    done: [{ id: 5, title: "Kickoff" }]
  };
  const lists: Record<number, number[]> = { 1: [11, 12], 5: [51, 52, 53] };
  let next = 6;
  const waits = new Map<string, ((v: any) => void)[]>();
  const ask = (key: string) =>
    new Promise<any>(res => {
      if (!waits.has(key)) waits.set(key, []);
      waits.get(key)!.push(res);
    });
  const answer = (key: string): any => {
    const [n, rest] = key.split(":");
    const a = rest.split(",");
    if (n === "cards") return srv[a[0]];
    if (n === "list") return lists[Number(a[0])];
    if (n === "move") {
      const id = Number(a[0]);
      const c = srv.todo.find(x => x.id === id)!;
      srv.todo = srv.todo.filter(x => x.id !== id);
      srv.todo.splice(Number(a[1]), 0, c);
      return {};
    }
    if (n === "add") {
      const c = { id: next++, title: a[0] };
      srv.todo.push(c);
      return c;
    }
  };
  const land = async (key: string) => {
    const rs = waits.get(key);
    if (!rs) throw new Error("not asked: " + key + " in " + [...waits.keys()]);
    waits.delete(key);
    const v = answer(key);
    for (const r of rs) r(structuredClone(v));
    await tick();
  };

  let api: any;
  const el = document.body.appendChild(document.createElement("div"));
  render(() => {
    const col = (name: string) => {
      const [ans] = createSignal<Card[] | null>(() => ask("cards:" + name), {
        loadingValue: null
      } as any);
      const [rows, setRows] = createOptimisticStore(
        () => ans() ?? [],
        [] as Card[],
        { key: "id" } as any
      );
      return { ans, rows, setRows };
    };
    const todo = col("todo"),
      done = col("done");
    const [sel, setSel] = createSignal(0);
    const doneIndex = createMemo(() => done.rows.findIndex(c => c.id === sel()));
    const card = () => todo.rows.find(c => c.id === sel()) ?? done.rows[doneIndex()];
    // as #5519's repro, but the checklist is a keyed optimistic store over the async answer (as when items take guesses)
    const [items] = createOptimisticStore(
      async () => (sel() === 0 ? [] : (await ask("list:" + sel())).map((x: number) => ({ id: x }))),
      [] as { id: number }[],
      { key: "id" } as any
    );
    const list = () => items;
    const swap = (rs: Card[], a: number, b: number) =>
      rs.map((c, k) => (k === a ? rs[b] : k === b ? rs[a] : c));
    const reorder = action(function* (id: number, from: number, to: number) {
      todo.setRows((rs: Card[]) => swap(rs, from, to));
      yield ask(`move:${id},${to}`);
      refresh(todo.ans);
      refresh(done.ans);
    });
    const add = action(function* (title: string) {
      todo.setRows((rs: Card[]) => [...rs, { id: -1, title }]);
      yield ask(`add:${title}`);
      refresh(todo.ans);
    });
    const at = (id: number) => todo.rows.findIndex(c => c.id === id);
    api = {
      up: (id: number) => reorder(id, at(id), at(id) - 1),
      down: (id: number) => reorder(id, at(id), at(id) + 1),
      add,
      setSel
    };
    return (
      <section id="detail">
        <Show when={card()} fallback={<p>select a card</p>}>
          <h2>
            #{card()?.id} {card()?.title}
          </h2>
          <Loading on={sel()} fallback={<p>loading checklist</p>}>
            <p>{list().length} items</p>
          </Loading>
        </Show>
      </section>
    );
  }, el);
  const detail = () => el.querySelector("#detail")!.textContent;

  await tick();
  await land("cards:todo");
  api.setSel(1);
  await tick(); // select #1 (its checklist is asked)
  api.up(2);
  await tick(); // move #2 up       (To do: 2,1)
  await land("cards:done");
  api.add("Alpha");
  await tick(); // add a card       (To do: 2,1,new)
  api.down(1);
  await tick(); // move #1 down     (To do: 2,new,1)
  await land("move:1,2"); // accepted: re-asks both columns
  api.up(1);
  await tick(); // move #1 up again (To do: 2,1,new)
  api.setSel(5);
  await tick(); // select #5 (in Done) while that move is out
  expect(detail()).toBe("#1 Write specloading checklist"); // the switch is held
  for (const k of ["list:1", "move:2,0", "add:Alpha", "cards:todo", "cards:done", "move:1,1"])
    await land(k);
  expect(detail()).toBe("#1 Write specloading checklist"); // still held (the move's re-asks are out): fine
  await land("list:5");
  // #5's checklist answered, but the switch is still held: the fallback stays
  expect(detail()).toBe("#1 Write specloading checklist");
  await land("cards:todo");
  await land("cards:done");
  expect(detail()).toBe("#5 Kickoff3 items");
});
