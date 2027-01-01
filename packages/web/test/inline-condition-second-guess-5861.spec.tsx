/** @jsxImportSource @solidjs/web */
import { expect, test } from "vitest";
import { action, createMemo, createOptimistic, createSignal, flush, refresh } from "solid-js";
import { render } from "../src/index.js";

const tick = async () => {
  for (let i = 0; i < 6; i++) {
    await new Promise(r => setTimeout(r));
    flush();
  }
};

// #5861 (F-1, F-11).
test("a button in a row follows both guesses on another list", async () => {
  let land!: (v: number[]) => void;
  let refreshDoing!: () => void;
  let guess!: (change: (l: number[]) => number[]) => Promise<void>;

  const Move = (props: any) => <button disabled={props.blocked}>move to doing</button>;
  const App = () => {
    const [answer] = createSignal<number[]>(() => new Promise<number[]>(r => (land = r)), {
      loadingValue: []
    });
    const [doing, setDoing] = createOptimistic<number[]>(() => answer());
    const full = createMemo(() => doing().length >= 3);
    const props = { column: "todo" };
    refreshDoing = () => void refresh(answer);
    guess = action(function* (change: (l: number[]) => number[]) {
      setDoing(change);
      yield new Promise(() => {});
    });
    return (
      <>
        <Move blocked={full() && props.column === "todo"} />
        <p>{doing().join()}</p>
      </>
    );
  };

  const root = document.createElement("div");
  const dispose = render(() => <App />, root);
  const shown = () => [
    root.querySelector("p")!.textContent,
    root.querySelector("button")!.disabled
  ];
  flush();
  await tick();
  land([3, 4, 2]);
  await tick();
  expect(shown()).toEqual(["3,4,2", true]);

  refreshDoing();
  await tick();
  guess(l => l.filter(id => id !== 3));
  await tick();
  expect(shown()).toEqual(["4,2", false]);
  land([3, 4, 2]);
  await tick();
  guess(l => [...l, 8]);
  await tick();
  expect(shown()).toEqual(["4,2,8", true]);
  dispose();
});
