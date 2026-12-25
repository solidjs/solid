// #5649: disposing a root the running pass already parked re-inserts it at the
// head of `_pendingFirstChild`, linking it to itself; the commit's zombie walk
// then never leaves it.
import { expect, test } from "vitest";
import { createEffect, createRoot, createSignal, flush, onCleanup } from "../src/index.js";

test("#5649 disposing the previous run's child root from an effect's compute finishes the next flush", () => {
  const errors: unknown[] = [];
  const log: string[] = [];
  const [tick, setTick] = createSignal(0);
  createRoot(() => {
    createEffect(
      previous => {
        tick();
        previous?.();
        return createRoot(dispose => {
          onCleanup(() => log.push("root"));
          return dispose;
        });
      },
      { effect: () => {}, error: e => errors.push(e) }
    );
  });
  flush();
  expect(errors).toEqual([]);
  expect(log).toEqual([]);

  setTick(1);
  flush();
  expect(errors).toEqual([]);
  expect(log).toEqual(["root"]);

  setTick(2);
  flush();
  expect(errors).toEqual([]);
  expect(log).toEqual(["root", "root"]);
});

test("#5649 disposing the same child root twice in one pass cleans it up once", () => {
  const errors: unknown[] = [];
  let cleanups = 0;
  const [tick, setTick] = createSignal(0);
  createRoot(() => {
    createEffect(
      () => {
        tick();
        const dispose = createRoot(d => {
          onCleanup(() => cleanups++);
          return d;
        });
        dispose();
        dispose();
        return 0;
      },
      { effect: () => {}, error: e => errors.push(e) }
    );
  });
  flush();
  expect(errors).toEqual([]);
  expect(cleanups).toBe(1);

  setTick(1);
  flush();
  expect(errors).toEqual([]);
  expect(cleanups).toBe(2);
});

test("#5649 disposing several child roots parked by one pass cleans each up once", () => {
  const errors: unknown[] = [];
  const log: string[] = [];
  const [tick, setTick] = createSignal(0);
  createRoot(() => {
    createEffect(
      previous => {
        tick();
        previous?.();
        const a = createRoot(dispose => {
          onCleanup(() => log.push("a"));
          return dispose;
        });
        const b = createRoot(dispose => {
          onCleanup(() => log.push("b"));
          return dispose;
        });
        return () => {
          a();
          b();
        };
      },
      { effect: () => {}, error: e => errors.push(e) }
    );
  });
  flush();
  expect(errors).toEqual([]);

  setTick(1);
  flush();
  expect(errors).toEqual([]);
  expect(log.sort()).toEqual(["a", "b"]);
});
