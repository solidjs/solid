/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 */
import { expect, test } from "vitest";
import { action, createMemo, createOptimistic, createSignal, flush, For } from "solid-js";
import { render } from "../src/index.js";

// A write adds a row whose data is loading, then a guess reorders the list. The
// guess's pass kept the write's row and showed it empty: some effect in the row had
// run, which passed for having been on screen. The row waits for its data (F-2).

const settle = async () => {
  for (let i = 0; i < 5; i++) {
    await new Promise(r => setTimeout(r));
    flush();
  }
};

for (const extra of [false, true])
  test(`a loading row stays off screen when a guess reorders the list${extra ? ", with a text effect in the row" : ""}`, async () => {
    let requests: (() => void)[] = [];
    const answer = async () => {
      for (const r of requests.splice(0)) r();
      await settle();
      return div.textContent;
    };
    const [items, setItems] = createSignal(["a"]);
    const [order, guessOrder] = createOptimistic<string[] | null>(null);
    const [count] = createSignal(0);
    const Detail = (props: { id: string }) => {
      const data = createMemo(
        () => new Promise<string>(r => requests.push(r.bind(null, "data " + props.id)))
      );
      return <i>[{data()}]</i>;
    };
    const div = document.createElement("div");
    const dispose = render(
      () => (
        <For each={order() ?? items()}>
          {id => (
            <p>
              {id}
              {extra ? count() : ""}
              <Detail id={id} />
            </p>
          )}
        </For>
      ),
      div
    );
    const n = extra ? "0" : "";
    flush();
    expect(await answer()).toBe(`a${n}[data a]`);
    const kept = div.firstChild;

    setItems(["a", "b"]);
    await settle();
    let end!: () => void;
    action(function* () {
      guessOrder(["b", "a"]);
      yield new Promise<void>(r => (end = r));
    })();
    await settle();
    expect(div.textContent).toBe(`a${n}[data a]`);
    expect(await answer()).toBe(`b${n}[data b]a${n}[data a]`);
    // The row that was on screen is the same one.
    expect(div.lastChild).toBe(kept);

    end();
    await settle();
    expect(await answer()).toBe(`a${n}[data a]b${n}[data b]`);
    expect(div.firstChild).toBe(kept);
    dispose();
  });
