import { expect, it, vi } from "vitest";
import {
  action,
  createOptimisticStore,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  refresh
} from "../src/index.js";
import { transactions } from "../src/core/scheduler.js";

const tick = () => new Promise<void>(r => setTimeout(r, 0));

async function editAndUnmount() {
  let land!: () => void;
  let save!: () => Promise<unknown>;
  const dispose = createRoot(d => {
    const [list, setList] = createOptimisticStore<number[]>(
      () => new Promise<number[]>(r => (land = () => r([1]))),
      []
    );
    createRenderEffect(
      () => list.length,
      () => {}
    );
    save = action(function* () {
      setList(l => void l.push(2));
      yield Promise.resolve();
      refresh(list);
    });
    return d;
  });
  const settle = async () => {
    land();
    await tick();
    flush();
  };
  flush();
  await settle();
  const saved = save();
  flush();
  await saved;
  flush();
  await settle();
  dispose();
  flush();
  await tick();
}

it("an unmounted optimistic store leaves nothing for later commits to check", async () => {
  const [count, setCount] = createSignal(0);
  const dispose = createRoot(d => {
    createRenderEffect(count, () => {});
    return d;
  });
  flush();
  for (let i = 0; i < 5; i++) await editAndUnmount();
  setCount(1);
  flush();
  const checks = vi.spyOn(transactions, "some");
  setCount(2);
  flush();
  expect(checks).not.toHaveBeenCalled();
  checks.mockRestore();
  dispose();
});
