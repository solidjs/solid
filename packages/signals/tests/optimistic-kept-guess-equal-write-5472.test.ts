import { describe, test, expect } from "vitest";
import {
  action,
  createOptimistic,
  createRenderEffect,
  createRoot,
  createSignal,
  flush
} from "../src/index.js";

const settle = async () => {
  for (let i = 0; i < 4; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

function setup(plain: boolean) {
  const [saved, setSaved] = createSignal(0);
  const [view, setView] = plain ? createOptimistic(0) : createOptimistic(() => saved());
  const views: number[] = [];
  const dispose = createRoot(d => {
    createRenderEffect(view, v => void views.push(v));
    return d;
  });
  flush();
  const gates: ((ok: boolean) => void)[] = [];
  const save = action(function* (value: number) {
    setView(value);
    const ok = yield new Promise<boolean>(r => gates.push(r));
    if (ok) setSaved(value);
  });
  return { saved, views, gates, save, dispose, shown: () => views[views.length - 1] };
}

// #5472: A guesses 1, B guesses 2, A settles. In the memo form A's truth
// corrects B's shown guess into a kept guess (D-34): still on screen, but no
// longer flagged as a guess. C then guesses 2, equal to what the slot shows.
// D-33: same-slot writes from two holds entangle, and the slot reverts only
// when the last of them settles — C's equal guess must join, not be dropped.
describe("#5472 an equal guess over a kept guess joins its hold", () => {
  for (const plain of [false, true])
    for (const order of ["B then C", "C then B"])
      for (const okA of [true, false])
        for (const okB of [true, false])
          for (const okC of [true, false])
            test(`${plain ? "createOptimistic(0)" : "createOptimistic(() => saved())"}, ${order} settle, A ${okA ? "ok" : "fails"}, B ${okB ? "ok" : "fails"}, C ${okC ? "ok" : "fails"}`, async () => {
              const { gates, save, dispose, shown } = setup(plain);
              const a = save(1);
              flush();
              const b = save(2);
              flush();
              gates[0](okA);
              await a;
              await settle();
              expect(shown()).toBe(2);

              const c = save(2);
              flush();
              expect(shown()).toBe(2);

              const [first, second, pFirst, pSecond, okFirst, okSecond] =
                order === "B then C" ? [1, 2, b, c, okB, okC] : [2, 1, c, b, okC, okB];
              gates[first](okFirst);
              await pFirst;
              await settle();
              // The other action on the slot is still open: its guess stays.
              expect(shown()).toBe(2);

              gates[second](okSecond);
              await pSecond;
              await settle();
              const truth = okB || okC ? 2 : okA ? 1 : 0;
              expect(shown()).toBe(plain ? 0 : truth);
              dispose();
            });
});

test("#5472 a write equal to the truth with no guess on the slot stays a no-op", async () => {
  const [saved] = createSignal(3);
  const [view, setView] = createOptimistic(() => saved());
  let runs = 0;
  const dispose = createRoot(d => {
    createRenderEffect(view, () => void runs++);
    return d;
  });
  flush();
  let done!: () => void;
  const act = action(function* () {
    setView(3);
    yield new Promise<void>(r => (done = r));
  });
  const p = act();
  flush();
  expect(runs).toBe(1);
  done();
  await p;
  await settle();
  expect(runs).toBe(1);
  expect(view()).toBe(3);
  dispose();
});

test("#5472 a guess on another slot settles on its own while C is open", async () => {
  const [saved, setSaved] = createSignal(0);
  const [other, setOther] = createSignal(0);
  const [view, setView] = createOptimistic(() => saved());
  const [oview, setOview] = createOptimistic(() => other());
  const seen: { v?: number; o?: number } = {};
  const dispose = createRoot(d => {
    createRenderEffect(view, v => void (seen.v = v));
    createRenderEffect(oview, v => void (seen.o = v));
    return d;
  });
  flush();
  const gates: ((ok: boolean) => void)[] = [];
  const save = action(function* (value: number) {
    setView(value);
    const ok = yield new Promise<boolean>(r => gates.push(r));
    if (ok) setSaved(value);
  });
  const saveOther = action(function* (value: number) {
    setOview(value);
    yield new Promise<boolean>(r => gates.push(r));
    setOther(value);
  });
  const a = save(1);
  flush();
  const b = save(2);
  flush();
  gates[0](true);
  await a;
  await settle();
  const c = save(2);
  flush();
  const d = saveOther(5);
  flush();
  expect(seen).toEqual({ v: 2, o: 5 });

  gates[3](true);
  await d;
  await settle();
  expect(other()).toBe(5);
  expect(seen).toEqual({ v: 2, o: 5 });

  gates[1](false);
  await b;
  await settle();
  expect(seen).toEqual({ v: 2, o: 5 });
  gates[2](true);
  await c;
  await settle();
  expect(seen).toEqual({ v: 2, o: 5 });
  dispose();
});
