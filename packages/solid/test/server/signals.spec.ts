/** @vitest-environment node */
import { describe, expect, test, vi } from "vitest";
import {
  createRoot,
  createSignal,
  createMemo,
  createDeferred,
  createEffect,
  createRenderEffect,
  createTrackedEffect,
  createReaction,
  createStore,
  createOptimistic,
  createOptimisticStore,
  createProjection,
  reconcile,
  deep,
  mapArray,
  repeat,
  createContext,
  useContext,
  children,
  getOwner,
  runWithOwner,
  untrack,
  flush,
  isDisposed,
  isPending,
  latest,
  refresh,
  action,
  onSettled,
  getObserver,
  onCleanup,
  isEqual,
  flatten,
  NotReadyError
} from "../../src/server/index.js";

import {
  createErrorBoundary,
  createLoadingBoundary,
  resetOwnerForRerun,
  NotReadyError as NotReadyErrorClass,
  type Owner
} from "../../src/server/signals.js";

// === createSignal ===
describe("Server createSignal", () => {
  test("creates and reads a plain signal", () => {
    const [value] = createSignal(5);
    expect(value()).toBe(5);
  });

  test("creates signal with undefined", () => {
    const [value] = createSignal<number>();
    expect(value()).toBeUndefined();
  });

  test("sets a plain signal", () => {
    const [value, setValue] = createSignal(5);
    expect(value()).toBe(5);
    setValue(10);
    expect(value()).toBe(10);
  });

  test("sets signal with functional updater", () => {
    const [value, setValue] = createSignal(5);
    setValue(prev => prev + 1);
    expect(value()).toBe(6);
  });

  test("computes a lazy signal once on first read", () => {
    createRoot(dispose => {
      let calls = 0;
      const [value] = createSignal(() => ++calls, { lazy: true });
      expect(calls).toBe(0);
      expect(value()).toBe(1);
      expect(value()).toBe(1);
      dispose();
    });
  });
});

// === createMemo ===
describe("Server createMemo", () => {
  test("creates and reads a memo", () => {
    createRoot(
      () => {
        const memo = createMemo(() => "Hello");
        expect(memo()).toBe("Hello");
      },
      { id: "test" }
    );
  });

  test("memo is eager by default", () => {
    createRoot(
      () => {
        let calls = 0;
        const memo = createMemo(() => {
          calls++;
          return 42;
        });
        // Should have already computed eagerly
        expect(calls).toBe(1);
        expect(memo()).toBe(42);
        expect(calls).toBe(1); // no recompute on read
      },
      { id: "test" }
    );
  });

  test("memo can be lazy", () => {
    createRoot(
      () => {
        let calls = 0;
        const memo = createMemo(
          () => {
            calls++;
            return 42;
          },
          { lazy: true }
        );
        expect(calls).toBe(0); // not computed yet
        expect(memo()).toBe(42);
        expect(calls).toBe(1); // computed on first read
        expect(memo()).toBe(42);
        expect(calls).toBe(1); // cached
      },
      { id: "test" }
    );
  });

  test("memo with defaulted prev", () => {
    createRoot(
      () => {
        const memo = createMemo((prev?: number) => (prev ?? 10) + 1);
        expect(memo()).toBe(11);
      },
      { id: "test" }
    );
  });

  test("memo throws NotReadyError for unresolved async", async () => {
    let resolve!: (v: string) => void;
    const p = new Promise<string>(r => (resolve = r));
    createRoot(
      () => {
        const memo = createMemo(() => p);
        expect(() => memo()).toThrow(NotReadyError);
      },
      { id: "test" }
    );
  });

  test("memo throws NotReadyError for unresolved async even with a defaulted prev", async () => {
    let resolve!: (v: string[]) => void;
    const p = new Promise<string[]>(r => (resolve = r));
    createRoot(
      () => {
        const memo = createMemo((prev = [] as string[]) => (void prev, p));
        expect(() => memo()).toThrow(NotReadyError);
      },
      { id: "test" }
    );
  });

  test("memo resolves async value", async () => {
    let resolve!: (v: string) => void;
    const p = new Promise<string>(r => (resolve = r));
    let memoFn!: () => string | undefined;
    createRoot(
      () => {
        memoFn = createMemo<string>(() => p);
      },
      { id: "test" }
    );
    resolve("done");
    await p;
    // After promise resolves, the value should be set and error cleared
    expect(memoFn()).toBe("done");
  });
});

