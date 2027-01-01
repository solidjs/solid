import { expect, it } from "vitest";
import {
  createEffect,
  createMemo,
  createRoot,
  createSignal,
  flush,
  onCleanup,
  untrack
} from "../src/index.js";

it("reads the last value of an owned memo when disposing its branch during a refetch", () => {
  const [open, setOpen] = createSignal(true);
  const [refetch, setRefetch] = createSignal(false);
  const pending = new Promise<string>(() => {});
  const label = createMemo(() => (refetch() ? pending : "Ready"));
  const values: string[] = [];

  const dispose = createRoot(dispose => {
    const branch = createMemo(() => {
      if (!open()) return;
      const options = createMemo(() => ({ label: label() }));
      createEffect(
        () => options().label,
        () => {}
      );
      onCleanup(() => {
        values.push(untrack(options).label);
      });
      return "child";
    });
    createEffect(
      () => branch(),
      () => {}
    );
    return dispose;
  });

  try {
    flush();
    setRefetch(true);
    flush();
    setOpen(false);
    expect(() => flush()).not.toThrow();
    expect(values).toEqual(["Ready"]);
  } finally {
    dispose();
  }
});
