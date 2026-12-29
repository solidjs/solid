/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 */
// #5721: content a held selection opens stays with it, also when all it read of
// the selection is a memo built with it: a guess it reads does not show it
// early, over the previous selection's items (F-7, F-1).
import { expect, test } from "vitest";
import {
  action,
  createMemo,
  createOptimisticStore,
  createSignal,
  flush,
  For,
  Loading,
  refresh,
  Show
} from "solid-js";
import { render } from "@solidjs/web";

const settle = async () => {
  for (let i = 0; i < 6; i++) {
    await new Promise(r => setTimeout(r));
    flush();
  }
};

test("a card opened by a guess over a held selection shows its own items", async () => {
  const waits: Record<string, (v?: any) => void> = {};
  const ask = (k: string) => new Promise<any>(r => (waits[k] = r));
  const land = (k: string, x?: any) => (waits[k](x), settle());
  let reorder!: () => void, move!: () => void, select!: (id: number) => void;

  function App() {
    const [answer] = createSignal<any>(() => ask("doing"), { loadingValue: null } as any);
    const [doing, setDoing] = createOptimisticStore<any>(() => answer() ?? [], []) as any;
    const [done, setDone] = createOptimisticStore<any>(() => ask("done"), []) as any;
    const [selected, setSelected] = createSignal<any>(null);
    const [items] = createSignal<any>(() => (selected() == null ? [] : ask("items")));
    select = setSelected;
    const reask = () => {
      refresh(answer);
      refresh(done);
    };
    reorder = action(function* () {
      yield ask("reorder");
      reask();
    });
    move = action(function* () {
      setDoing((l: any) => [...l, { id: 5 }]);
      setDone((l: any) => l.filter((r: any) => r.id !== 5));
      yield ask("move");
      reask();
    });
    const Detail = () => {
      const id = createMemo(() => selected());
      const has = (rows: any) => rows.findIndex((r: any) => r.id === id()) >= 0;
      return (
        <Show when={has(done) || has(doing)}>
          <h2>#{id()}</h2>
          <Loading on={selected()} fallback="loading items">
            <p>{items().length} items</p>
          </Loading>
        </Show>
      );
    };
    return (
      <main>
        <ul>
          <For each={doing}>{(c: any) => <li>{c.id}</li>}</For>
        </ul>
        <Show when={selected() != null}>
          <Detail />
        </Show>
      </main>
    );
  }
  const el = document.body.appendChild(document.createElement("div"));
  render(() => <App />, el);
  await settle();
  await land("doing", [{ id: 3 }, { id: 4 }]);
  reorder();
  await settle();
  await land("done", [{ id: 5 }]);
  await land("reorder"); // accepted: both lists are asked again
  select(5);
  await settle(); // held: its items and the lists are out
  move();
  await settle(); // guesses card 5 from Done to Doing
  await land("doing", [{ id: 3 }, { id: 4 }]);
  await land("done", [{ id: 5 }]);
  await land("items", [{ id: 51 }, { id: 52 }]);
  expect(el.innerHTML).not.toContain("0 items");
  await land("move");
  await land("doing", [{ id: 3 }, { id: 4 }, { id: 5 }]);
  await land("done", []);
  expect(el.innerHTML).toContain("2 items");
});
