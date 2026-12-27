/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 */
import { expect, test } from "vitest";
import { action, createOptimistic, createSignal, flush, For, onSettled, refresh } from "solid-js";
import { render } from "@solidjs/web";

// #5701: rows a finished action gives back are drawn whole, also when
// `onSettled` asks for the list again and another row is closed meanwhile.

const tick = async () => {
  for (let i = 0; i < 6; i++) {
    await new Promise(r => setTimeout(r));
    flush();
  }
};

for (const keyed of [true, false])
  for (const settled of [true, false])
    test(`closing a row while the list is asked again never draws a blank row (keyed ${keyed}, ${settled ? "onSettled" : "in the action"})`, async () => {
      const waits: Record<string, (v?: any) => void> = {};
      const ask = (key: string) => new Promise<any>(r => (waits[key] = r));
      const land = (key: string, value?: any) => (waits[key](value), tick());
      let close!: (id: number) => void;
      function App() {
        const [answer] = createSignal<any>(() => ask("list"));
        const [rows, setRows] = createOptimistic<{ id: number }[]>(() => answer());
        close = action(function* (id: number) {
          setRows(list => list.filter(r => r.id !== id));
          yield ask("close " + id);
          if (settled)
            onSettled(() => {
              refresh(answer);
            });
          else refresh(answer);
        });
        return keyed ? (
          <For each={rows()}>{row => <p>row {row.id}</p>}</For>
        ) : (
          <For each={rows()} keyed={false}>
            {row => <p>row {row().id}</p>}
          </For>
        );
      }
      const el = document.createElement("div");
      const dispose = render(() => <App />, el);
      const shown = () => [...el.querySelectorAll("p")].map(p => p.textContent);

      await tick();
      await land("list", [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }]);
      close(1);
      await tick();
      close(2);
      await tick();
      expect(shown()).toEqual(["row 3", "row 4"]);
      await land("close 1");
      await land("close 2");
      // `onSettled` runs after the guesses ended (F-11); a `refresh()` in the
      // action keeps them until the list answers.
      expect(shown()).toEqual(settled ? ["row 1", "row 2", "row 3", "row 4"] : ["row 3", "row 4"]);
      close(3);
      await tick();
      expect(shown()).toEqual(settled ? ["row 1", "row 2", "row 4"] : ["row 4"]);
      waits["close 3"]();
      await land("list", [{ id: 4 }]);
      await land("list", [{ id: 4 }]);
      expect(shown()).toEqual(["row 4"]);
      dispose();
    });