// === createEffect ===
describe("Server createDeferred", () => {
  test("is createMemo: the server always waits (D-40)", () => {
    expect(createDeferred).toBe(createMemo);
  });
});

describe("Server createEffect", () => {
  test("runs compute but not effectFn on the server", () => {
    const compute = vi.fn(() => 1);
    const effectFn = vi.fn();
    createRoot(
      () => {
        createEffect(compute, effectFn);
      },
      { id: "test" }
    );
    expect(compute).toHaveBeenCalledTimes(1);
    expect(effectFn).not.toHaveBeenCalled();
  });

  test("ssrSource client skips both compute and effectFn", () => {
    const compute = vi.fn(() => 1);
    const effectFn = vi.fn();
    createRoot(
      () => {
        createEffect(compute, effectFn, { ssrSource: "client" });
      },
      { id: "test" }
    );
    expect(compute).not.toHaveBeenCalled();
    expect(effectFn).not.toHaveBeenCalled();
  });

  test("ssrSource server runs compute and skips effectFn", () => {
    const compute = vi.fn(() => 42);
    const effectFn = vi.fn();
    createRoot(
      () => {
        createEffect(compute, effectFn, { ssrSource: "server" });
      },
      { id: "test" }
    );
    expect(compute).toHaveBeenCalledTimes(1);
    expect(effectFn).not.toHaveBeenCalled();
  });
});

// === createRenderEffect ===
describe("Server createRenderEffect", () => {
  test("computes and runs effect once", () => {
    const compute = vi.fn(() => 42);
    const effectFn = vi.fn();
    createRoot(
      () => {
        createRenderEffect(compute, effectFn);
      },
      { id: "test" }
    );
    expect(compute).toHaveBeenCalledTimes(1);
    expect(effectFn).toHaveBeenCalledTimes(1);
    expect(effectFn).toHaveBeenCalledWith(42, undefined);
  });

  test("runs returned cleanup after compute cleanup and before parent cleanup", () => {
    const calls: string[] = [];
    const dispose = createRoot(dispose => {
      createRenderEffect(
        () => {
          onCleanup(() => calls.push("compute"));
          return 1;
        },
        () => () => calls.push("effect")
      );
      onCleanup(() => calls.push("parent"));
      return dispose;
    });

    expect(calls).toEqual([]);
    dispose();
    dispose();
    expect(calls).toEqual(["compute", "effect", "parent"]);
  });

  test("runs returned cleanup when apply disposes the root", () => {
    const calls: string[] = [];
    createRoot(dispose => {
      createRenderEffect(
        () => 1,
        () => {
          dispose();
          return () => calls.push("effect");
        }
      );
    });
    expect(calls).toEqual(["effect"]);
  });

  test("ssrSource client skips both compute and effectFn", () => {
    const compute = vi.fn(() => 42);
    const effectFn = vi.fn();
    createRoot(
      () => {
        createRenderEffect(compute, effectFn, { ssrSource: "client" });
      },
      { id: "test" }
    );
    expect(compute).not.toHaveBeenCalled();
    expect(effectFn).not.toHaveBeenCalled();
  });

  test("ssrSource server runs both compute and effectFn", () => {
    const compute = vi.fn(() => 42);
    const effectFn = vi.fn();
    createRoot(
      () => {
        createRenderEffect(compute, effectFn, { ssrSource: "server" });
      },
      { id: "test" }
    );
    expect(compute).toHaveBeenCalledTimes(1);
    expect(effectFn).toHaveBeenCalledTimes(1);
    expect(effectFn).toHaveBeenCalledWith(42, undefined);
  });

  test("defer: true skips the initial effect run but still computes (#2811)", () => {
    const compute = vi.fn(() => 42);
    const effectFn = vi.fn();
    createRoot(
      () => {
        createRenderEffect(compute, effectFn, { defer: true });
      },
      { id: "test" }
    );
    expect(compute).toHaveBeenCalledTimes(1);
    expect(effectFn).not.toHaveBeenCalled();
  });
});

// === createTrackedEffect ===
describe("Server createTrackedEffect", () => {
  test("is a no-op", () => {
    const compute = vi.fn();
    createRoot(
      () => {
        createTrackedEffect(compute);
      },
      { id: "test" }
    );
    expect(compute).not.toHaveBeenCalled();
  });
});

