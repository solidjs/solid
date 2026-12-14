// What `latest`/`isPending` answer is their thunk's of this run: nothing an earlier run's
// thunk found is kept for a later one (a source switched, a captured value, a conditional call).
import { expect, test } from "vitest";
import {
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  isPending,
  latest,
  action,
  createMemo
} from "../src/index.js";
test("latest of a source chosen by a signal follows the choice", () => {
  const [select, setSelect] = createSignal(false);
  const [a, setA] = createSignal(11);
  const [b, setB] = createSignal(22);
  const log: unknown[] = [];
  createRoot(() =>
    createRenderEffect(
      () => latest(select() ? b : a),
      v => void log.push(v)
    )
  );
  flush();
  setSelect(true);
  flush();
  setB(33);
  flush();
  setA(44);
  flush();
  expect(log).toEqual([11, 22, 33]);
});
test("latest of a thunk over a captured value uses this run's value", () => {
  const [k, setK] = createSignal(1);
  const sigs = [createSignal(10), createSignal(20), createSignal(30)];
  const log: unknown[] = [];
  createRoot(() =>
    createRenderEffect(
      () => {
        const i = k();
        return latest(() => sigs[i][0]());
      },
      v => void log.push(v)
    )
  );
  flush();
  setK(2);
  flush();
  sigs[2][1](31);
  flush();
  sigs[1][1](21);
  flush();
  expect(log).toEqual([20, 30, 31]);
});
test("a latest call made only on some runs does not shift the others", () => {
  const [on, setOn] = createSignal(false);
  const [a, setA] = createSignal(1);
  const [b, setB] = createSignal(2);
  const log: unknown[] = [];
  createRoot(() =>
    createRenderEffect(
      () => (on() ? latest(a) + ":" : "") + latest(b),
      v => void log.push(v)
    )
  );
  flush();
  setOn(true);
  flush();
  setB(3);
  flush();
  setA(4);
  flush();
  setOn(false);
  flush();
  setB(5);
  flush();
  expect(log).toEqual(["2", "1:2", "1:3", "4:3", "3", "5"]);
});
test("isPending of a source chosen by a signal asks the chosen one", async () => {
  const [sel, setSel] = createSignal(false);
  const [a] = createSignal(1);
  const [id, setId] = createSignal(0);
  let res!: (n: number) => void;
  const log: unknown[] = [];
  createRoot(() => {
    const data = createMemo(() => (id() === 0 ? 0 : new Promise<number>(r => (res = r))));
    createRenderEffect(data, () => {});
    createRenderEffect(
      () => isPending(sel() ? data : a),
      v => void log.push(v)
    );
  });
  flush();
  setId(1);
  flush();
  await 0;
  flush();
  setSel(true);
  flush();
  await 0;
  flush();
  res(1);
  for (let i = 0; i < 4; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
  expect(log).toEqual([false, true, false]);
});
