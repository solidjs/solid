/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 */
// From claude/project-thread-pa6tia-combined (40947eeb), without its fixes.
// #5635: content a held selection is opening belongs to that hold (F-7). A
// guess its condition reads does not carry it to the screen beside answers for
// the old selection (F-1).
import { afterEach, expect, test } from "vitest";
import { Show, action, createMemo, createOptimistic, createSignal, flush, refresh } from "solid-js";
import { render } from "@solidjs/web";

const tick = async () => {
  for (let i = 0; i < 6; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};
let dispose: (() => void) | undefined;
afterEach(() => {
  dispose?.();
  document.body.textContent = "";
});

const orders = [
  ["items3", "todo", "doing"],
  ["items3", "doing", "todo"],
  ["todo", "items3", "doing"],
  ["todo", "doing", "items3"],
  ["doing", "todo", "items3"]
];
const answers: Record<string, unknown> = {
  todo: [1, 2],
  doing: [4, 3],
  items3: ["a", "b"]
};

for (const guessFirst of [true, false])
  for (const memo of [true, false])
    for (const order of orders)
      test(`${order.join(", ")}; ${memo ? "a memo of the key" : "the key read directly"}; ${guessFirst ? "guess" : "todo"} read last`, async () => {
        const waits: Record<string, (v?: unknown) => void> = {};
        const ask = (k: string) =>
          new Promise<any>(r => {
            waits[k] = r;
          });
        const land = async (k: string) => {
          waits[k](answers[k]);
          await tick();
        };
        let save!: () => unknown;
        let select!: (id: number) => void;
        const el = document.body.appendChild(document.createElement("div"));
        dispose = render(() => {
          const [selected, setSelected] = createSignal<number | null>(null);
          select = id => void setSelected(id);
          const todo = createMemo<number[]>(() => ask("todo"));
          const [doing, setDoing] = createOptimistic<number[]>(() => ask("doing"));
          const items = createMemo<string[]>(() =>
            selected() == null ? [] : ask("items" + selected())
          );
          save = action(function* () {
            setDoing(l => [...l].reverse());
            yield ask("save");
            refresh(todo);
            refresh(doing);
          });
          const Detail = () => {
            const id = memo ? createMemo(() => selected()!) : () => selected()!;
            const inTodo = () => todo().includes(id());
            const inDoing = () => doing().includes(id());
            return (
              <Show when={guessFirst ? inTodo() || inDoing() : inDoing() && !inTodo()}>
                <p>
                  {id()}: {items().length} items
                </p>
              </Show>
            );
          };
          return (
            <main>
              <b>{doing().join()} </b>
              <Show when={selected() != null} fallback="nothing selected">
                <Detail />
              </Show>
            </main>
          );
        }, el);
        await tick();
        waits.todo([1, 2]);
        waits.doing([3, 4]);
        await tick();
        expect(el.textContent).toBe("3,4 nothing selected");
        void save();
        await tick();
        waits.save();
        await tick();
        select(3);
        await tick();
        for (const key of order) {
          expect(["4,3 nothing selected", "4,3 3: 2 items"]).toContain(el.textContent);
          await land(key);
        }
        expect(el.textContent).toBe("4,3 3: 2 items");
      });