// === createReaction ===
describe("Server createReaction", () => {
  test("calls tracking function once", () => {
    const effectFn = vi.fn();
    const tracking = vi.fn();
    const track = createReaction(effectFn);
    track(tracking);
    expect(tracking).toHaveBeenCalledTimes(1);
    expect(effectFn).not.toHaveBeenCalled();
  });
});

// === createStore ===
describe("Server createStore", () => {
  test("creates and reads a store", () => {
    const [state] = createStore({ count: 0, name: "test" });
    expect(state.count).toBe(0);
    expect(state.name).toBe("test");
  });

  test("sets store values via setter", () => {
    const [state, setState] = createStore({ count: 0 });
    setState(s => {
      s.count = 5;
    });
    expect(state.count).toBe(5);
  });

  // Parity with the client: a setter returning a wrappable replacement is
  // adopted into the same root as a plain data operation (#3064).
  test("applies a returned replacement array, growing and shrinking (#3064)", () => {
    const [state, setState] = createStore<{ id: string }[]>([{ id: "x" }]);
    setState(draft => [...draft, { id: "y" }]);
    expect(state.length).toBe(2);
    expect(state[1].id).toBe("y");

    setState(() => [{ id: "z" }]);
    expect(state.length).toBe(1);
    expect(state[0].id).toBe("z");
  });

  test("applies a returned replacement object, dropping absent keys", () => {
    const [state, setState] = createStore<Record<string, number>>({ a: 1, b: 2 });
    setState(() => ({ a: 10, c: 3 }));
    expect(state.a).toBe(10);
    expect(state.c).toBe(3);
    expect("b" in state).toBe(false);
  });

  test("ignores non-wrappable and self returns", () => {
    const [state, setState] = createStore({ count: 1 });
    setState((() => 42) as any);
    expect(state.count).toBe(1);
    setState(s => s);
    expect(state.count).toBe(1);
  });
});

describe("Server createProjection", () => {
  test("deep projection drafts serve platform objects raw and still wrap classes", () => {
    class Counter {
      count = 0;
    }
    const timestamp = new Date("2024-02-29T00:00:00Z");
    const labels = new Map([["event", "Leap day"]]);
    const counter = new Counter();
    createRoot(dispose => {
      try {
        const view = createProjection(
          draft => {
            draft.label = `${draft.timestamp.getUTCFullYear()} ${draft.labels.get("event")}`;
            expect(draft.timestamp).toBe(timestamp);
            expect(draft.labels).toBe(labels);
            expect(draft.counter).not.toBe(counter);
            draft.counter.count++;
          },
          { timestamp, labels, counter, label: "" }
        );
        expect(view.label).toBe("2024 Leap day");
        expect(view.counter.count).toBe(1);
      } finally {
        dispose();
      }
    });
  });
});

// === Optimistic writes are no-ops on the server ===
// Client optimistic writes are masks that revert when their transition
// settles; server output is settled state, so the writes must not land —
// the old signal/store aliasing serialized optimistic masks as
// authoritative state.
describe("Server optimistic no-ops", () => {
  test("createOptimistic writes do not land", () => {
    const [value, setValue] = createOptimistic(1);
    setValue(2 as any);
    expect(value()).toBe(1);
  });

  test("createOptimistic never invokes updaters", () => {
    const [value, setValue] = createOptimistic(1);
    const updater = vi.fn(() => 2);
    setValue(updater as any);
    expect(updater).not.toHaveBeenCalled();
    expect(value()).toBe(1);
  });

  test("createOptimisticStore setters do not run or land", () => {
    const [state, setState] = createOptimisticStore<{ id: string }[]>([{ id: "x" }]);
    const setterFn = vi.fn((draft: { id: string }[]) => {
      draft.push({ id: "y" });
    });
    setState(setterFn);
    expect(setterFn).not.toHaveBeenCalled();
    expect(state.length).toBe(1);

    setState(() => [{ id: "z" }]);
    expect(state[0].id).toBe("x");
  });
});

