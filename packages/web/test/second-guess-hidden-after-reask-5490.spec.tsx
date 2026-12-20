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

type Card = { id: number };
const tick = async () => {
  for (let i = 0; i < 6; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

test("second guess on a keyed optimistic store is not shown", async () => {
  // fake server: every ask waits until the test answers it by key
  const waits: Record<string, ((v: any) => void)[]> = {};
  const ask = (key: string) => new Promise<any>(res => (waits[key] ??= []).push(res));
  const answer = async (key: string, v: any) => {
    const rs = waits[key] ?? [];
    if (!rs.length) throw new Error("not asked: " + key);
    waits[key] = [];
    for (const r of rs) r(structuredClone(v));
    await tick();
  };
  let api: any;

  function Column(props: { ans: Card[] | null; cards: Card[]; flag?: number }) {
    return (
      <Show
        when={props.ans == null}
        fallback={
          <For each={props.cards}>{() => <button disabled={props.flag! < 0}>x</button>}</For>
        }
      >
        {null}
      </Show>
    );
  }

  function Board() {
    const [todoAns] = createSignal<Card[] | null>(() => ask("todo"), { loadingValue: null } as any);
    const [doingAns] = createSignal<Card[] | null>(() => ask("doing"), {
      loadingValue: null
    } as any);
    const [doneAns] = createSignal<Card[] | null>(() => ask("done"), { loadingValue: null } as any);
    const [todo] = createOptimisticStore(() => todoAns() ?? [], [] as Card[], { key: "id" } as any);
    const [doing, setDoing] = createOptimisticStore(
      () => doingAns() ?? [],
      [] as Card[],
      { key: "id" } as any
    );
    const [done] = createOptimisticStore(() => doneAns() ?? [], [] as Card[], { key: "id" } as any);
    const [selected, setSelected] = createSignal<number | null>(null);
    const move = action(function* (key: string, guess: () => void) {
      guess();
      yield ask(key);
      refresh(todoAns);
      refresh(doingAns);
      refresh(doneAns);
    });
    api = { doing, setDoing, setSelected, move };
    return (
      <div>
        <p data-testid="doing">{doing.map(x => x.id).join(",")}</p>
        <Column ans={todoAns()} cards={todo} flag={doingAns() === undefined ? -1 : doing.length} />
        <Column ans={doingAns()} cards={doing} />
        <Show
          when={selected() == null}
          fallback={(() => {
            const total = createMemo(() => (selected(), todo.length + doing.length + done.length));
            return <p>{total()}</p>;
          })()}
        >
          <p>select a card</p>
        </Show>
      </div>
    );
  }

  const el = document.body.appendChild(document.createElement("div"));
  render(() => <Board />, el);
  const shown = () => el.querySelector('[data-testid="doing"]')!.textContent;
  await tick();
  await answer("doing", [{ id: 3 }, { id: 4 }]);
  api.move("move 3", () => api.setDoing((rs: Card[]) => [rs[1], rs[0]]));
  await tick();
  expect(shown()).toBe("4,3");
  await answer("done", []);
  await answer("move 3", {}); // re-asks todo, doing and done; none answered below
  api.setSelected(5);
  await tick();
  api.move("add 5", () => api.setDoing((rs: Card[]) => [{ id: 5 }, ...rs]));
  await tick();
  expect(shown()).toBe("5,4,3");
  await answer("todo", [{ id: 1 }]);
  api.move("remove 5", () => api.setDoing((rs: Card[]) => rs.filter(x => x.id !== 5)));
  await tick();
  expect(api.doing.map((x: Card) => x.id).join(",")).toBe("4,3");
  expect(shown()).toBe("4,3"); // fails: screen stays "5,4,3"
});
