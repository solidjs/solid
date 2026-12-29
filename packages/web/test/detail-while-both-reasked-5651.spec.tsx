/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 */
// #5651: the detail of the selected card, once per list, while an accepted move
// re-asks the lists. The new selection's detail reads a re-asked list, so it
// waits with the selection: the page shows one card's detail, whole (F-1, F-7).
import { expect, test } from "vitest";
import {
  action,
  createMemo,
  createOptimistic,
  createSignal,
  Errored,
  flush,
  For,
  refresh,
  Show
} from "solid-js";
import { render } from "@solidjs/web";

const tick = async () => {
  for (let i = 0; i < 6; i++) {
    await new Promise(r => setTimeout(r));
    flush();
  }
};

const has = (rows: any[], id: number) => rows.some(r => r.id === id);
const forms: Record<string, (p: any) => any> = {
  read: p => (
    <Show when={has(p.rows, p.id)}>
      <p>
        #{p.id} in {p.column}
      </p>
    </Show>
  ),
  memo: p => {
    const open = createMemo(() => has(p.rows, p.id));
    return (
      <Show when={open()}>
        <p>
          #{p.id} in {p.column}
        </p>
      </Show>
    );
  },
  "one text": p => (
    <Show when={has(p.rows, p.id)}>
      <p>{`#${p.id} in ${p.column}`}</p>
    </Show>
  )
};

const cases = [
  ...Object.keys(forms).map(form => ({ form, errored: false, inAction: false })),
  { form: "memo", errored: false, inAction: true },
  { form: "memo", errored: true, inAction: false },
  { form: "memo", errored: true, inAction: true }
];

for (const { form, errored, inAction } of cases)
  for (const doneFirst of [false, true])
    for (const both of [true, false])
      for (const landDoneFirst of [false, true])
        test(`${form}${errored ? " in Errored" : ""}, ${inAction ? "action" : "setter"}, ${doneFirst ? "done, todo" : "todo, done"}, ${both ? "both" : "done"} re-asked, ${landDoneFirst ? "done" : "todo"} lands first`, async () => {
          const waits: Record<string, (v?: any) => void> = {};
          const ask = (key: string) => new Promise<any>(r => (waits[key] = r));
          const land = (key: string, value?: any) => (waits[key](value), tick());
          const Pane = forms[form];
          let move!: () => void, select!: (id: number) => void;
          function App() {
            const [todoAnswer] = createSignal<any>(() => ask("todo"));
            const [done] = createSignal<any>(() => ask("done"), { loadingValue: [] } as any);
            const [todo, setTodo] = createOptimistic<any[]>(() => todoAnswer());
            const [selected, setSelected] = createSignal<number | null>(null);
            select = inAction
              ? action(function* (id: number) {
                  setSelected(id);
                })
              : setSelected;
            move = action(function* () {
              setTodo(l => [l[1], l[0]]);
              yield ask("move");
              if (both) refresh(todoAnswer);
              refresh(done);
            });
            const detail = (rows: () => any[], column: string) => {
              const pane = () => <Pane id={selected()} rows={rows()} column={column} />;
              return errored ? <Errored fallback={column + " failed"}>{pane()}</Errored> : pane();
            };
            return (
              <main>
                <For each={selected() === null ? [] : [selected()]}>
                  {() =>
                    doneFirst
                      ? [detail(done, "done"), detail(todo, "todo")]
                      : [detail(todo, "todo"), detail(done, "done")]
                  }
                </For>
              </main>
            );
          }
          const el = document.createElement("div");
          const dispose = render(() => <App />, el);
          const shown = () => [...el.querySelectorAll("p")].map(p => p.textContent).join(" & ");

          await tick();
          await land("todo", [{ id: 1 }, { id: 2 }]);
          move();
          await tick();
          select(1);
          await tick();
          await land("done", [{ id: 5 }]);
          await land("move");
          expect(shown()).toBe("#1 in todo");
          select(5);
          await tick();
          expect(["#1 in todo", "#5 in done"]).toContain(shown());
          for (const key of landDoneFirst ? ["done", "todo"] : ["todo", "done"]) {
            if (key === "todo" && !both) continue;
            await land(key, key === "done" ? [{ id: 5 }] : [{ id: 2 }, { id: 1 }]);
            expect(["#1 in todo", "#5 in done"]).toContain(shown());
          }
          expect(shown()).toBe("#5 in done");
          dispose();
        });
