/**
 * Content reads a guess that shows and a guess that still waits. When the shown
 * one ends, the copy built for the waiting one was never on screen: that copy
 * goes, and the content on screen stays alive until something replaces it (F-2, D-34).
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
  onCleanup
} from "../src/index.js";

async function tick() {
  for (let i = 0; i < 4; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
}

it.each(["reverts", "is kept"])("content on screen is alive when a shown guess %s", async how => {
  const asks: (() => void)[] = [];
  const ends: (() => void)[] = [];
  let panel!: { size: number; page: number; live: boolean };
  let guessSize!: (v: number) => void, guessPage!: (v: number) => void;
  const dispose = createRoot(d => {
    const [realSize, setRealSize] = createSignal(0);
    const [guess, setSize] = createOptimistic<number | null>(null);
    const size = () => guess() ?? realSize();
    const [page, setPage] = createOptimistic(0);
    const data = createMemo(() => {
      const v = page();
      return new Promise<number>(r => asks.push(() => r(v)));
    });
    createRenderEffect(data, () => {});
    const content = createMemo(() => {
      const o = { page: page(), size: size(), live: true };
      onCleanup(() => (o.live = false));
      return o;
    });
    createRenderEffect(content, v => void (panel = v));
    guessSize = action(function* (v: number) {
      setSize(v);
      yield new Promise<void>(r => ends.push(r));
      if (how === "is kept") setRealSize(v);
    });
    guessPage = action(function* (v: number) {
      setPage(v);
      yield new Promise<void>(r => ends.push(r));
    });
    return d;
  });
  const answer = async () => {
    for (const a of asks.splice(0)) a();
    await tick();
  };
  flush();
  await answer();

  guessSize(1);
  flush();
  expect(panel).toEqual({ size: 1, page: 0, live: true });
  guessPage(1);
  await tick();
  expect(panel).toEqual({ size: 1, page: 0, live: true });

  ends[0]();
  await tick();
  expect(panel.page).toBe(0);
  expect(panel.live).toBe(true);

  await answer();
  const end = how === "reverts" ? 0 : 1;
  expect(panel).toEqual({ size: end, page: 1, live: true });
  ends[1]();
  await tick();
  await answer();
  expect(panel).toEqual({ size: end, page: 0, live: true });
  dispose();
  expect(panel.live).toBe(false);
});
