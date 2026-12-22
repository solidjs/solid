/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 */
import { test, expect } from "vitest";
import { Errored, For, Show, action, createOptimisticStore, createSignal, refresh } from "solid-js";
import { render } from "@solidjs/web";

type Card = { id: number; title: string };
const tick = async () => {
  for (let i = 0; i < 6; i++) await new Promise(r => setTimeout(r, 0));
};

test("a guess does not empty a detail inside <Errored> while a switch is held (#5543)", async () => {
  // a fake server: two columns of cards; every move is accepted
  const srv: Record<string, Card[]> = {
    "cards:todo": [
      { id: 1, title: "Write spec" },
      { id: 2, title: "Fix login" }
    ],
    "cards:doing": [
      { id: 3, title: "Review PR" },
      { id: 4, title: "Deploy" }
    ]
  };
  const waits = new Map<string, ((v: any) => void)[]>();
  const ask = (key: string) =>
    new Promise<any>(res => {
      if (!waits.has(key)) waits.set(key, []);
      waits.get(key)!.push(res);
    });
  const land = async (key: string) => {
    const rs = waits.get(key);
    if (!rs) throw new Error("not asked: " + key);
    waits.delete(key);
    if (key.startsWith("swap:")) srv["cards:" + key.slice(5)].reverse();
    for (const r of rs) r(structuredClone(srv[key] ?? {}));
    await tick();
  };

  let api: any;
  const el = document.body.appendChild(document.createElement("div"));
  render(() => {
    const column = (name: string) => {
      const [ans] = createSignal<Card[]>(() => ask("cards:" + name), { loadingValue: [] } as any);
      const [cards, setCards] = createOptimisticStore(
        () => ans(),
        [] as Card[],
        { key: "id" } as any
      );
      return { name, ans, cards, setCards };
    };
    const todo = column("todo"),
      doing = column("doing");
    const [selected, setSelected] = createSignal(4);
    // swap a column's two cards: guess, ask, re-ask both columns
    const swap = action(function* (c: typeof todo) {
      c.setCards((rs: Card[]) => [rs[1], rs[0]]);
      yield ask("swap:" + c.name);
      refresh(todo.ans);
      refresh(doing.ans);
    });
    api = { todo, doing, swap, setSelected };
    const find = (id: number) =>
      todo.cards.find(c => c.id === id) ?? doing.cards.find(c => c.id === id);
    return (
      <section id="detail">
        <Show when={selected()}>
          <For each={[selected()]}>
            {(id: number) => (
              <div>
                <Errored fallback={<p>error</p>}>
                  <Show when={find(id)} fallback={<p>no such card</p>}>
                    <h2>
                      #{id} {find(id)?.title}
                    </h2>
                  </Show>
                </Errored>
              </div>
            )}
          </For>
        </Show>
      </section>
    );
  }, el);
  const detail = () => el.querySelector("#detail")!.textContent;

  await tick();
  await land("cards:todo");
  await land("cards:doing");
  expect(detail()).toBe("#4 Deploy");
  api.swap(api.doing);
  await tick();
  await land("swap:doing"); // accepted: both columns are re-asked
  api.setSelected(3);
  await tick(); // select #3 while the re-asks are out
  expect(detail()).toBe("#4 Deploy"); // the switch is held: fine
  api.swap(api.todo);
  await tick(); // swap the To do cards; #3 and #4 are both in Doing
  const after = detail();
  await land("cards:todo");
  await land("cards:doing");
  await land("swap:todo");
  await land("cards:todo");
  await land("cards:doing");
  expect(detail()).toBe("#3 Review PR");
  // may stay on #4 or show #3, but never nothing
  expect(after).toMatch(/^#(4 Deploy|3 Review PR)$/);
});
