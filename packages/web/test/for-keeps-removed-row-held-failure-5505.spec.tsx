/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 */
import { test, expect } from "vitest";
import {
  Errored,
  For,
  Show,
  action,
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

test("For keeps a row its keyed optimistic store removed, after a held failed re-ask", async () => {
  // fake server: every ask waits until the test answers (or fails) it by key
  const waits = new Map<string, { res: (v: any) => void; rej: (e: any) => void }[]>();
  const ask = (key: string) =>
    new Promise<any>((res, rej) => {
      if (!waits.has(key)) waits.set(key, []);
      waits.get(key)!.push({ res, rej });
    });
  const settle = async (key: string, v: any, ok = true) => {
    const rs = waits.get(key);
    if (!rs) throw new Error("not asked: " + key);
    waits.delete(key);
    for (const r of rs) ok ? r.res(structuredClone(v)) : r.rej(new Error("declined"));
    await tick();
  };
  let api: any;

  const el = document.body.appendChild(document.createElement("div"));
  render(() => {
    // a card list: a keyed optimistic store over an async answer; plus one other async answer
    const [cardsAns] = createSignal<Card[] | null>(() => ask("cards"), {
      loadingValue: null
    } as any);
    const [cards, setCards] = createOptimisticStore(
      () => cardsAns() ?? [],
      [] as Card[],
      { key: "id" } as any
    );
    const [other] = createSignal<string | null>(() => ask("other"), { loadingValue: null } as any);

    // an action guesses a row's title, then re-asks both answers
    const rename = action(function* (id: number, title: string) {
      setCards((rs: Card[]) => rs.map(c => (c.id === id ? { ...c, title } : c)));
      try {
        yield ask("rename");
      } catch {}
      refresh(cardsAns);
      refresh(other);
    });
    // another guesses a row away
    const remove = action(function* (id: number) {
      setCards((rs: Card[]) => rs.filter(c => c.id !== id));
      try {
        yield ask("remove");
      } catch {}
      refresh(cardsAns);
    });
    api = { rename, remove };

    return (
      <Errored fallback={<p>error</p>}>
        <h2 id="count">{cards.length}</h2>
        <Show when={cardsAns() != null}>
          <For each={cards}>{c => <span class="card">{c.title}</span>}</For>
        </Show>
        <p>{other()}</p>
      </Errored>
    );
  }, el);
  const rows = () => [...el.querySelectorAll(".card")].map(e => e.textContent).join(",");
  const count = () => el.querySelector("#count")?.textContent;

  await tick();
  await settle("other", "x");
  await settle("cards", [
    { id: 1, title: "spec" },
    { id: 2, title: "login" }
  ]);
  expect([count(), rows()]).toEqual(["2", "spec,login"]);
  api.rename(1, "SPEC");
  await tick();
  await settle("rename", {}); // re-asks cards and other
  await settle("cards", null, false); // the cards re-ask fails; other is still out, so the action holds
  expect([count(), rows()]).toEqual(["2", "SPEC,login"]);
  api.remove(2);
  await tick();
  // the store has one row and says so, but the For still shows both
  expect([count(), rows()]).toEqual(["1", "SPEC"]); // fails: ["1", "SPEC,login"]
});
