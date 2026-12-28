import { expect, test } from "vitest";
import {
  action,
  createErrorBoundary,
  createMemo,
  createOptimistic,
  createOptimisticStore,
  createProjection,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  refresh
} from "../src/index.js";

const tick = async () => {
  for (let i = 0; i < 6; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

// `answer` and `done` are asked again together, then a guess removes card 4.
// Every reader is in an error boundary.
function app() {
  const waits: Record<string, any> = {};
  const seen: Record<string, unknown> = {};
  const ask = (k: string) =>
    new Promise<any>((resolve, reject) => (waits[k] = { resolve, reject }));
  let again!: () => void, remove!: () => void, move!: () => void;
  createRoot(() => {
    const answer = createMemo<number[]>(() => ask("doing"));
    const done = createMemo<number[]>(() => ask("done"));
    const [step, setStep] = createSignal(0);
    const [doing, setDoing] = createOptimistic<number[]>(() => answer());
    const cards = () => doing().map(id => ({ id }));
    const rows = createProjection(cards, [] as { id: number }[], { key: "id" });
    const [store] = createOptimisticStore(cards, [] as { id: number }[], { key: "id" });
    again = () => (refresh(answer), refresh(done));
    move = () => setStep(1);
    remove = action(function* () {
      setDoing(l => l.filter(id => id !== 4));
      yield new Promise(() => {});
    });
    const ids = (l: { id: number }[]) => l.map(r => r.id).join();
    const show = (name: string, read: () => unknown) =>
      createRenderEffect(createErrorBoundary(read, () => "failed") as any, v => {
        seen[name] = v;
      });
    show("list", () => doing().join());
    show("rows", () => answer() && ids(rows));
    show("store", () => answer() && ids(store));
    show("step", () => step() >= 0 && answer() && ids(rows));
    show("done", () => done().join());
  });
  return { waits, seen, again: () => again(), remove: () => remove(), move: () => move() };
}
const all = (v: string) => ({ list: v, rows: v, store: v, step: v, done: "5" });

for (const [name, before] of [
  ["is still being asked", () => {}],
  ["failed, held by another answer", (a: any) => a.waits.doing.reject(new Error("no"))],
  ["is still being asked, after another write", (a: any) => a.move()]
] as [string, (a: any) => void][])
  test(`readers of an answer and rows show a guess while the answer ${name}`, async () => {
    const a = app();
    await tick();
    a.waits.doing.resolve([3, 4]);
    a.waits.done.resolve([5]);
    await tick();
    a.again();
    await tick();
    before(a);
    await tick();
    expect(a.seen).toEqual(all("3,4"));
    a.remove();
    await tick();
    expect(a.seen).toEqual(all("3"));
  });
