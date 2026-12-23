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
  flush
} from "solid-js";
import { render } from "@solidjs/web";

type Card = { id: number; title: string };
type Item = { id: number; done: boolean };
const tick = async () => {
  for (let i = 0; i < 6; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

for (const reader of ["binding", "memo", "unread memo"])
  test(`#5548 a Loading mounted for a new key while a guess is out on an old row (${reader}) (F-3, F-4)`, async () => {
    const waits = new Map<string, (v: any) => void>();
    const ask = (key: string) => new Promise<any>(res => waits.set(key, res));
    const land = async (key: string, v: any) => {
      waits.get(key)!(v);
      waits.delete(key);
      await tick();
    };

    const shown = reader !== "unread memo";
    const pending = `#2 Fix login${shown ? "loading list" : "some items"}`;
    const Count = (props: { items: Item[] }) => {
      if (reader === "binding") return <p>{props.items.length} items</p>;
      const n = createMemo(() => props.items.length);
      return <p>{shown ? n() : "some"} items</p>;
    };
    let api: any;
    const el = document.body.appendChild(document.createElement("div"));
    const dispose = render(() => {
      const [todo, setTodo] = createOptimisticStore<Card[]>(() => ask("todo"), [], { key: "id" });
      const [doing, setDoing] = createOptimisticStore<Card[]>(() => ask("doing"), [], {
        key: "id"
      });
      const [sel, setSel] = createSignal(0);
      const [open, setOpen] = createSignal(true);
      const [items, setItems] = createOptimisticStore<Item[]>(
        () => (sel() === 0 ? [] : ask("list:" + sel())),
        [],
        { key: "id" }
      );
      const swap = action(function* () {
        setDoing(rs => [rs[1], rs[0]]);
        yield ask("swap");
      });
      const toggle = action(function* () {
        setItems(xs => {
          xs[0].done = true;
        });
        setDoing(rs => rs.map(r => ({ ...r })));
        yield ask("toggle");
      });
      const move = action(function* () {
        setDoing(rs => rs.filter(r => r.id !== 3));
        setTodo(rs => [...rs, { id: 3, title: "Review PR" }]);
        yield ask("move");
      });
      api = { swap, toggle, move, setSel, setOpen };
      const card = () => todo.find(c => c.id === sel()) ?? doing.find(c => c.id === sel()) ?? null;
      return (
        <section id="detail">
          <Show when={open() && sel()} fallback={<p>select a card</p>}>
            <Show when={card() !== null} fallback={<p>none</p>}>
              <h2>
                #{card()?.id} {card()?.title}
              </h2>
              <Loading on={sel()} fallback={<p>loading list</p>}>
                <Count items={items} />
              </Loading>
            </Show>
          </Show>
        </section>
      );
    }, el);
    const detail = () => el.querySelector("#detail")!.textContent;
    try {
      await tick();
      await land("todo", [
        { id: 1, title: "Write spec" },
        { id: 2, title: "Fix login" }
      ]);
      await land("doing", [
        { id: 3, title: "Review PR" },
        { id: 4, title: "Deploy" }
      ]);
      api.swap();
      await tick();
      api.setSel(4);
      await tick();
      await land("list:4", [{ id: 41, done: false }]);
      api.toggle();
      await tick();
      api.move();
      await tick();
      expect(detail()).toBe(`#4 Deploy${shown ? 1 : "some"} items`);
      api.setSel(0);
      await tick();
      expect(detail()).toBe("select a card");
      api.setSel(2);
      await tick();
      expect(detail()).toBe(pending);
      // Mounted again in a later flush, the list still unanswered.
      api.setOpen(false);
      await tick();
      api.setOpen(true);
      await tick();
      expect(detail()).toBe(pending);
      await land("list:2", [
        { id: 21, done: false },
        { id: 22, done: false }
      ]);
      expect(detail()).toBe(`#2 Fix login${shown ? 2 : "some"} items`);
      await land("swap", 0);
      await land("toggle", 0);
      await land("move", 0);
      expect(detail()).toBe(`#2 Fix login${shown ? 2 : "some"} items`);
    } finally {
      dispose();
      el.remove();
    }
  });
