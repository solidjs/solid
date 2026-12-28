import { describe, expect, it } from "vitest";
import {
  action,
  createMemo,
  createOptimistic,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  isPending,
  latest,
  runWithOwner
} from "../src/index.js";

// #5718: a newly created render effect under a held creator whose `enterLane`
// declines a guess lane (F-7) has no lane seat (`_x === null`), and a reader
// disposed before `laneSeams` is no longer live (F-3).

const tick = async () => {
  for (let i = 0; i < 3; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

describe("#5718 laneSeams with unattached or disposed verdict render effects", () => {
  for (const [label, readPair] of [
    ["latest(open), open()", (open: () => boolean) => [latest(open), open()]],
    ["open(), latest(open)", (open: () => boolean) => [open(), latest(open)]],
    ["isPending(open), open()", (open: () => boolean) => [isPending(open), open()]]
  ] as const) {
    it(`does not throw and settles cleanly for a new render effect reading [${label}]`, async () => {
      let resolveData!: () => void;
      let resolveAction!: () => void;
      const seen: unknown[] = [];
      const dataSeen: string[] = [];

      const [tab] = createSignal("home");
      const [open, setOpen] = createOptimistic(false);

      const dispose = createRoot(dispose => {
        const data = createMemo(() => new Promise<string>(r => (resolveData = () => r("loaded"))));
        const isHome = createMemo(() => latest(tab) === "home");

        const page = createMemo(() => {
          if (!isHome()) return;
          createRenderEffect(data, v => {
            dataSeen.push(v);
          });
          const popup = createMemo(() => {
            if (latest(open))
              createRenderEffect(
                () => readPair(open),
                v => {
                  seen.push(v);
                }
              );
          });
          createRenderEffect(popup, () => {});
        });
        createRenderEffect(page, () => {});
        return dispose;
      });
      flush();
      expect(seen).toEqual([]);
      expect(dataSeen).toEqual([]);

      action(function* () {
        setOpen(true);
        yield new Promise<void>(r => (resolveAction = r));
      })();
      expect(() => flush()).not.toThrow();
      expect(seen[0]).toEqual(label.startsWith("isPending") ? [false, true] : [true, true]);

      resolveAction();
      await tick();
      resolveData();
      await tick();
      expect(dataSeen).toEqual(["loaded"]);
      dispose();
    });
  }

  it("does not throw when the guess lane is also held by downstream async", async () => {
    let resolveData!: () => void;
    let resolveDerived!: () => void;
    let resolveAction!: () => void;
    const dataSeen: string[] = [];
    const derivedSeen: string[] = [];

    const [tab] = createSignal("home");
    const [open, setOpen] = createOptimistic(false);

    const dispose = createRoot(dispose => {
      const data = createMemo(() => new Promise<string>(r => (resolveData = () => r("loaded"))));
      const derived = createMemo(() =>
        open() ? new Promise<string>(r => (resolveDerived = () => r("open-data"))) : "closed-data"
      );
      createRenderEffect(derived, v => {
        derivedSeen.push(v);
      });
      const isHome = createMemo(() => latest(tab) === "home");

      const page = createMemo(() => {
        if (!isHome()) return;
        createRenderEffect(data, v => {
          dataSeen.push(v);
        });
        const popup = createMemo(() => {
          if (latest(open))
            createRenderEffect(
              () => [latest(open), open()],
              () => {}
            );
        });
        createRenderEffect(popup, () => {});
      });
      createRenderEffect(page, () => {});
      return dispose;
    });
    flush();
    expect(derivedSeen).toEqual(["closed-data"]);

    action(function* () {
      setOpen(true);
      yield new Promise<void>(r => (resolveAction = r));
    })();
    expect(() => flush()).not.toThrow();

    resolveDerived();
    await tick();
    expect(derivedSeen[derivedSeen.length - 1]).toBe("open-data");

    resolveAction();
    await tick();
    expect(derivedSeen[derivedSeen.length - 1]).toBe("closed-data");

    resolveData();
    await tick();
    expect(dataSeen).toEqual(["loaded"]);
    dispose();
  });

  it("does not throw when a newly created render effect self-disposes after entering a guess lane", () => {
    const [open, setOpen] = createOptimistic(false);
    const dispose = createRoot(dispose => {
      createRenderEffect(
        () => {
          if (latest(open)) {
            runWithOwner(null, () => {
              createRoot(d => {
                createRenderEffect(
                  () => {
                    const v = [latest(open), open()];
                    d();
                    return v;
                  },
                  () => {}
                );
              });
            });
          }
        },
        () => {}
      );
      return dispose;
    });
    flush();

    action(function* () {
      setOpen(true);
      yield new Promise(() => {});
    })();
    expect(() => flush()).not.toThrow();
    dispose();
  });

  it("does not revive a render effect disposed before laneSeams when its guess lane holds", () => {
    const [open, setOpen] = createOptimistic(false);
    let disposed = false;
    let postDisposalComputes = 0;
    let postDisposalEffects = 0;
    let innerDispose!: () => void;

    const dispose = createRoot(dispose => {
      const derived = createMemo(() => (open() ? new Promise(() => {}) : "idle"));
      createRenderEffect(derived, () => {});

      createRoot(d => {
        innerDispose = d;
        createRenderEffect(
          () => {
            if (disposed) postDisposalComputes++;
            return [latest(open), open()];
          },
          () => {
            if (disposed) postDisposalEffects++;
          }
        );
      });

      const m1 = createMemo(() => open());
      const m2 = createMemo(() => m1());
      createRenderEffect(
        () => {
          if (m2()) {
            disposed = true;
            innerDispose();
          }
        },
        () => {}
      );
      return dispose;
    });
    flush();

    action(function* () {
      setOpen(true);
      yield new Promise(() => {});
    })();
    flush();

    expect(disposed).toBe(true);
    expect(postDisposalComputes).toBe(0);
    expect(postDisposalEffects).toBe(0);
    dispose();
  });
});
