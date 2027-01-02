import { expect, it } from "vitest";
import {
  createContext,
  createEffect,
  createMemo,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  getContext,
  getOwner,
  mapArray,
  NotReadyError,
  onCleanup,
  setContext,
  untrack
} from "../src/index.js";

const never = new Promise<string>(() => {});

it("reads the last value of an owned memo when disposing its branch during a refetch", () => {
  const [open, setOpen] = createSignal(true);
  const [refetch, setRefetch] = createSignal(false);
  const label = createMemo(() => (refetch() ? never : "Ready"));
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

it.each([true, false])(
  "reads the last value of a memo that outlives the disposed branch (untrack: %s)",
  wrap => {
    const [open, setOpen] = createSignal(true);
    const [refetch, setRefetch] = createSignal(false);
    const label = createMemo(() => (refetch() ? never : "Ready"));
    const values: string[] = [];

    const dispose = createRoot(dispose => {
      const branch = createMemo(() => {
        if (!open()) return;
        onCleanup(() => values.push(wrap ? untrack(label) : label()));
        return "child";
      });
      createRenderEffect(
        () => [branch(), label()],
        () => {}
      );
      createRenderEffect(branch, () => {});
      return dispose;
    });

    flush();
    setRefetch(true);
    flush();
    setOpen(false);
    expect(() => flush()).not.toThrow();
    expect(values).toEqual(["Ready"]);
    dispose();
  }
);

it("still throws for a memo that never had a value", () => {
  const [open, setOpen] = createSignal(true);
  const label = createMemo(() => never);
  const errors: unknown[] = [];

  const dispose = createRoot(dispose => {
    const branch = createMemo(() => {
      if (!open()) return;
      onCleanup(() => {
        try {
          untrack(label);
        } catch (e) {
          errors.push(e);
        }
      });
      return "child";
    });
    createRenderEffect(branch, () => {});
    return dispose;
  });

  flush();
  setOpen(false);
  flush();
  expect(errors).toHaveLength(1);
  expect(errors[0]).toBeInstanceOf(NotReadyError);
  dispose();
});

it("reads what the screen shows, not a change still waiting for its request", () => {
  const [open, setOpen] = createSignal(true);
  const [id, setId] = createSignal(1);
  const item = createMemo(() => (id() === 1 ? "one" : never));
  const values: number[] = [];

  const dispose = createRoot(dispose => {
    const branch = createMemo(() => {
      if (!open()) return;
      onCleanup(() => values.push(untrack(id)));
      return "child";
    });
    createRenderEffect(branch, () => {});
    createRenderEffect(item, () => {});
    return dispose;
  });

  flush();
  setId(2);
  flush();
  setOpen(false);
  flush();
  expect(values).toEqual([1]);
  dispose();
});

it("keeps a removed row's context when the flush runs inside another owner", () => {
  const Ctx = createContext("default");
  const [rows, setRows] = createSignal([1, 2], { ownedWrite: true });
  const seen: unknown[] = [];
  const dispose = createRoot(dispose => {
    setContext(Ctx, "list");
    const mapped = mapArray(rows, r => {
      if (r === 1) onCleanup(() => seen.push([getContext(Ctx), getOwner() !== null]));
      return r;
    });
    createRenderEffect(mapped, () => {});
    return dispose;
  });
  flush();
  createRoot(() => {
    setContext(Ctx, "other");
    setRows([2]);
    flush();
  });
  expect(seen).toEqual([["list", true]]);
  dispose();
});
