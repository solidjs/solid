/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 */
// #5622: a guess on a list is accepted, its refresh still out, and the
// selection moves to a card whose items are loading. A second guess on the
// list shows at once (F-6, F-11): the request is the selection's, so the items
// that wait for it do not keep the guess off the screen.
import { expect, test } from "vitest";
import {
  For,
  Show,
  action,
  createOptimistic,
  createProjection,
  createSignal,
  flush,
  refresh
} from "solid-js";
import { render } from "@solidjs/web";
import { createSignalStore } from "./signal-store.js";

const tick = async () => {
  for (let i = 0; i < 6; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

type Item = { id: number; hidden?: boolean };
type Panel = { selected: () => number | null; cards: () => number[]; items: Item[] };
const Items = (p: { items: Item[] }) => (
  <For each={p.items}>
    {it => (
      <Show when={!it.hidden}>
        <i>{it.id}</i>
      </Show>
    )}
  </For>
);
const panels: Record<string, (p: Panel) => any> = {
  "a list of the selection": p => (
    <For each={p.selected() == null ? [] : [p.selected()!]}>
      {() => (
        <Show when={p.cards().includes(p.selected()!)}>
          <Items items={p.items} />
        </Show>
      )}
    </For>
  ),
  "a keyed Show": p => (
    <Show when={p.selected()} keyed>
      {(id: number) => (
        <Show when={p.cards().includes(id)}>
          <Items items={p.items} />
        </Show>
      )}
    </Show>
  ),
  "a plain Show": p => (
    <Show when={p.selected() != null && p.cards().includes(p.selected()!)}>
      <Items items={p.items} />
    </Show>
  )
};
const stores: Record<string, (fn: () => any) => Item[]> = {
  "an optimistic store": fn => createSignalStore<Item[]>(fn, [], { key: "id" })[0],
  "a projection": fn => createProjection<Item[]>(fn, [], { key: "id" })
};

for (const panel of Object.keys(panels))
  for (const store of Object.keys(stores))
    test(`${panel}, ${store}: a second guess shows while the selection waits`, async () => {
      const waits: Record<string, (v?: any) => void> = {};
      const ask = (k: string) => new Promise<any>(r => (waits[k] = r));
      const land = (k: string, v?: any) => (waits[k](v), tick());
      let add!: () => unknown, remove!: (id: number) => unknown, select!: (id: number) => void;
      const el = document.createElement("div");
      const dispose = render(() => {
        const [cards, setCards] = createOptimistic<number[]>(() => ask("cards"));
        const [selected, setSelected] = createSignal<number | null>(null);
        select = setSelected;
        const items = stores[store](() => (selected() == null ? [] : ask("items" + selected())));
        add = action(function* () {
          setCards(c => [...c, 9]);
          yield ask("add");
          refresh(cards);
        });
        remove = action(function* (id: number) {
          setCards(c => c.filter(x => x !== id));
          yield ask("remove");
        });
        return (
          <>
            <p>
              {cards().join()} | {selected() ?? "-"}:{" "}
            </p>
            {panels[panel]({ selected, cards, items })}
          </>
        );
      }, el);
      await tick();
      await land("cards", [1, 2, 3]);
      add();
      await tick();
      select(2);
      await tick();
      await land("add");
      await land("items2", [{ id: 21 }]);
      expect(el.textContent).toBe("1,2,3,9 | 2: 21");
      select(3);
      await tick();
      expect(el.textContent).toBe("1,2,3,9 | 2: 21");
      remove(1);
      await tick();
      expect(el.textContent).toBe("2,3,9 | 2: 21");
      remove(9);
      await tick();
      expect(el.textContent).toBe("2,3 | 2: 21");
      await land("items3", [{ id: 31 }]);
      expect(el.textContent).toBe("2,3 | 3: 31");
      dispose();
    });
