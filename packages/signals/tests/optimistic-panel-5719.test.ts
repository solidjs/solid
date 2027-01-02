import { expect, it } from "vitest";
import {
  action,
  createMemo,
  createOptimistic,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  latest
} from "../src/index.js";

it("flush settles when an optimistic panel reads the action's held write (D-1, D-25)", async () => {
  const request = Promise.withResolvers<string>();
  const save = Promise.withResolvers<void>();
  const [id, setId] = createSignal(0);
  const [open, setOpen] = createOptimistic(false);
  const dispose = createRoot(dispose => {
    const data = createMemo(() => request.promise);
    const panel = createMemo(() => {
      if (!latest(open)) return;
      createRenderEffect(
        createMemo(() => id()),
        () => {}
      );
      createRenderEffect(data, () => {});
    });
    createRenderEffect(panel, () => {});
    return dispose;
  });
  flush();

  const done = action(function* () {
    setOpen(true);
    setId(1);
    yield save.promise;
  })();
  flush();
  expect(open()).toBe(true);
  expect(id()).toBe(0);
  expect(latest(id)).toBe(1);

  request.resolve("ready");
  save.resolve();
  await done;
  flush();
  expect(id()).toBe(1);
  expect(open()).toBe(false);
  dispose();
});
