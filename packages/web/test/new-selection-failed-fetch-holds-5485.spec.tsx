/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 */
import { test, expect } from "vitest";
import {
  For,
  Loading,
  Errored,
  Show,
  action,
  createOptimisticStore,
  createSignal,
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
type Card = { id: number; title: string };

test("a failed fetch for a new selection does not bring back the previous selection's list", async () => {
  // a fake server: each ask waits until the test answers or fails it
  const waits: Record<string, { res: (v: any) => void; rej: (e: any) => void }[]> = {};
  const ask = (key: string) =>
    new Promise<any>((res, rej) => {
      (waits[key] ??= []).push({ res, rej });
    });
  const take = (key: string) => {
    const rs = waits[key] ?? [];
    if (!rs.length) throw new Error("not asked: " + key);
    waits[key] = [];
    return rs;
  };
  const land = async (key: string, v: any) => {
    for (const r of take(key)) r.res(structuredClone(v));
    await tick();
  };
  const fail = async (key: string) => {
    for (const r of take(key)) r.rej(new Error("declined"));
    await tick();
  };

  let ops: any;
  const c = document.body.appendChild(document.createElement("div"));
  render(() => {
    // two columns of cards, each a keyed optimistic store over an async answer, and a count of a third
    const [todoAns] = createSignal(async () => await ask("fetch todo"), {
      loadingValue: null
    } as any);
    const [todo, setTodo] = createOptimisticStore(
      () => todoAns() ?? [],
      [] as Card[],
      { key: "id" } as any
    );
    const [doingAns] = createSignal(async () => await ask("fetch doing"), {
      loadingValue: null
    } as any);
    const [doing] = createOptimisticStore(
      () => doingAns() ?? [],
      [] as Card[],
      { key: "id" } as any
    );
    const [doneAns] = createSignal(async () => await ask("fetch done"), {
      loadingValue: null
    } as any);
    // the selected card and its checklist
    const [selected, setSelected] = createSignal<number | null>(4);
    const [items] = createOptimisticStore(
      () => (selected() == null ? [] : (async () => await ask("check " + selected()))()),
      [] as { id: number; text: string }[],
      { key: "id" } as any
    );
    // toggling an item re-asks the checklist and the Done column
    const toggle = action(function* () {
      yield ask("toggle");
      refresh(items);
      refresh(doneAns);
    });
    // a move into To do, still waiting for the server
    const move = action(function* () {
      setTodo((rs: Card[]) => [...rs, { id: 3, title: "Review" }]);
      yield ask("move 3");
    });
    ops = { toggle, move, setSelected };
    const card = () =>
      todo.find((x: Card) => x.id == selected()) ?? doing.find((x: Card) => x.id == selected());
    return (
      <>
        <p>Done: {doneAns()?.length}</p>
        <div id="detail">
          <Show when={selected() != null} fallback={<p>select a card</p>}>
            <Show when={card()} fallback={<p>card not found</p>}>
              <h3>
                #{card()!.id} {card()!.title}
              </h3>
              <Loading fallback={<p>loading checklist</p>}>
                <Errored fallback={<p>checklist error</p>}>
                  <For each={items}>{it => <span>{it.text}</span>}</For>
                </Errored>
              </Loading>
            </Show>
          </Show>
        </div>
      </>
    );
  }, c);
  const seen: string[] = [];
  const log = (step: string) => seen.push(`${step}: ${c.querySelector("#detail")!.textContent}`);

  await tick();
  await land("fetch todo", [{ id: 2, title: "Fix login" }]);
  await land("fetch doing", [{ id: 4, title: "Deploy" }]);
  await land("fetch done", [{ id: 5, title: "Kickoff" }]);
  await land("check 4", [{ id: 41, text: "release" }]);
  log("card 4 selected");
  ops.toggle();
  await tick();
  ops.move();
  await tick();
  await land("toggle", {});
  log("toggle answered"); // now "check 4" and "fetch done" are out again, and "move 3"
  ops.setSelected(null);
  await tick();
  log("deselect");
  ops.setSelected(2);
  await tick();
  log("select card 2");
  await fail("check 2");
  log("checklist 2 fails");
  await land("fetch done", [{ id: 5, title: "Kickoff" }]);
  log("done answered");
  // The new selection is held with the toggle's re-asks: its branch, mounted by that held pass, waits
  // with it instead of joining the move's guess (F-7, F-1). It reveals whole: card 2 and its failed checklist.
  expect(seen).toEqual([
    "card 4 selected: #4 Deployrelease",
    "toggle answered: #4 Deployrelease",
    "deselect: #4 Deployrelease",
    "select card 2: #4 Deployrelease",
    "checklist 2 fails: #4 Deployrelease",
    "done answered: #2 Fix loginchecklist error"
  ]);
});
