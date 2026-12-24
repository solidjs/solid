/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 */
// #5577: a guess on a list is out and the key switches. The switch is held
// with the guess (S-44), and so is the text the next key's content mounts,
// though it reads the guess: it has no screen of its own yet (F-7).
import { expect, test } from "vitest";
import { Show, action, createMemo, createOptimistic, createSignal, flush } from "solid-js";
import { render } from "../src/index.js";
import { createSignalStore } from "./signal-store.js";

const tick = async () => {
  for (let i = 0; i < 6; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

const contents: Record<string, (id: number, items: () => string) => any> = {
  fragment: (id, items) => (
    <>
      #{id} {items()}
    </>
  ),
  "a memo": (id, items) => {
    const line = createMemo(() => `#${id} ${items()}`);
    return <>{line()}</>;
  },
  "a function": (id, items) => () => `#${id} ${items()}`,
  element: (id, items) => (
    <b>
      #{id} {items()}
    </b>
  )
};

for (const kind of ["signal", "store"])
  test.each(Object.keys(contents))(`a keyed switch waits with the guess (${kind}): %s`, async c => {
    const waits: Record<string, ((v?: any) => void)[]> = {};
    const ask = (key: string) => new Promise<any>(r => (waits[key] ??= []).push(r));
    const land = async (key: string, value?: any) => {
      for (const r of waits[key].splice(0)) r(value);
      await tick();
    };
    let add!: () => void, select!: (id: number) => void;
    const el = document.createElement("div");
    const dispose = render(() => {
      const [selected, setSelected] = createSignal(1);
      select = setSelected;
      const fetchItems = () => ask(`items${selected()}`);
      let items: () => string, append: () => void;
      if (kind === "signal") {
        const [list, setList] = createOptimistic<string[]>(fetchItems);
        items = () => list().join();
        append = () => void setList(d => [...d, "new"]);
      } else {
        const [list, setList] = createSignalStore<string[]>(fetchItems, []);
        items = () => list.join();
        append = () => void setList(d => [...d, "new"]);
      }
      add = action(function* () {
        append();
        yield ask("add");
      });
      return (
        <>
          <b>{selected()}</b>
          <i>
            <Show when={selected()} keyed>
              {(id: any) => contents[c](id, items)}
            </Show>
          </i>
        </>
      );
    }, el);
    await tick();
    await land("items1", ["a"]);
    add();
    await tick();
    expect(el.textContent).toBe("1#1 a,new");
    select(2);
    await tick();
    expect(el.textContent).toBe("1#1 a,new");
    await land("items2", ["b"]);
    expect(el.textContent).toBe("1#1 a,new");
    await land("add");
    expect(el.textContent).toBe("2#2 b");
    dispose();
  });
