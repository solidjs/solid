/**
 * A panel chooses by `isPending` between a waiting view and its content, and a
 * guess picks the page. The panel's run for the guess can be replaced by one for
 * the screen: the guess then waits for the run it is owed, so the heading never
 * names a page the panel does not show (F-1, F-2).
 */
import { expect, it } from "vitest";
import {
  action,
  createMemo,
  createOptimistic,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  isPending,
  mapArray,
  onCleanup
} from "../src/index.js";

async function tick() {
  for (let i = 0; i < 4; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
}

/** `gate` reads the request the panel's `isPending` asks about. */
function app(gate: (data: (() => unknown)[], page: () => number) => unknown, rows = false) {
  const asks: (() => void)[] = [],
    frames: string[] = [];
  let heading = 0,
    panel = { text: "", live: true },
    setPage!: (n: number) => void,
    reload!: () => void,
    guessPage!: (n: number, keep?: boolean) => () => void;
  const ask = (v: string) => new Promise<string>(r => asks.push(() => r(v)));
  const look = () => {
    const now = `${heading}: ${panel.text}${panel.live ? "" : " (cleaned up)"}`;
    if (frames[frames.length - 1] !== now) frames.push(now);
  };
  const dispose = createRoot(d => {
    const [saved, setSaved] = createSignal(1),
      [guess, setGuess] = createOptimistic<number | null>(null),
      [version, setVersion] = createSignal(0);
    const page = () => guess() ?? saved();
    const data = [0, 1, 2].map(n =>
      createMemo(() => (version(), n ? ask(`data${n}`) : (`data${n}` as any)))
    );
    setPage = setSaved;
    reload = () => setVersion(v => v + 1);
    guessPage = (n, keep) => {
      let end!: () => void;
      void action(function* () {
        setGuess(n);
        yield new Promise<void>(r => (end = r));
        if (keep) setSaved(n);
      })();
      return () => end();
    };
    createRenderEffect(page, v => void (heading = v));
    if (rows)
      createRenderEffect(
        mapArray(
          () => [1, 2],
          id => {
            const row = createMemo(() => ask(`${id} ${page()}`));
            createRenderEffect(row, () => {});
            return id;
          }
        ),
        () => {}
      );
    createRenderEffect(
      () => {
        const n = page(),
          view = { text: `waiting ${n}`, live: true };
        onCleanup(() => (view.live = false));
        if (!isPending(() => gate(data, page))) {
          view.text = `page ${n} empty`;
          const child = createMemo(() => {
            const shown = createMemo(() => data[rows ? page() : n]());
            return () => shown();
          });
          createRenderEffect(
            () => child()(),
            v => void (view.text = `page ${n} ${v}`)
          );
        }
        return view;
      },
      v => void (panel = v)
    );
    return d;
  });
  const answer = async () => {
    for (const a of asks.splice(0)) a();
    await tick();
    look();
  };
  return {
    frames,
    answer,
    act: (f: () => void) => (f(), flush(), look()),
    setPage: (n: number) => setPage(n),
    reload: () => reload(),
    guessPage: (n: number, keep?: boolean) => guessPage(n, keep),
    start: async () => {
      flush();
      for (let i = 0; i < 3; i++) await answer();
      frames.length = 0;
      look();
    },
    dispose
  };
}

it("keeps the heading with its panel when the data reloads during a guess", async () => {
  const a = app((data, page) => data[(page() + 1) % 3]());
  await a.start();
  a.act(() => (a.reload(), a.setPage(0)));
  let end!: () => void;
  a.act(() => (end = a.guessPage(2)));
  a.act(() => (a.reload(), a.setPage(0)));
  await a.answer();
  end();
  for (let i = 0; i < 3; i++) await a.answer();
  expect(a.frames).toEqual([
    "1: page 1 data1",
    "1: waiting 1",
    "2: page 2 data2",
    "0: page 0 data0"
  ]);
  a.dispose();
});

it("keeps the heading with its panel when a write confirms the guess", async () => {
  const a = app((data, page) => data[page()](), true);
  await a.start();
  let end!: () => void;
  a.act(() => (end = a.guessPage(2, true)));
  a.act(() => a.setPage(2));
  end();
  for (let i = 0; i < 3; i++) await a.answer();
  expect(a.frames).toEqual(["1: page 1 data1", "1: waiting 1", "2: page 2 data2"]);
  a.dispose();
});
