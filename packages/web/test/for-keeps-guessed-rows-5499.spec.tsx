/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 */
import { test, expect } from "vitest";
import {
  For,
  Loading,
  Show,
  action,
  createOptimisticStore,
  createSignal,
  flush,
  refresh
} from "solid-js";
import { render } from "@solidjs/web";

type Card = { id: number; title: string; total: number };
type Item = { id: number; text: string };
const tick = async () => {
  for (let i = 0; i < 6; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

test("For keeps rows of guesses its store no longer has", async () => {
  // fake server: every ask waits until the test answers (or fails) it by key
  const waits = new Map<string, { res: (v: any) => void; rej: (e: any) => void }[]>();
  const ask = (key: string) =>
    new Promise<any>((res, rej) => {
      if (!waits.has(key)) waits.set(key, []);
      waits.get(key)!.push({ res, rej });
    });
  const answer = async (key: string, v: any) => {
    const rs = waits.get(key);
    if (!rs) throw new Error("not asked: " + key);
    waits.delete(key);
    for (const r of rs) r.res(structuredClone(v));
    await tick();
  };
  const fail = async (key: string) => {
    const rs = waits.get(key);
    if (!rs) throw new Error("not asked: " + key);
    waits.delete(key);
    for (const r of rs) r.rej(new Error("declined"));
    await tick();
  };
  let api: any;

  const el = document.body.appendChild(document.createElement("div"));
  render(() => {
    // a card list and the selected card's checklist, each a keyed optimistic store over an answer
    const [cardsAns] = createSignal<Card[] | null>(() => ask("cards"), {
      loadingValue: null
    } as any);
    const [cards, setCards] = createOptimisticStore(
      () => cardsAns() ?? [],
      [] as Card[],
      { key: "id" } as any
    );
    const [selected, setSelected] = createSignal<number | null>(null);
    const [itemsAns] = createSignal(() => (selected() == null ? [] : ask("items " + selected())));
    const [items, setItems] = createOptimisticStore(
      () => itemsAns(),
      [] as Item[],
      { key: "id" } as any
    );

    const swap = action(function* () {
      setCards((rs: Card[]) => [rs[1], rs[0]]);
      yield ask("swap");
      refresh(cardsAns);
    });
    const addCard = action(function* (title: string) {
      setCards((rs: Card[]) => [...rs, { id: -1, title, total: 0 }]);
      yield ask("add card");
      refresh(cardsAns);
    });
    // add an item to card 1 (at index 1): guess the row and the card's total
    const addItem = action(function* (tmp: number, text: string) {
      try {
        setItems((xs: Item[]) => [...xs, { id: tmp, text }]);
        setCards((d: Card[]) => {
          d[1].total = d[1].total + 1;
        });
        yield ask("add item " + text);
      } catch {}
      refresh(cardsAns);
    });
    api = { swap, addCard, addItem, setSelected };

    return (
      <div>
        <Show when={cards.find(c => c.id === selected())}>
          <Loading fallback={<p>loading</p>}>
            <For each={items}>{it => <span class="item">{it.text}</span>}</For>
            <p id="count">{items.length}</p>
          </Loading>
        </Show>
      </div>
    );
  }, el);
  const rows = () => [...el.querySelectorAll(".item")].map(e => e.textContent).join(",");
  const count = () => el.querySelector("#count")?.textContent;

  await tick();
  await answer("cards", [
    { id: 1, title: "spec", total: 2 },
    { id: 2, title: "login", total: 0 }
  ]);
  api.swap();
  await tick();
  api.setSelected(1);
  await tick();
  await answer("swap", {}); // re-asks cards
  api.addCard("new");
  await tick();
  await answer("items 1", [
    { id: 11, text: "outline" },
    { id: 12, text: "draft" }
  ]);
  api.addItem(-2, "docs");
  await tick();
  api.addItem(-3, "ship");
  await tick();
  expect([rows(), count()]).toEqual(["outline,draft,docs,ship", "4"]);
  await answer("cards", [
    { id: 2, title: "login", total: 0 },
    { id: 1, title: "spec", total: 2 }
  ]);
  await answer("add item docs", { id: 100, text: "docs" }); // re-asks cards
  await fail("add item ship");
  await answer("add card", { id: 10, title: "new" });
  await answer("cards", [
    { id: 2, title: "login", total: 0 },
    { id: 1, title: "spec", total: 3 },
    { id: 10, title: "new", total: 0 }
  ]);
  // every action has settled and nothing is in the air; the checklist was never re-asked, so its store is back to
  // the answer [outline, draft], and the count says 2 ...
  expect(waits.size).toBe(0);
  expect(count()).toBe("2");
  // ... but the For still shows the two guessed rows
  expect(rows()).toBe("outline,draft"); // fails: "outline,draft,docs,ship"
});