// === reconcile ===
describe("Server reconcile", () => {
  test("reconciles plain objects in place and returns nothing", () => {
    const target = { a: 1, b: 2 };
    const result = reconcile({ a: 3, c: 4 })(target);
    expect(result).toBeUndefined();
    expect(target.a).toBe(3);
    expect((target as any).c).toBe(4);
    expect(target.b).toBeUndefined();
  });

  test("reconciles a nested draft through the store setter (#5379)", () => {
    const [store, setStore] = createStore({ item: { name: "before", extra: 1 } as any });
    setStore(s => {
      reconcile({ name: "after" })(s.item);
    });
    expect(store.item.name).toBe("after");
    expect(store.item.extra).toBeUndefined();
  });

  test("removes a key absent from the incoming object even when its value was undefined (#5599)", () => {
    const target: { a?: number; b: number } = { a: undefined, b: 1 };
    reconcile({ b: 1 })(target);
    expect(Object.keys(target)).toEqual(["b"]);
    expect("a" in target).toBe(false);
  });

  test("keeps an own key set to explicit undefined (#5599)", () => {
    const target: { a: number | undefined; b: number } = { a: 1, b: 2 };
    reconcile({ a: undefined, b: 2 })(target);
    expect(Object.keys(target)).toEqual(["a", "b"]);
    expect("a" in target).toBe(true);
    expect(target.a).toBeUndefined();
  });

  test("writes an explicit undefined key the target does not have (#5599)", () => {
    const target = { b: 1 } as { a?: number; b: number };
    reconcile({ a: undefined, b: 1 })(target);
    expect(Object.keys(target).sort()).toEqual(["a", "b"]);
    expect("a" in target).toBe(true);
    expect(target.a).toBeUndefined();
  });

  test("matches the client undefined-key semantics through a store setter (#5599)", () => {
    const [removed, setRemoved] = createStore<{ item: { a?: number; b: number } }>({
      item: { a: undefined, b: 1 }
    });
    setRemoved(s => {
      reconcile({ b: 1 })(s.item);
    });
    expect(Object.keys(removed.item)).toEqual(["b"]);
    expect("a" in removed.item).toBe(false);

    const [kept, setKept] = createStore<{ item: { a: number | undefined; b: number } }>({
      item: { a: 1, b: 2 }
    });
    setKept(s => {
      reconcile({ a: undefined, b: 2 })(s.item);
    });
    expect(Object.keys(kept.item)).toEqual(["a", "b"]);
    expect("a" in kept.item).toBe(true);
    expect(kept.item.a).toBeUndefined();
  });

  test("keeps an explicit undefined array element (#5599)", () => {
    const target: Array<number | undefined> = [1, 2];
    reconcile([1, undefined])(target);
    expect(target.length).toBe(2);
    expect(1 in target).toBe(true);
    expect(target[1]).toBeUndefined();
  });

  test("shrinks an array to the new length", () => {
    const target = [1, 2, 3];
    reconcile([4])(target);
    expect(target).toEqual([4]);
    expect(target.length).toBe(1);
  });

  test("shrinks a nested array in a store", () => {
    const [store, setStore] = createStore({ list: [{ id: 1 }, { id: 2 }, { id: 3 }] });
    setStore(s => {
      reconcile([{ id: 2 }])(s.list);
    });
    expect(store.list.length).toBe(1);
    expect(store.list[0].id).toBe(2);
  });

  test("shrinks a projection's array", () => {
    createRoot(
      () => {
        const seed = [
          { id: 1, done: false },
          { id: 2, done: true },
          { id: 3, done: false }
        ];
        const done = createProjection(
          draft => {
            reconcile(seed.filter(t => t.done))(draft);
          },
          seed.map(t => ({ ...t }))
        );
        expect(done.length).toBe(1);
        expect(done[0].id).toBe(2);
      },
      { id: "test" }
    );
  });
});

// === deep ===
describe("Server deep", () => {
  test("is identity", () => {
    const obj = { a: 1 } as any;
    expect(deep(obj)).toBe(obj);
  });
});

// === mapArray ===
describe("Server mapArray", () => {
  test("maps array items", () => {
    createRoot(
      () => {
        const mapped = mapArray(
          () => [1, 2, 3],
          (item, index) => `${item}-${index()}`
        );
        expect(mapped()).toEqual(["1-0", "2-1", "3-2"]);
      },
      { id: "test" }
    );
  });

  test("returns fallback for empty array", () => {
    createRoot(
      () => {
        const mapped = mapArray(
          () => [] as number[],
          item => item,
          { fallback: () => "empty" }
        );
        expect(mapped()).toEqual(["empty"]);
      },
      { id: "test" }
    );
  });

  test("returns fallback for null/false", () => {
    createRoot(
      () => {
        const mapped = mapArray(
          () => null,
          item => item,
          { fallback: () => "empty" }
        );
        expect(mapped()).toEqual(["empty"]);
      },
      { id: "test" }
    );
  });
});

