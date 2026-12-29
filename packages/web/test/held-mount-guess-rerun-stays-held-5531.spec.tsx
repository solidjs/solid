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
  refresh
} from "solid-js";
import { render } from "@solidjs/web";

type Card = { id: number; title: string };
const tick = async () => {
  for (let i = 0; i < 6; i++) await new Promise(r => setTimeout(r, 0));
};

test("a mount another hold built stays held when a guess re-runs it (#5531)", async () => {
  // a fake server: two columns of cards and a checklist per card
  const srv: Record<string, Card[]> = {
    doing: [{ id: 3, title: "Review PR" }],
    done: [{ id: 5, title: "Kickoff" }]
  };
  const lists: Record<number, string[]> = { 5: ["invite", "agenda", "notes"] };
  const waits = new Map<string, ((v: any) => void)[]>();
  const ask = (key: string) =>
    new Promise<any>(res => {
      if (!waits.has(key)) waits.set(key, []);
      waits.get(key)!.push(res);
    });
  const answer = (key: string): any => {
    const [n, a] = key.split(":");
    if (n === "cards") return srv[a];
    if (n === "list") return lists[Number(a)];
    if (n === "move") {
      const c = srv.done.find(x => x.id === Number(a))!;
      srv.done = srv.done.filter(x => x !== c);
      srv.doing = [...srv.doing, c];
    }
    return {};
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
    const doing = col("doing"),
      done = col("done");
    const [selected, setSelected] = createSignal<number | null>(null);
    const [list] = createSignal<string[]>(() =>
      selected() == null ? [] : ask("list:" + selected())
    );
    // any accepted action that re-asks both columns
    const save = action(function* () {
      yield ask("save:");
      refresh(doing.ans);
      refresh(done.ans);
    });
    // move a card from Done to Doing: guess, ask, re-ask both columns
    const move = action(function* (id: number) {
      const row = { ...done.rows.find(c => c.id === id)! };
      done.setRows((rs: Card[]) => rs.filter(c => c.id !== id));
      doing.setRows((rs: Card[]) => [...rs, row]);
      yield ask("move:" + id);
      refresh(doing.ans);
      refresh(done.ans);
    });
    api = { save, move, setSelected };
    const Detail = () => {
      const sel = createMemo(() => selected());
      const card = () =>
        doing.rows.find(r => r.id === sel()) ?? done.rows.find(r => r.id === sel());
      return (
        <Show when={card()}>
          <h2>
            #{card()!.id} {card()!.title}
          </h2>
          <Loading on={selected()} fallback={<p>loading list</p>}>
            <p>{list().length} items</p>
          </Loading>
        </Show>
      );
    };
    return (
      <section id="detail">
        <Show when={selected() != null} fallback={<p>select a card</p>}>
          <Detail />
        </Show>
      </section>
    );
  }, el);
  const detail = () => el.querySelector("#detail")!.textContent;

  await tick();
  await land("cards:doing");
  await land("cards:done");
  api.save();
  await tick();
  await land("save:"); // accepted: both columns are re-asked
  api.setSelected(5);
  await tick(); // select #5 while the re-asks are out
  expect(detail()).toBe("select a card"); // the switch is held: fine
  api.move(5);
  await tick(); // move #5 from Done to Doing
  // #5's list has not answered: the detail may stay held or show #5 loading its list, but never #5 with no items
  expect(detail()).not.toBe("#5 Kickoff0 items");
  await land("cards:doing");
  await land("cards:done");
  await land("list:5");
  expect(detail()).not.toBe("#5 Kickoff0 items");
  await land("move:5");
  await land("cards:doing");
  await land("cards:done");
  expect(detail()).toBe("#5 Kickoff3 items");
});
