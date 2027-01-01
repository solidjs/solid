import { describe, expect, it, onTestFinished } from "vitest";
import {
  action,
  createLoadingBoundary,
  createMemo,
  createOptimistic,
  createProjection,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  getOwner,
  isPending,
  latest,
  NotReadyError,
  OBSERVE,
  onCleanup,
  refresh
} from "../src/index.js";
import { REACTIVE_ZOMBIE } from "../src/core/constants.js";
import { pendingNodes, transactions } from "../src/core/scheduler.js";
import type { Computed } from "../src/core/types.js";

function owned<T>(make: () => T) {
  return createRoot(dispose => {
    onTestFinished(() => {
      dispose();
      flush();
    });
    return { value: make(), dispose };
  });
}

function record<T>(read: () => T) {
  const seen: T[] = [];
  createRenderEffect(read, value => void seen.push(value));
  return seen;
}

async function tick() {
  await Promise.resolve();
  flush();
}

describe("disposing a pending memo (#5709)", () => {
  it.each([
    ["b", "c0"],
    ["b", "c1"],
    ["c", "c0"],
    ["c", "c1"]
  ])("switches branches with %s landing first and c answering %s", async (first, answer) => {
    const [step, setStep] = createSignal(0);
    const b1 = Promise.withResolvers<string>();
    const c1 = Promise.withResolvers<string>();
    let refreshing = false;
    const {
      value: { b, c, shown }
    } = owned(() => {
      const b = createMemo(() => (refreshing ? b1.promise : "b0"));
      const c = createMemo(() => (refreshing ? c1.promise : "c0"));
      const view = createMemo(() =>
        step() === 0 ? "init" : step() === 1 ? createMemo(() => b())() : c()
      );
      return { b, c, shown: record(view) };
    });
    refreshing = true;
    refresh(b);
    refresh(c);
    flush();
    setStep(1);
    flush();
    expect(shown).toEqual(["init"]);
    setStep(2);
    flush();
    expect(shown).toEqual(["init"]);

    if (first === "b") {
      b1.resolve("b1");
      await tick();
      expect(shown).toEqual(["init"]);
    }
    c1.resolve(answer);
    await tick();
    expect(shown).toEqual(["init", answer]);
    if (first === "c") {
      b1.resolve("b1");
      await tick();
      expect(shown).toEqual(["init", answer]);
    }
  });

  it("disposes a never-shown sibling root during cleanup of a superseded pass", async () => {
    const [n, setN] = createSignal(0);
    const [hold, setHold] = createSignal(false);
    const gate = Promise.withResolvers<string>();
    let cleaned = 0;
    const { value: shown } = owned(() => {
      record(createMemo(() => (hold() ? gate.promise : "ready")));
      return record(
        createMemo(() => {
          const value = n();
          if (value === 1) {
            const disposeSibling = createRoot(dispose => {
              onCleanup(() => cleaned++);
              return dispose;
            });
            createRoot(() => onCleanup(disposeSibling));
          }
          return value;
        })
      );
    });
    flush();
    setHold(true);
    setN(1);
    flush();
    expect(cleaned).toBe(0);
    setN(2);
    flush();
    expect(shown).toEqual([0]);
    expect(cleaned).toBe(1);
    gate.resolve("done");
    await tick();
    expect(shown).toEqual([0, 2]);
    expect(cleaned).toBe(1);
  });

  it("does not re-enter a parent when cleanup mounts a reader of it", () => {
    const [step, setStep] = createSignal(0);
    const runs: number[] = [];
    let nested!: number[];
    let refreshing = false;
    const { value: input } = owned(() => {
      const input = createMemo(() => (refreshing ? new Promise<number>(() => {}) : 0));
      const parent = createMemo(() => {
        const value = step();
        runs.push(value);
        if (value === 1) {
          onCleanup(() => {
            nested = owned(() => record(createMemo(parent))).value;
          });
          return createMemo(input)();
        }
        return value;
      });
      record(parent);
      return input;
    });
    flush();
    refreshing = true;
    refresh(input);
    flush();
    setStep(1);
    flush();
    setStep(2);
    flush();
    expect(runs).toEqual([0, 1, 2]);
    expect(nested).toEqual([2]);
  });

  it("releases a held write and clears the live verdict on owner disposal", async () => {
    const [q, setQ] = createSignal(0);
    const [tag, setTag] = createSignal("a");
    const flight = Promise.withResolvers<string>();
    const { value: inner, dispose } = owned(() => createMemo(() => (q() ? flight.promise : "v0")));
    const {
      value: [shown, pending]
    } = owned(() => [record(() => `${tag()}:${inner()}`), record(() => isPending(inner))]);
    flush();
    setQ(1);
    setTag("b");
    flush();
    expect(shown).toEqual(["a:v0"]);
    expect(pending).toEqual([false, true]);
    dispose();
    flush();
    expect(shown).toEqual(["a:v0", "b:v0"]);
    expect(pending).toEqual([false, true, false]);
    flight.resolve("late");
    await tick();
    expect(inner()).toBe("v0");
    expect(shown).toEqual(["a:v0", "b:v0"]);
  });

  it("discards an earlier staged answer while another reader still holds the change", async () => {
    const [q, setQ] = createSignal(0);
    const [wait, setWait] = createSignal(false);
    const gate = Promise.withResolvers<string>();
    const { value: inner, dispose } = owned(() =>
      createMemo(() => (q() === 2 ? new Promise<string>(() => {}) : `v${q()}`))
    );
    const {
      value: { shown, derived }
    } = owned(() => {
      record(createMemo(() => (wait() ? gate.promise : "ready")));
      const derived = createMemo(inner);
      return { shown: record(createMemo(() => `${q()}:${derived()}`)), derived };
    });
    flush();
    setQ(1);
    setWait(true);
    flush();
    expect(latest(inner)).toBe("v1");
    expect(latest(derived)).toBe("v1");
    setQ(2);
    flush();
    dispose();
    flush();
    expect(shown).toEqual(["0:v0"]);
    expect(isPending(inner)).toBe(false);
    expect(latest(inner)).toBe("v0");
    expect(latest(derived)).toBe("v0");
    gate.resolve("done");
    await tick();
    expect(inner()).toBe("v0");
    expect(shown).toEqual(["0:v0", "2:v0"]);
  });

  it.each(["during", "after"])(
    "keeps new readers off the hold when a memo is disposed %s the flush",
    async when => {
      const [q, setQ] = createSignal(0);
      const [wait, setWait] = createSignal(false);
      const [showExtra, setShowExtra] = createSignal(false);
      const gate = Promise.withResolvers<string>();
      const { value: inner, dispose } = owned(() =>
        createMemo(() => (q() === 2 ? new Promise<string>(() => {}) : `v${q()}`))
      );
      const {
        value: { blocker, extraShown }
      } = owned(() => {
        const blocker = record(createMemo(() => (wait() ? gate.promise : "ready")));
        record(inner);
        if (when === "during")
          createMemo(() => {
            if (q() === 2) dispose();
          });
        return { blocker, extraShown: record(() => (showExtra() ? inner() : "off")) };
      });
      flush();
      setQ(1);
      setWait(true);
      flush();
      setQ(2);
      flush();
      if (when === "after") {
        dispose();
        flush();
      }
      setShowExtra(true);
      flush();
      expect(blocker).toEqual(["ready"]);
      expect(extraShown).toEqual(["off", "v0"]);
      gate.resolve("done");
      await tick();
      expect(blocker).toEqual(["ready", "done"]);
      expect(extraShown).toEqual(["off", "v0"]);
    }
  );

  it("keeps a shown guess readable when its held source is disposed mid-flight", async () => {
    const [q, setQ] = createSignal(0);
    const gate = Promise.withResolvers<string>();
    const {
      value: [inner, guess],
      dispose
    } = owned(() =>
      createOptimistic(() => (q() === 2 ? new Promise<string>(() => {}) : `v${q()}`))
    );
    const { value: shown } = owned(() => {
      record(createMemo(() => (q() ? gate.promise : "ready")));
      return record(inner);
    });
    flush();
    setQ(1);
    flush();
    guess("edit");
    flush();
    expect(shown).toEqual(["v0", "edit"]);
    setQ(2);
    flush();
    dispose();
    flush();
    expect(inner()).toBe("edit");
    gate.resolve("done");
    await tick();
    expect(inner()).toBe("edit");
  });

  it("discards an error propagated to a memo pending on a different input", async () => {
    const [start, setStart] = createSignal(false);
    const gate = Promise.withResolvers<string>();
    const {
      value: { input, source }
    } = owned(() => {
      const input = createMemo(() => (start() ? new Promise<string>(() => {}) : "v0"));
      const source = createMemo(() => {
        if (start()) throw new Error("boom");
        return "ok";
      });
      record(createMemo(() => (start() ? gate.promise : "ready")));
      return { input, source };
    });
    const { value: inner, dispose } = owned(() => createMemo(() => input() + source()));
    flush();
    setStart(true);
    flush();
    expect(() => latest(inner)).toThrow("boom");
    dispose();
    flush();
    expect(inner()).toBe("v0ok");
    gate.resolve("done");
    await tick();
    expect(inner()).toBe("v0ok");
  });

  it("schedules a reveal behind a re-armed Loading with no hold or queued write", async () => {
    const [q, setQ] = createSignal(false);
    const { value: inner, dispose } = owned(() =>
      createMemo(() => (q() ? new Promise<string>(() => {}) : "v0"))
    );
    const { value: shown } = owned(() =>
      record(
        createLoadingBoundary(
          () => {
            createRenderEffect(inner, () => {});
            return "content";
          },
          () => "loading",
          { on: q }
        )
      )
    );
    flush();
    setQ(true);
    flush();
    expect(shown).toEqual(["content", "loading"]);
    expect(transactions).toHaveLength(0);
    expect(pendingNodes).toHaveLength(0);
    dispose();
    await Promise.resolve();
    expect(shown).toEqual(["content", "loading", "content"]);
  });

  it("wakes a verdict-only reader without another write", async () => {
    const [q, setQ] = createSignal(false);
    const { value: inner, dispose } = owned(() =>
      createMemo(() => (q() ? new Promise<string>(() => {}) : "v0"))
    );
    const { value: pending } = owned(() => record(() => isPending(inner)));
    flush();
    setQ(true);
    flush();
    expect(pending).toEqual([false, true]);
    dispose();
    await Promise.resolve();
    expect(pending).toEqual([false, true, false]);
  });

  it.each(["direct", "propagated"])("settles readers of a projection's live leaves (%s)", kind => {
    const [q, setQ] = createSignal(false);
    const [tag, setTag] = createSignal("a");
    const ask = () => (q() ? new Promise<{ n: number }>(() => {}) : { n: 1 });
    const derive = kind === "direct" ? ask : owned(() => createMemo(ask)).value;
    const { value: data, dispose } = owned(() => createProjection(() => derive(), { n: 0 }));
    const {
      value: [shown, pending]
    } = owned(() => {
      const doubled = createMemo(() => data.n * 2);
      return [record(() => `${tag()}:${doubled()}`), record(() => isPending(() => data.n))];
    });
    flush();
    setQ(true);
    setTag("b");
    flush();
    expect(shown).toEqual(["a:2"]);
    expect(pending).toEqual([false, true]);
    dispose();
    flush();
    expect(shown).toEqual(["a:2", "b:2"]);
    expect(pending).toEqual([false, true, false]);
  });

  it.each(["memo", "projection"])(
    "does not publish a first answer when disposing a loading %s",
    async kind => {
      const flight = Promise.withResolvers<string>();
      const [show, setShow] = createSignal(true);
      const { value: inner, dispose } = owned(() => {
        if (kind === "memo") return createMemo(() => flight.promise);
        const data = createProjection(() => flight.promise.then(n => ({ n })), { n: "seed" });
        return () => data.n;
      });
      const { value: shown } = owned(() =>
        record(
          createLoadingBoundary(
            () => (show() ? inner() : "other"),
            () => "loading"
          )
        )
      );
      flush();
      const capture = OBSERVE?.diagnostics.capture();
      dispose();
      flush();
      flight.resolve("late");
      await tick();
      expect(capture?.stop().map(event => event.code) ?? []).not.toContain(
        "SETTLE_WALK_UNINITIALIZED_SOURCE"
      );
      expect(shown).toEqual(["loading"]);
      expect(inner).toThrow(NotReadyError);
      expect(() => latest(inner)).toThrow(NotReadyError);
      expect(isPending(inner)).toBe(false);
      setShow(false);
      flush();
      expect(shown).toEqual(["loading", "other"]);
    }
  );

  it("keeps the other live path to the same pending source in a diamond", async () => {
    const [q, setQ] = createSignal(false);
    const flight = Promise.withResolvers<number>();
    const { value: b } = owned(() => createMemo(() => (q() ? flight.promise : 1)));
    const { value: left, dispose } = owned(() => createMemo(b));
    const {
      value: [shown, pending]
    } = owned(() => {
      const right = createMemo(b);
      const sum = createMemo(() => left() + right());
      return [record(sum), record(() => isPending(sum))];
    });
    flush();
    setQ(true);
    flush();
    expect(pending).toEqual([false, true]);
    dispose();
    flush();
    expect(isPending(left)).toBe(false);
    expect(pending).toEqual([false, true]);
    expect(shown).toEqual([2]);
    flight.resolve(2);
    await tick();
    expect(shown).toEqual([2, 3]);
    expect(pending).toEqual([false, true, false]);
  });

  it("retires both a memo's own flight and a pending input it propagated", () => {
    const [q, setQ] = createSignal(false);
    const [start, setStart] = createSignal(false);
    const [tag, setTag] = createSignal("a");
    const { value: b } = owned(() =>
      createMemo(() => (start() ? new Promise<number>(() => {}) : 1))
    );
    let node!: Computed<unknown>;
    const { value: inner, dispose } = owned(() =>
      createMemo(() => {
        node = getOwner() as Computed<unknown>;
        b();
        return q() ? new Promise<string>(() => {}) : "v0";
      })
    );
    const { value: shown } = owned(() => record(() => `${tag()}:${inner()}`));
    flush();
    setQ(true);
    setTag("b");
    flush();
    setStart(true);
    flush();
    expect(node._x?._pendingSources?.size).toBe(2);
    expect(shown).toEqual(["a:v0"]);
    dispose();
    flush();
    expect(shown).toEqual(["a:v0", "b:v0"]);
    expect(isPending(b)).toBe(true);
  });

  it("keeps a parked child live until its frame is disposed, then releases outside readers", async () => {
    const [show, setShow] = createSignal(true);
    const [q, setQ] = createSignal(false);
    const [tag, setTag] = createSignal("a");
    const gate = Promise.withResolvers<void>();
    let inner!: () => string;
    let node!: Computed<unknown>;
    owned(() => {
      const branch = createMemo(() => {
        if (!show()) return false;
        inner = createMemo(() => {
          node = getOwner() as Computed<unknown>;
          return q() ? new Promise<string>(() => {}) : "v0";
        });
        return true;
      });
      record(branch);
    });
    const { value: shown } = owned(() => record(() => `${tag()}:${inner()}`));
    flush();
    setQ(true);
    setTag("b");
    flush();
    const done = action(function* () {
      setShow(false);
      yield gate.promise;
    })();
    flush();
    expect(node._flags & REACTIVE_ZOMBIE).toBeTruthy();
    expect(shown).toEqual(["a:v0"]);
    gate.resolve();
    await done;
    flush();
    expect(shown).toEqual(["a:v0", "b:v0"]);
  });
});