// === repeat ===
describe("Server repeat", () => {
  test("repeats count times", () => {
    const result = repeat(
      () => 3,
      i => `item-${i}`
    );
    expect(result()).toEqual(["item-0", "item-1", "item-2"]);
  });

  test("repeats with from offset", () => {
    const result = repeat(
      () => 2,
      i => `item-${i}`,
      { from: () => 5 }
    );
    expect(result()).toEqual(["item-5", "item-6"]);
  });

  test("returns fallback for zero count", () => {
    const result = repeat(
      () => 0,
      i => i,
      { fallback: () => "none" }
    );
    expect(result()).toEqual(["none"]);
  });

  test("returns fallback for negative count", () => {
    const result = repeat(
      () => -1,
      i => i,
      { fallback: () => "none" }
    );
    expect(result()).toEqual(["none"]);
  });

  test("returns an empty array for negative count without a fallback", () => {
    const result = repeat(
      () => -1,
      i => i
    );
    expect(result()).toEqual([]);
  });
});

// === createErrorBoundary ===
describe("Server createErrorBoundary", () => {
  test("returns fn result when no error", () => {
    createRoot(
      () => {
        const result = createErrorBoundary(
          () => "ok",
          (err, reset) => `error: ${err()}`
        );
        expect(result()).toBe("ok");
      },
      { id: "test" }
    );
  });

  test("catches sync errors", () => {
    createRoot(
      () => {
        const result = createErrorBoundary(
          () => {
            throw new Error("boom");
          },
          (err: () => unknown, reset) => `caught: ${(err() as Error).message}`
        );
        expect(result()).toBe("caught: boom");
      },
      { id: "test" }
    );
  });

  test("catches errors thrown from createEffect on the server (#2777)", () => {
    createRoot(
      () => {
        const result = createErrorBoundary(
          () => {
            createEffect(
              () => {
                throw new Error("server effect boom");
              },
              () => {}
            );
            return "children";
          },
          (err: () => unknown) => `caught: ${(err() as Error).message}`
        );
        expect(result()).toBe("caught: server effect boom");
      },
      { id: "test" }
    );
  });
});

// === createLoadingBoundary ===
describe("Server createLoadingBoundary", () => {
  test("returns fn result when no async", () => {
    const result = createLoadingBoundary(
      () => "content",
      () => "loading"
    );
    expect(result()).toBe("content");
  });

  test("returns fallback when NotReadyError thrown", () => {
    const result = createLoadingBoundary(
      () => {
        throw new NotReadyErrorClass(Promise.resolve());
      },
      () => "loading"
    );
    expect(result()).toBe("loading");
  });
});

// === Utilities ===
describe("Server utilities", () => {
  test("untrack is identity", () => {
    const fn = () => 42;
    expect(untrack(fn)).toBe(42);
  });

  test("flush is no-op", () => {
    expect(() => flush()).not.toThrow();
  });

  test("isPending returns false for sync", () => {
    expect(isPending(() => 42)).toBe(false);
  });

  test("isPending propagates NotReadyError from ownerful initial async reads", () => {
    const source = Promise.resolve();
    expect(() =>
      isPending(() => {
        throw new NotReadyError(source);
      })
    ).toThrow(NotReadyError);
    expect(() =>
      isPending(() => {
        throw new NotReadyError(source);
      })
    ).toThrow(NotReadyError);
  });

  test("latest passes through", () => {
    expect(latest(() => 42)).toBe(42);
  });

  test("action passes through", () => {
    const fn = (x: number) => x + 1;
    expect(action(fn)).toBe(fn);
  });

  test("onSettled is no-op", () => {
    expect(() => onSettled(() => {})).not.toThrow();
  });

  test("getObserver returns null when not in computation", () => {
    expect(getObserver()).toBeNull();
  });

  test("isEqual works", () => {
    expect(isEqual(1, 1)).toBe(true);
    expect(isEqual(1, 2)).toBe(false);
  });
});

