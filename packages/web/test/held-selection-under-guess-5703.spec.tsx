/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 */
// #5703: a guess re-runs the panel of the selection on screen, which a held
// selection is about to remove. It is still on screen, so it answers for the
// selection it shows, not for the held one (D-9, F-1).
import { expect, test } from "vitest";
import {
  action,
  createOptimistic,
  createOptimisticStore,
  createSignal,
  Errored,
  flush,
  For,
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

test("a guess does not show the held selection's answer beside the old selection", async () => {
  const waits: Record<string, (v?: any) => void> = {};
  const ask = (k: string) => new Promise<any>(r => (waits[k] = r));
  const land = (k: string, x?: any) => (waits[k](x), settle());
  let reask!: () => void, move!: () => void, select!: (id: number) => void;

  const inDone = (rows: { id: number }[], id: number) => rows.some(r => r.id === id);
  const Detail = (p: { id: number; done: { id: number }[] }) => (
    <Errored fallback="failed">
      <Show when={inDone(p.done, p.id)}>
        <b>{p.id} is in Done</b>
      </Show>
    </Errored>
  );
  function App() {
    const [doing, setDoing] = createOptimistic<any>(() => ask("doing"));
    const [done, setDone] = createOptimisticStore<any>(() => ask("done"), []) as any;
    const [selected, setSelected] = createSignal<any>(null);
    select = setSelected;
    reask = action(function* () {
      refresh(doing);
      refresh(done);
    });
    move = action(function* () {
      setDoing((l: any) => l.filter((r: any) => r.id !== 3));
      setDone((l: any) => {
        l.push({ id: 3 });
      });
      yield ask("move");
    });
    return (
      <main>
        <i>{doing().length}</i>
        <For each={selected() == null ? [] : [selected()]}>
          {() => <Detail id={selected()} done={done} />}
        </For>
      </main>
    );
  }
  const el = document.body.appendChild(document.createElement("div"));
  const dispose = render(() => <App />, el);
  await settle();
  await land("doing", [{ id: 3 }, { id: 4 }]);
  await land("done", [{ id: 5 }]);
  select(4);
  await settle();
  expect(el.innerHTML).not.toContain("is in Done");
  reask();
  await settle();
  select(5);
  await settle(); // held: Doing is still asked again
  await land("done", [{ id: 5 }]);
  expect(el.innerHTML).not.toContain("is in Done");
  move();
  await settle(); // guesses card 3 from Doing to Done
  expect(el.innerHTML).not.toContain("4 is in Done");
  await land("doing", [{ id: 3 }, { id: 4 }]);
  await land("move");
  await settle();
  expect(el.innerHTML).toContain("5 is in Done");
  dispose();
  el.remove();
});
