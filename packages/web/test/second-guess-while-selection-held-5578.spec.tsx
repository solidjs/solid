/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 */
// #5578: a card is in a list and in the open panel. The selection moves and
// the panel holds on the next card's request. A guess on the list still shows
// at once (F-6): the request is the selection's, so only the selection waits
// for it, however the panel reads the list beside it.
import { expect, test } from "vitest";
import { Loading, action, createMemo, createOptimisticStore, createSignal, flush } from "solid-js";
import { render } from "@solidjs/web";

const tick = async () => {
  for (let i = 0; i < 6; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

type Reads = { id: number; inTodo: () => string; info: () => string };
const panels: Record<string, (p: Reads) => any> = {
  "separate bindings": p => (
    <>
      #{p.id} {p.inTodo()} {p.info()}
    </>
  ),
  "one binding": p => <>{`#${p.id} ${p.inTodo()} ${p.info()}`}</>,
  "a memo of both": p => {
    const line = createMemo(() => `#${p.id} ${p.inTodo()} ${p.info()}`);
    return <>{line()}</>;
  },
  "a memo of the list": p => {
    const inTodo = createMemo(() => p.inTodo());
    return <>{`#${p.id} ${inTodo()} ${p.info()}`}</>;
  }
};

test.each(Object.keys(panels))("a second guess shows while a selection is held: %s", async name => {
  const waits: Record<string, ((v?: any) => void)[]> = {};
  const ask = (key: string) => new Promise<any>(r => (waits[key] ??= []).push(r));
  const land = async (key: string, value?: any) => {
    for (const r of waits[key].splice(0)) r(value);
    await tick();
  };
  let add!: () => void, move!: (id: number) => void, select!: (id: number) => void;
  const el = document.createElement("div");
  const dispose = render(() => {
    const [todo, setTodo] = createOptimisticStore<{ id: number }[]>(
      () => [{ id: 1 }, { id: 2 }],
      []
    );
    const [doing, setDoing] = createOptimisticStore<{ id: number }[]>(() => [{ id: 3 }], []);
    const [selected, setSelected] = createSignal(2);
    select = setSelected;
    const info = createMemo(() => ask(`info${selected()}`));
    add = action(function* () {
      setTodo(d => [...d, { id: 9 }]);
      yield ask("add");
    });
    move = action(function* (id: number) {
      setTodo(d => d.filter(x => x.id !== id));
      setDoing(d => [...d, { id }]);
      yield ask("move");
    });
    const List = (p: { rows: { id: number }[] }) => <ul>{p.rows.map(x => x.id).join()}</ul>;
    return (
      <Loading fallback="wait">
        <List rows={todo} />
        <List rows={doing} />
        <i>
          {panels[name]({
            get id() {
              return selected();
            },
            inTodo: () => (todo.find(x => x.id === selected()) ? "in" : "out"),
            info
          })}
        </i>
      </Loading>
    );
  }, el);
  const screen = () =>
    [...el.querySelectorAll("ul, i")].map(x => x.textContent!.trim()).join(" | ");
  await tick();
  await land("info2", "two");
  add();
  await tick();
  select(3);
  await tick();
  expect(screen()).toBe("1,2,9 | 3 | #2 in two");
  move(2);
  await tick();
  expect(screen()).toBe("1,9 | 3,2 | #2 out two");
  await land("info3", "three");
  expect(screen()).toBe("1,9 | 3,2 | #3 out three");
  await land("move");
  await land("add");
  expect(screen()).toBe("1,2 | 3 | #3 out three");
  dispose();
});