// === Context ===
describe("Server context", () => {
  test("createContext and useContext", () => {
    createRoot(
      () => {
        const Ctx = createContext("default");
        expect(useContext(Ctx)).toBe("default");
      },
      { id: "test" }
    );
  });

  test("default-less createContext throws when read outside a Provider", () => {
    createRoot(
      () => {
        const Ctx = createContext<number>();
        expect(() => useContext(Ctx)).toThrow();
      },
      { id: "test-throw" }
    );
  });

  test("an explicit undefined default is no default; the dev message says so (#4181)", () => {
    createRoot(
      () => {
        const Opt = createContext<string | undefined>(undefined, { name: "Opt" });
        expect(() => useContext(Opt)).toThrow(
          /^Context "Opt" has no provider above this read, and `createContext\(undefined\)` does not give it a default/
        );
        const Todos = createContext<number>();
        expect(() => useContext(Todos)).toThrow(
          /^Context has no provider above this read and no default value\./
        );
      },
      { id: "test-undefined-default" }
    );
  });
});

// === Owner / ID tree ===
describe("Server owner tree", () => {
  test("getOwner returns owner inside createRoot", () => {
    createRoot(
      () => {
        expect(getOwner()).not.toBeNull();
      },
      { id: "test" }
    );
  });

  test("getOwner returns null outside createRoot", () => {
    expect(getOwner()).toBeNull();
  });

  test("onCleanup registers without error", () => {
    createRoot(
      () => {
        expect(() => onCleanup(() => {})).not.toThrow();
      },
      { id: "test" }
    );
  });

  test("cleanup order is unwind: children before owner, later registrations before earlier (#3572)", () => {
    // Mirrors the client ruling: `disposeOwner` tears down the child chain,
    // then the owner's own list in reverse registration order.
    const order: string[] = [];
    let dispose!: () => void;
    createRoot(
      d => {
        dispose = d;
        onCleanup(() => order.push("A"));
        onCleanup(() => order.push("B"));
        createRoot(() => onCleanup(() => order.push("C")));
      },
      { id: "test" }
    );
    dispose();
    expect(order).toEqual(["C", "B", "A"]);
  });

  test("a throwing cleanup does not stop the walk; the first error is rethrown after (#4193)", () => {
    const order: string[] = [];
    let dispose!: () => void;
    let child!: Owner;
    createRoot(
      d => {
        dispose = d;
        onCleanup(() => order.push("A"));
        onCleanup(() => {
          throw new Error("owner threw");
        });
        createRoot(() => {
          child = getOwner()!;
          onCleanup(() => order.push("C"));
          onCleanup(() => {
            throw new Error("child threw");
          });
        });
        createRoot(() => onCleanup(() => order.push("D")));
      },
      { id: "test" }
    );
    expect(dispose).toThrow("child threw");
    expect(order).toEqual(["D", "C", "A"]);
    expect(isDisposed(child)).toBe(true);
  });

  test("a cleanup that disposes its own root during a rerun reset runs once (#3601)", () => {
    // Twin of the client `runDisposal` ruling: `disposeOwner` detaches the
    // list before running it. A rerun reset (`self=false`, the server's
    // recompute-disposal) doesn't mark the owner disposed, so a cleanup that
    // calls the root's `dispose()` re-enters the same owner mid-loop — with
    // the list still attached it ran every entry again.
    const log: string[] = [];
    let dispose!: () => void;
    let owner!: Owner;
    createRoot(
      d => {
        dispose = d;
        owner = getOwner()!;
        onCleanup(() => log.push("a"));
        onCleanup(() => {
          log.push("b");
          dispose();
        });
        onCleanup(() => log.push("c"));
      },
      { id: "test" }
    );
    resetOwnerForRerun(owner);
    expect(log).toEqual(["c", "b", "a"]);
  });

  test("a child cleanup that disposes the root runs once (#3601)", () => {
    let cleanups = 0;
    let dispose!: () => void;
    createRoot(
      d => {
        dispose = d;
        createRoot(() =>
          onCleanup(() => {
            cleanups++;
            dispose();
          })
        );
      },
      { id: "test" }
    );
    dispose();
    expect(cleanups).toBe(1);
  });

  test("disposing a parent does not dispose an owner recycled into another root", () => {
    let disposeParent!: () => void;
    let disposeChild!: () => void;
    let recycledOwner!: Owner;

    createRoot(dispose => {
      disposeParent = dispose;
      createRoot(childDispose => {
        disposeChild = childDispose;
      });
    });
    disposeChild();

    createRoot(() => {
      recycledOwner = getOwner()!;
    });
    disposeParent();

    expect(isDisposed(recycledOwner)).toBe(false);
  });
});
