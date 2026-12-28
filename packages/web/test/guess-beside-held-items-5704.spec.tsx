/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 */
// #5704: a guess on a list shows at once while a selection is held (F-6, F-11).
// The old selection's rows wait for the new one's items: that request is the
// selection's, also when its hold has taken the guess's, so it does not keep
// the guess off the screen.
import { expect, test } from "vitest";
import {
  action,
  createOptimisticStore,
  createSignal,
  createStore,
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

for (const toggles of [true, false])
  test(`moving a card takes it out of its old list while a selection is held (${toggles ? "rows with a Show" : "plain rows"})`, async () => {
    const waits: Record<string, (v?: any) => void> = {};
    const ask = (k: string) => new Promise<any>(r => (waits[k] = r));
    const land = (k: string, x?: any) => (waits[k](x), settle());
    let add!: () => void, move!: () => void, select!: (id: number) => void;

    const Detail = (p: any) => (
      <>
        <Show when={p.todo.length}>
          <Loading fallback="loading">
            <For each={p.items}>
              {(it: any) => (
                <span>
                  {toggles ? (
                    <Show when={!it.adding}>
                      <button>toggle</button>
                    </Show>
                  ) : (
                    it.text
                  )}
                </span>
              )}
            </For>
          </Loading>
        </Show>
        <Show when={p.loaded && !p.todo.some((r: any) => r.id === p.id)}>not in To do</Show>
      </>
    );
    function App() {
      const [answer] = createSignal<any>(() => ask("todo"), { loadingValue: null } as any);
      const [todo, setTodo] = createOptimisticStore<any>(() => answer() ?? [], []) as any;
      const [doing, setDoing] = createOptimisticStore<any>(() => [{ id: 9 }], []) as any;
      const [selected, setSelected] = createSignal<any>(null);
      const [items] = createStore<any>(
        () => (selected() == null ? [] : ask("items" + selected())),
        []
      ) as any;
      select = setSelected;
      add = action(function* () {
        setTodo((l: any) => [...l, { id: -1 }]);
        yield ask("add");
        refresh(answer);
      });
      move = action(function* () {
        setTodo((l: any) => l.filter((r: any) => r.id !== 1));
        setDoing((l: any) => [...l, { id: 1 }]);
        yield ask("move");
      });
      return (
        <main>
          <ul data-todo>
            <For each={todo}>{(c: any) => <li>{c.id}</li>}</For>
          </ul>
          <ul data-doing>
            <For each={doing}>{(c: any) => <li>{c.id}</li>}</For>
          </ul>
          <aside>
            <For each={selected() == null ? [] : [selected()]}>
              {() => <Detail id={selected()} todo={todo} items={items} loaded={answer() != null} />}
            </For>
          </aside>
        </main>
      );
    }
    const el = document.body.appendChild(document.createElement("div"));
    const dispose = render(() => <App />, el);
    const col = (n: string) =>
      [...el.querySelectorAll(`[data-${n}] li`)].map(p => p.textContent).join();
    await settle();
    await land("todo", [{ id: 1 }, { id: 2 }]);
    add();
    await settle(); // guesses a new card
    select(2);
    await settle();
    await land("items2", [{ id: 21, text: "a" }]);
    await land("add"); // To do is asked again; the answer is out
    select(3);
    await settle(); // held: its items are being asked
    expect(col("todo")).toBe("1,2,-1");
    move();
    await settle(); // guesses card 1 from To do to Doing
    expect(col("doing")).toBe("9,1");
    expect(col("todo")).toBe("2,-1");
    expect(el.querySelector("aside")!.textContent).toBe(toggles ? "toggle" : "a");
    await land("todo", [{ id: 1 }, { id: 2 }, { id: 4 }]);
    await land("items3", [{ id: 31, text: "b" }]);
    await land("move");
    expect(col("todo")).toBe("1,2,4");
    expect(col("doing")).toBe("9");
    expect(el.querySelector("aside")!.textContent).toBe(
      (toggles ? "toggle" : "b") + "not in To do"
    );
    dispose();
    el.remove();
  });
