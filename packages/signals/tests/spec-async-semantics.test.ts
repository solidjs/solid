/**
 * SPEC TESTS — see packages/signals/docs/SPEC-ASYNC-SEMANTICS.md.
 *
 * These pin *ruled* semantics (Tier A). Changing an expectation here requires
 * a design decision recorded in the spec document — never "update
 * expectations" to make an implementation change pass.
 *
 * Verdicts pinned in this file (maintainer, 2026-07-06): B1, B2, B3, B5 —
 * promoted to A13–A16.
 */
import { describe, expect, it } from "vitest";
import {
  action,
  createLoadingBoundary,
  createMemo,
  createOptimistic,
  createOptimisticStore,
  createProjection,
  createRenderEffect,
  createRoot,
  createSignal,
  createStore,
  flush,
  isPending,
  latest,
  refresh,
  type SourceAccessor
} from "../src/index.js";

function deferredFetcher<T>(compute: (arg: number) => T) {
  const resolvers: Array<(v: T) => void> = [];
  return {
    fetch(arg: number): Promise<T> {
      return new Promise<T>(r => resolvers.push(() => r(compute(arg))));
    },
    resolveAll(): void {
      const pending = resolvers.splice(0);
      for (const r of pending) r(undefined as never);
    }
  };
}

const settle = async () => {
  // Two microtask turns: promise resolution + async-write propagation.
  await Promise.resolve();
  await Promise.resolve();
  flush();
};

describe("A13 (was B1) / A12: resting optimistic node ≡ plain async memo", () => {
  // A createOptimistic node with no active override must be observationally
  // identical to a plain async memo: same values, same isPending/latest
  // verdicts, at every checkpoint of a refetch cycle — both before any
  // override was ever written and after a full override cycle reverted.
  it("matches a plain async memo through initial load and refresh, before and after an override cycle", async () => {
    const [tick, setTick] = createSignal(1);
    const plainFetch = deferredFetcher((t: number) => t * 10);
    const optFetch = deferredFetcher((t: number) => t * 10);

    let plain!: SourceAccessor<number>;
    let opt!: SourceAccessor<number>;
    let setOpt!: (v: number) => void;

    createRoot(() => {
      plain = createMemo(() => plainFetch.fetch(tick()));
      [opt, setOpt] = createOptimistic(() => optFetch.fetch(tick()));
      createRenderEffect(plain, () => {});
      createRenderEffect(opt, () => {});
    });
    flush();

    const observe = () => ({
      plain: [latest(plain), isPending(plain)],
      opt: [latest(opt), isPending(opt)]
    });
    const expectEquivalent = () => {
      const o = observe();
      expect(o.opt).toEqual(o.plain);
    };

    // Initial load resolves.
    plainFetch.resolveAll();
    optFetch.resolveAll();
    await settle();
    expect(plain()).toBe(10);
    expect(opt()).toBe(10);
    expectEquivalent();

    // Refetch via source change: both report pending with the stale value.
    setTick(2);
    flush();
    expectEquivalent();
    expect(isPending(opt)).toBe(true);

    plainFetch.resolveAll();
    optFetch.resolveAll();
    await settle();
    expect(opt()).toBe(20);
    expectEquivalent();

    // Full override cycle on the optimistic node: write, resolve, revert.
    setTick(3);
    setOpt(30);
    flush();
    expect(opt()).toBe(30); // override visible immediately
    plainFetch.resolveAll();
    optFetch.resolveAll();
    await settle();
    expect(opt()).toBe(30);
    expect(plain()).toBe(30);

    // Now *resting* again — must still behave exactly like the plain memo.
    expectEquivalent();
    expect(isPending(opt)).toBe(false);

    refresh(opt);
    refresh(plain);
    flush();
    expectEquivalent();
    // Question-scoped pending (re-ruled 2026-07-13): refresh() with unchanged
    // inputs is a re-ask of the same question — the shown value still answers
    // it, so the quiet refetch reads NOT pending (both forms, equivalently).
    expect(isPending(opt)).toBe(false);

    plainFetch.resolveAll();
    optFetch.resolveAll();
    await settle();
    expect(opt()).toBe(30);
    expectEquivalent();
    expect(isPending(opt)).toBe(false);
  });
});

describe("A14 (was B2): companion lanes flush independently of the owner's async", () => {
  // The isPending()/latest() companion nodes get child lanes that do NOT merge
  // with the owner's lane: an isPending effect (spinner) must fire while the
  // owner's async is still in flight, not after it settles.
  //
  // Re-scoped by the 2026-07-07c mask ruling: an optimistic write no longer
  // produces a `true` verdict (the override masks its own confirming fetch),
  // so the independent-flush property is pinned on a PLAIN refetch — the
  // spinner fires while the fetch is in flight, before anything commits.
  it("isPending effect fires true before the owner's async resolves", async () => {
    const [id, setId] = createSignal(1);
    const fetcher = deferredFetcher((t: number) => t * 10);
    const pendingLog: boolean[] = [];
    const valueLog: number[] = [];

    let data!: SourceAccessor<number>;
    let setData!: (v: number) => void;
    createRoot(() => {
      [data, setData] = createOptimistic(() => fetcher.fetch(id()));
      const pending = createMemo(() => isPending(data));
      createRenderEffect(pending, v => {
        pendingLog.push(v);
      });
      createRenderEffect(data, v => {
        valueLog.push(v);
      });
    });
    flush();
    fetcher.resolveAll();
    await settle();
    expect(valueLog).toEqual([10]);
    expect(pendingLog).toEqual([false]);

    // Plain source write: the refetch for id=2 is in flight, no override.
    // The spinner fires without waiting for the fetch — this is the whole
    // point of the companion child lane — while the rendered value holds.
    setId(2);
    flush();
    expect(pendingLog).toEqual([false, true]);
    expect(valueLog).toEqual([10]);

    fetcher.resolveAll();
    await settle();
    expect(pendingLog).toEqual([false, true, false]);
    expect(data()).toBe(20);

    // Question-scoped contrast (re-ruled 2026-07-13, supersedes the A20 mask
    // pin): the same shape with an optimistic write still surfaces true — the
    // override displays (honest mixed state) but is verdict-inert, and the
    // id=3 question change pends the slot until its answer reveals.
    setId(3);
    setData(30);
    flush();
    expect(pendingLog).toEqual([false, true, false, true]);
    expect(valueLog).toEqual([10, 20, 30]);
    fetcher.resolveAll();
    await settle();
    expect(pendingLog).toEqual([false, true, false, true, false]);
    expect(data()).toBe(30);
  });
});

describe("A15 (was B3): overlapping transitions settle as one unit", () => {
  // Transition merging is graph-driven: writes whose async work is observed by
  // a *shared* reader join one transition and settle together; writes on
  // fully disjoint graphs keep independent transitions and settle
  // independently. Both halves are the spec.
  it.each([
    { child: false, boundary: false },
    { child: false, boundary: true },
    { child: true, boundary: false },
    { child: true, boundary: true }
  ])(
    "holds a reveal of an existing async flight (child=$child, boundary=$boundary)",
    async ({ child, boundary }) => {
      const [value, setValue] = createSignal(0);
      const [show, setShow] = createSignal(false);
      const fetcher = deferredFetcher(v => v);
      let valueLine: readonly [number, boolean] | undefined;
      let showLine: readonly [boolean, boolean] | undefined;
      let slot: number | string | undefined;
      const childLog: number[] = [];
      let dispose!: () => void;

      createRoot(d => {
        dispose = d;
        const details = createMemo(() => fetcher.fetch(value()));
        createRenderEffect(
          () => [value(), isPending(value)] as const,
          v => {
            valueLine = v;
          }
        );
        createRenderEffect(
          () => [show(), isPending(show)] as const,
          v => {
            showLine = v;
          }
        );
        const content = () => {
          if (!show()) return "hidden";
          if (!child) return details();
          createRenderEffect(details, v => {
            childLog.push(v);
          });
          return "shown";
        };
        const read = boundary ? createLoadingBoundary(content, () => "loading") : content;
        createRenderEffect(read, v => {
          slot = v;
        });
      });

      try {
        flush();
        expect([valueLine, showLine, slot]).toEqual([[0, false], [false, false], "hidden"]);

        // Cover both a never-resolved source and a refetch after a previous reveal.
        for (const next of [1, 2]) {
          setShow(false);
          flush();
          setValue(next);
          flush();
          expect([valueLine, showLine, slot]).toEqual([[next, false], [false, false], "hidden"]);
          const previousChildCount = childLog.length;

          // The flight started in the earlier flush, not during this reveal.
          setShow(true);
          flush();
          expect([valueLine, showLine, slot]).toEqual([[next, false], [false, true], "hidden"]);
          expect(show()).toBe(false);
          expect(isPending(value)).toBe(false);
          expect(isPending(show)).toBe(true);
          expect(childLog).toHaveLength(previousChildCount);

          fetcher.resolveAll();
          await settle();
          expect([valueLine, showLine, slot]).toEqual([
            [next, false],
            [true, false],
            child ? "shown" : next
          ]);
          expect(show()).toBe(true);
          expect(isPending(show)).toBe(false);
          if (child) expect(childLog[childLog.length - 1]).toBe(next);
        }
      } finally {
        dispose();
      }
    }
  );

  // #3334 — the flight the reveal discovers is lane-owned: the optimistic (or
  // latest) value revealed through its lane ahead of the transaction that
  // owns it, and that transaction stays open (a live action). The reveal
  // joins the transition whose blocker the flight is and completes when the
  // flight lands — it must not fold into the lane's owning transaction,
  // whose commit is only the override's confirm/revert. Same timing as the
  // plain-signal case above; the owning transaction's lifetime is irrelevant.
  it.each(["optimistic", "latest"] as const)(
    "holds a reveal of an existing LANE flight until the flight lands, not until the lane's transaction completes (%s, #3334)",
    async kind => {
      const [show, setShow] = createSignal(false);
      const fetcher = deferredFetcher(v => v);
      let release!: () => void;
      const hold = new Promise<void>(r => (release = r));
      let get!: () => number;
      let write!: (v: number) => Promise<unknown>;
      let valueLine: number | undefined;
      let showLine: readonly [boolean, boolean] | undefined;
      let slot: number | string | undefined;
      let dispose!: () => void;

      createRoot(d => {
        dispose = d;
        if (kind === "optimistic") {
          const [b, setB] = createOptimistic(0);
          get = b;
          const act = action(function* (v: number) {
            setB(v);
            yield hold;
          });
          write = v => act(v);
        } else {
          const [c, setC] = createSignal(0);
          get = () => latest(c);
          const act = action(function* (v: number) {
            setC(v);
            yield hold;
          });
          write = v => act(v);
        }
        const details = createMemo(() => fetcher.fetch(get()));
        createRenderEffect(get, v => {
          valueLine = v;
        });
        createRenderEffect(
          () => [show(), isPending(show)] as const,
          v => {
            showLine = v;
          }
        );
        createRenderEffect(
          () => (show() ? details() : "hidden"),
          v => {
            slot = v;
          }
        );
      });

      try {
        flush();
        fetcher.resolveAll();
        await settle();
        expect([valueLine, showLine, slot]).toEqual([0, [false, false], "hidden"]);

        // The lane reveals the value at once; its flight (details) is in the
        // air but unobserved, so nothing holds.
        const done = write(1);
        await settle();
        expect([valueLine, showLine, slot]).toEqual([1, [false, false], "hidden"]);

        // The reveal discovers the flight started in the earlier flush: held,
        // exactly as for a plain signal.
        setShow(true);
        flush();
        expect([valueLine, showLine, slot]).toEqual([1, [false, true], "hidden"]);
        expect(show()).toBe(false);

        // The flight lands. The lane's owning transaction is still open (the
        // action has not finished) — the reveal does not wait for it.
        fetcher.resolveAll();
        await settle();
        expect([valueLine, showLine, slot]).toEqual([1, [true, false], 1]);
        expect(show()).toBe(true);

        release();
        await done;
        await settle();
      } finally {
        dispose();
      }
    }
  );

  // Two reveals, in separate flushes, discovering the same flight: each holds
  // on it and both complete at the landing (they settle as one unit). The
  // second reveal finds the flight already observed — and its source already
  // stamped by the first reveal's transaction — which must not turn it into a
  // "show the committed value" read (#3305 with a plain signal, #3334 with a
  // lane-owned flight).
  it.each(["signal", "optimistic"] as const)(
    "holds every reveal that discovers the same flight; all complete at the landing (%s)",
    async kind => {
      const [show1, setShow1] = createSignal(false);
      const [show2, setShow2] = createSignal(false);
      const fetcher = deferredFetcher(v => v);
      let release!: () => void;
      const hold = new Promise<void>(r => (release = r));
      let get!: () => number;
      let write!: (v: number) => Promise<unknown> | void;
      const frames: unknown[] = [];
      let dispose!: () => void;

      createRoot(d => {
        dispose = d;
        if (kind === "optimistic") {
          const [b, setB] = createOptimistic(0);
          get = b;
          const act = action(function* (v: number) {
            setB(v);
            yield hold;
          });
          write = v => act(v);
        } else {
          const [c, setC] = createSignal(0);
          get = c;
          write = v => {
            setC(v);
          };
        }
        const details = createMemo(() => fetcher.fetch(get()));
        createRenderEffect(
          () => (show1() ? details() : "h1"),
          v => void frames.push(["1", v, isPending(show1)])
        );
        createRenderEffect(
          () => (show2() ? details() : "h2"),
          v => void frames.push(["2", v, isPending(show2)])
        );
        createRenderEffect(get, v => void frames.push(["value", v]));
      });

      try {
        flush();
        fetcher.resolveAll();
        await settle();
        frames.length = 0;

        const done = write(1);
        await settle();
        expect(frames).toEqual([["value", 1]]);
        frames.length = 0;

        setShow1(true);
        flush();
        setShow2(true);
        flush();
        expect(frames).toEqual([]);
        expect([show1(), show2()]).toEqual([false, false]);

        fetcher.resolveAll();
        await settle();
        expect([show1(), show2()]).toEqual([true, true]);
        // No frame ever shows a revealed panel with the pre-flight value 0.
        // (With a lane-owned flight, the lane's own landing pass first
        // re-applies each panel under the lane's committed view — `show` still
        // false there, so the same "hidden" value it already showed — before
        // the reveal commits; `laneReadsCommitted` records it for replay at
        // commit. Redundant, consistent, and not what this pin is about.)
        const revealed = frames.filter(f => typeof (f as unknown[])[1] === "number");
        expect(revealed).toEqual([
          ["1", 1, false],
          ["2", 1, false]
        ]);
        expect(frames.filter(f => (f as unknown[])[1] === 0)).toEqual([]);

        release();
        await done;
        await settle();
      } finally {
        dispose();
      }
    }
  );

  it.each(["new", "reset"])(
    "lets a %s loading boundary catch an existing flight without holding the reveal",
    async mode => {
      const [value, setValue] = createSignal(0);
      const [show, setShow] = createSignal(false);
      const fetcher = deferredFetcher(v => v);
      let showLine: readonly [boolean, boolean] | undefined;
      let slot: number | string | undefined;
      let dispose!: () => void;

      createRoot(d => {
        dispose = d;
        const details = createMemo(() => fetcher.fetch(value()));
        createRenderEffect(
          () => [show(), isPending(show)] as const,
          v => {
            showLine = v;
          }
        );
        const read =
          mode === "reset"
            ? createLoadingBoundary(
                () => (show() ? details() : "hidden"),
                () => "loading",
                { on: show }
              )
            : () => (show() ? createLoadingBoundary(details, () => "loading")() : "hidden");
        createRenderEffect(read, v => {
          slot = v;
        });
      });

      try {
        flush();
        expect([showLine, slot]).toEqual([[false, false], "hidden"]);
        setValue(1);
        flush();
        expect(value()).toBe(1);

        setShow(true);
        flush();
        expect([showLine, slot]).toEqual([[true, false], "loading"]);
        expect(show()).toBe(true);
        expect(isPending(show)).toBe(false);

        fetcher.resolveAll();
        await settle();
        expect([showLine, slot]).toEqual([[true, false], 1]);
      } finally {
        dispose();
      }
    }
  );

  it("a shared reader forces one settle point: nothing commits until both asyncs resolve", async () => {
    const [a, setA] = createSignal(1);
    const [b, setB] = createSignal(1);
    const fetchA = deferredFetcher((t: number) => t * 10);
    const fetchB = deferredFetcher((t: number) => t * 100);
    const log: string[] = [];

    createRoot(() => {
      const ma = createMemo(() => fetchA.fetch(a()));
      const mb = createMemo(() => fetchB.fetch(b()));
      // The shared reader entangles both sources' transitions.
      const joined = createMemo(() => `${ma()}|${mb()}`);
      createRenderEffect(joined, v => {
        log.push(v);
      });
    });
    flush();
    fetchA.resolveAll();
    fetchB.resolveAll();
    await settle();
    expect(log).toEqual(["10|100"]);
    log.length = 0;

    // Write A (async in flight), then write B before A resolves.
    setA(2);
    flush();
    setB(2);
    flush();

    // A's fetch resolves first. The joint view must NOT tear to "20|100":
    // the merged transition is still blocked on B.
    fetchA.resolveAll();
    await settle();
    expect(log).toEqual([]);

    // B resolves: one commit, both new values at once.
    fetchB.resolveAll();
    await settle();
    expect(log).toEqual(["20|200"]);
  });

  it("disjoint graphs keep independent transitions: each settles on its own", async () => {
    const [a, setA] = createSignal(1);
    const [b, setB] = createSignal(1);
    const fetchA = deferredFetcher((t: number) => t * 10);
    const fetchB = deferredFetcher((t: number) => t * 100);
    const log: string[] = [];

    createRoot(() => {
      const ma = createMemo(() => fetchA.fetch(a()));
      const mb = createMemo(() => fetchB.fetch(b()));
      createRenderEffect(ma, v => {
        log.push(`a=${v}`);
      });
      createRenderEffect(mb, v => {
        log.push(`b=${v}`);
      });
    });
    flush();
    fetchA.resolveAll();
    fetchB.resolveAll();
    await settle();
    expect(log.sort()).toEqual(["a=10", "b=100"]);
    log.length = 0;

    setA(2);
    flush();
    setB(2);
    flush();

    // No shared reader: A's update does not wait for B's.
    fetchA.resolveAll();
    await settle();
    expect(log).toEqual(["a=20"]);

    fetchB.resolveAll();
    await settle();
    expect(log).toEqual(["a=20", "b=200"]);
  });
});

describe("A16 (was B5): isPending never throws in untracked contexts", () => {
  it("returns false when the thunk throws a real error", () => {
    expect(
      isPending(() => {
        throw new Error("boom");
      })
    ).toBe(false);
  });

  it("returns false for an uninitialized async source (initial load is not pending)", async () => {
    const fetcher = deferredFetcher((t: number) => t);
    let data!: SourceAccessor<number>;
    createRoot(() => {
      data = createMemo(() => fetcher.fetch(1));
      createRenderEffect(data, () => {});
    });
    flush();

    // Uninitialized: read(data) throws NotReadyError; isPending swallows it.
    expect(isPending(data)).toBe(false);

    fetcher.resolveAll();
    await settle();
    expect(isPending(data)).toBe(false);
    expect(data()).toBe(1);
  });

  // B5a carve-out (pinned as current behavior): in *tracked* contexts the
  // NotReadyError of an uninitialized source propagates, so a memo computing
  // isPending participates in loading boundaries like any other async read.
  it("tracked isPending of an uninitialized source participates in a loading boundary (B5a)", async () => {
    const fetcher = deferredFetcher((t: number) => t * 10);
    let result: unknown;

    createRoot(() => {
      const data = createMemo(() => fetcher.fetch(1));
      const pending = createMemo(() => isPending(data));
      const boundary = createLoadingBoundary(
        () => `pending:${pending()}`,
        () => "loading"
      );
      createRenderEffect(
        () => (result = boundary()),
        () => {}
      );
    });
    flush();
    expect(result).toBe("loading");

    fetcher.resolveAll();
    await settle();
    expect(result).toBe("pending:false");
  });
});

describe("A17 (was C4): an active override is THE value — every reader, until its async settles", () => {
  // Maintainer ruling (2026-07-06): "override should always be read if
  // present.. it is the optimistic future value, it is both immediate and is
  // the future until we know otherwise." That must not depend on whether the
  // node's transition got entangled (merged) with other async work. The
  // override holds while the node's own async is still in flight and reverts
  // to the fresh value only when the owning transition completes.
  //
  // Before the fix, transitionComplete excluded a node pending on ITS OWN
  // fetch from blocking completion (`_error.source !== node`), so an
  // entangled transition completed on the first flush and silently dropped
  // the override — the ambient read returned the committed value while
  // tracked readers had seen the override for one tick.
  it("entangled graph: ambient and tracked reads both hold the override until completion", async () => {
    const [id, setId] = createSignal(1);
    const [other, setOther] = createSignal(1);
    const dataFetch = deferredFetcher((t: number) => t * 10);
    const otherFetch = deferredFetcher((t: number) => t * 100);
    const log: string[] = [];

    let data!: SourceAccessor<number>;
    let setData!: (v: number) => void;
    createRoot(() => {
      [data, setData] = createOptimistic(() => dataFetch.fetch(id()));
      const mOther = createMemo(() => otherFetch.fetch(other()));
      const joined = createMemo(() => `${data()}|${mOther()}`);
      createRenderEffect(joined, v => {
        log.push(v);
      });
    });
    flush();
    dataFetch.resolveAll();
    otherFetch.resolveAll();
    await settle();
    log.length = 0;

    // Both sources refetch (entangled through `joined`) + user override.
    setId(2);
    setOther(2);
    setData(99);
    flush();
    // Tracked (lane-routed) reader sees the override...
    expect(log).toEqual(["99|100"]);
    // ...and so does the ambient read — same as the simple graph (B4 test).
    expect(data()).toBe(99);

    dataFetch.resolveAll();
    await settle();

    otherFetch.resolveAll();
    await settle();
    // Everything settled: reverted to the fresh async value everywhere.
    expect(data()).toBe(20);
    expect(log[log.length - 1]).toBe("20|200");
  });

  // No-tearing is enforced at the EFFECT level, not the read level (ruling
  // 2026-07-07): async derived FROM the optimistic value holds the lane's
  // render effects — the rendered view moves as one unit — while direct reads
  // (ambient included) return the override immediately ("direct read shows
  // optimistic, effect waits"). The real-world CategoryDisplay/News-Finance
  // suites in createOptimistic.test.ts pin this extensively; this is the
  // minimal spec statement.
  it("downstream async: direct read shows the override immediately, lane effects wait for it", async () => {
    const [id, setId] = createSignal(1);
    const dataFetch = deferredFetcher((t: number) => t * 10);
    const derivedFetch = deferredFetcher((t: number) => `derived(${t})`);
    const valueLog: number[] = [];
    const derivedLog: string[] = [];

    let data!: SourceAccessor<number>;
    let setData!: (v: number) => void;
    createRoot(() => {
      [data, setData] = createOptimistic(() => dataFetch.fetch(id()));
      const derived = createMemo(() => derivedFetch.fetch(data()));
      createRenderEffect(data, v => {
        valueLog.push(v);
      });
      createRenderEffect(derived, v => {
        derivedLog.push(v);
      });
    });
    flush();
    dataFetch.resolveAll();
    await settle();
    derivedFetch.resolveAll();
    await settle();
    valueLog.length = 0;
    derivedLog.length = 0;

    // Refetch + override: derived(99) is now in flight in the override's lane.
    setId(2);
    setData(99);
    flush();
    // Direct read shows the override immediately...
    expect(data()).toBe(99);
    // ...but the lane holds BOTH its effects (value and derived move together).
    expect(valueLog).toEqual([]);
    expect(derivedLog).toEqual([]);

    // Downstream async for the optimistic view resolves: the view appears
    // atomically — no tearing, no window where value updated but derived hadn't.
    derivedFetch.resolveAll();
    await settle();
    expect(valueLog).toEqual([99]);
    expect(derivedLog).toEqual(["derived(99)"]);

    // Real refetch lands: corrected value flows through the same unit.
    dataFetch.resolveAll();
    await settle();
    derivedFetch.resolveAll();
    await settle();
    expect(data()).toBe(20);
    expect(valueLog).toEqual([99, 20]);
    expect(derivedLog).toEqual(["derived(99)", "derived(20)"]);
  });

  // #3330 (INV-11): a lane recompute publishes to `_value` — the lane's own
  // reveal — so its change detection compares against `_value`, not against a
  // `_pendingValue` some transaction staged earlier. Here the action stages
  // `serverValue = 1` first (so `doubled` already HOLDS 2 for the commit) and
  // only later writes the override; the lane's recompute of `doubled` also
  // yields 2, which "equals" the held value but not the screen's 0. Before
  // the fix the lane called it unchanged and revealed `value = 1` beside
  // `doubled = 0` — a torn frame — until the action's commit caught up.
  it("a derivation of the override reveals with it even when the transaction already holds the same result (#3330)", async () => {
    const tick = () => new Promise<void>(r => setTimeout(r, 0));
    const drain = async () => {
      for (let i = 0; i < 6; i++) await tick();
      flush();
    };
    const [serverValue, setServerValue] = createSignal(0);
    const log: string[] = [];
    let release!: () => void;
    let releaseEnd!: () => void;
    let value!: SourceAccessor<number>;
    let setOptimistic!: (v: number) => void;
    createRoot(() => {
      [value, setOptimistic] = createOptimistic(serverValue);
      const doubled = createMemo(() => value() * 2);
      createRenderEffect(
        () => `v=${value()} d=${doubled()}`,
        s => {
          log.push(s);
        }
      );
    });
    flush();
    expect(log).toEqual(["v=0 d=0"]);

    const run = action(function* () {
      setServerValue(1);
      yield new Promise<void>(r => (release = r));
      setOptimistic(1);
      yield new Promise<void>(r => (releaseEnd = r));
    });
    const done = run();
    await drain();
    // Transaction held: the staged truth (and its staged derivation) is
    // invisible.
    expect(log).toEqual(["v=0 d=0"]);

    release();
    await drain();
    // The override reveals on its lane WITH its derivation — one frame.
    expect(log).toEqual(["v=0 d=0", "v=1 d=2"]);

    releaseEnd();
    await done;
    await drain();
    // The commit changes nothing the effect read (the lane already published
    // `doubled`'s value, so its staged copy promotes to the same view) and so
    // does not replay it (laneReadsCommitted records only a real
    // staged-vs-committed gap). One frame per change, never a torn one.
    expect(log).toEqual(["v=0 d=0", "v=1 d=2"]);
    expect(value()).toBe(1);
    expect(isPending(value)).toBe(false);
  });

  // Companion to the above: skipping the replay is per value. When the lane
  // later publishes a DIFFERENT frame, the commit still restores and applies
  // the transaction's frame over the optimistic one.
  it("a later lane frame differs: the commit re-applies the transaction's frame", async () => {
    const tick = () => new Promise<void>(r => setTimeout(r, 0));
    const drain = async () => {
      for (let i = 0; i < 6; i++) await tick();
      flush();
    };
    const [serverValue, setServerValue] = createSignal(0);
    const log: string[] = [];
    let release!: () => void;
    let value!: SourceAccessor<number>;
    let setOptimistic!: (v: number) => void;
    createRoot(() => {
      [value, setOptimistic] = createOptimistic(serverValue);
      const doubled = createMemo(() => value() * 2);
      createRenderEffect(
        () => `v=${value()} d=${doubled()}`,
        s => {
          log.push(s);
        }
      );
    });
    flush();
    log.length = 0;

    const run = action(function* () {
      setServerValue(1);
      yield new Promise<void>(r => (release = r));
      setOptimistic(1); // lane applies the frame the transaction already holds
      yield Promise.resolve();
      setOptimistic(5); // lane applies a different frame; the mark clears
      yield new Promise<void>(r => (release = r));
    });
    const done = run();
    await drain();
    release();
    await drain();
    expect(log).toEqual(["v=1 d=2", "v=5 d=10"]);

    release();
    await done;
    await drain();
    // Commit: the override reverts and the transaction's frame is back.
    expect(value()).toBe(1);
    expect(log.at(-1)).toBe("v=1 d=2");
  });

  it("simple graph: override visible ambiently until its own fetch settles", async () => {
    const [id, setId] = createSignal(1);
    const fetcher = deferredFetcher((t: number) => t * 10);

    let data!: SourceAccessor<number>;
    let setData!: (v: number) => void;
    createRoot(() => {
      [data, setData] = createOptimistic(() => fetcher.fetch(id()));
      createRenderEffect(data, () => {});
    });
    flush();
    fetcher.resolveAll();
    await settle();
    expect(data()).toBe(10);

    setId(2);
    setData(99);
    flush();
    expect(data()).toBe(99);

    fetcher.resolveAll();
    await settle();
    expect(data()).toBe(20);
  });
});

describe("A18 (was B4): an override's lifetime is bound to its own async source, not its transition", () => {
  // Maintainer ruling (2026-07-07): "overrides clear when their async source
  // resolves.. otherwise unrelated parts of a transition can get held up
  // waiting for other async to resolve, especially if the optimistic value
  // needs correction and triggers further async." The authoritative value
  // wins the moment it arrives; the correction cascade (and any async it
  // triggers) must not wait for strangers in a merged transition.
  // Re-ruled 2026-07-07b and again 2026-09-09 (#3331): own-source resolution
  // ends the optimism for the GRAPH at once — tracked readers derive from the
  // arrived truth, and that corrected work belongs to the transaction — while
  // the override remains the DISPLAYED value (untracked reads, the applied
  // frame) until the transaction commits. Here `joined` re-derives from the
  // truth and, doing so, observes the unrelated fetch still pending: the
  // transaction holds for it (A15), and the correction reveals with it — one
  // frame, "20|200", never "20|100". (Before, the lane read `mOther`'s
  // committed value, so the transaction closed at the landing and committed
  // `other = 2` while the screen still showed mOther(1).)
  it("entangled: own-source resolution supersedes the override for the graph; display and untracked reads keep it until the merged commit", async () => {
    const [id, setId] = createSignal(1);
    const [other, setOther] = createSignal(1);
    const dataFetch = deferredFetcher((t: number) => t * 10);
    const otherFetch = deferredFetcher((t: number) => t * 100);
    const log: string[] = [];

    let data!: SourceAccessor<number>;
    let setData!: (v: number) => void;
    createRoot(() => {
      [data, setData] = createOptimistic(() => dataFetch.fetch(id()));
      const mOther = createMemo(() => otherFetch.fetch(other()));
      const joined = createMemo(() => `${data()}|${mOther()}`);
      createRenderEffect(joined, v => {
        log.push(v);
      });
    });
    flush();
    dataFetch.resolveAll();
    otherFetch.resolveAll();
    await settle();
    log.length = 0;

    // Entangled refetches + user override.
    setId(2);
    setOther(2);
    setData(99);
    flush();
    expect(data()).toBe(99); // override active while own fetch is in flight (A17)
    expect(log).toEqual(["99|100"]);

    // Own source resolves with a DIFFERENT value: the graph moves to it now
    // (the verdict says the displayed value is not final), while the
    // displayed frame, untracked reads and `latest()` keep the override
    // until the transaction — now holding for the re-derived `joined` —
    // commits (D-34, #4689).
    dataFetch.resolveAll();
    await settle();
    expect(latest(data)).toBe(99);
    expect(isPending(data)).toBe(true);
    expect(data()).toBe(99);
    expect(log).toEqual(["99|100"]);

    otherFetch.resolveAll();
    await settle();
    expect(data()).toBe(20);
    expect(isPending(data)).toBe(false);
    expect(log).toEqual(["99|100", "20|200"]);
  });

  // In the simple (unentangled) graph, own-source resolution and transition
  // completion coincide — the override is visible from the write until the
  // refetch lands, then corrects to the fresh value (never the pre-write one).
  it("simple graph: override visible until its own refetch lands, then corrects to the fresh value", async () => {
    const [id, setId] = createSignal(1);
    const fetcher = deferredFetcher((t: number) => t * 10);
    const valueLog: number[] = [];

    let data!: SourceAccessor<number>;
    let setData!: (v: number) => void;
    createRoot(() => {
      [data, setData] = createOptimistic(() => fetcher.fetch(id()));
      createRenderEffect(data, v => {
        valueLog.push(v);
      });
    });
    flush();
    fetcher.resolveAll();
    await settle();
    expect(valueLog).toEqual([10]);
    valueLog.length = 0;

    // Refetch + user override written while the fetch is in flight.
    setId(2);
    setData(99);
    flush();
    expect(data()).toBe(99);
    expect(valueLog).toEqual([99]);

    fetcher.resolveAll();
    await settle();
    // Own async source resolved: corrected to the fresh value, not the
    // pre-write value.
    expect(data()).toBe(20);
    expect(valueLog).toEqual([99, 20]);
  });

  // #3331 (ruled 2026-09-09): "a new value from the source should remove the
  // optimism immediately.. if it matches then no more work, if it doesn't
  // match then that work gets folded into the parent transition." The arrival
  // is authoritative for the GRAPH the moment it lands — downstream async
  // re-derives from it now, so no waterfall forms behind the override's own
  // downstream flight — while the override stays the DISPLAYED value (the
  // applied frame, untracked reads) until the transaction commits: "when the
  // optimism drops we might not see it until end of transition because it
  // folds into the parent's transition."
  describe("#3331: own-source arrival supersedes the override on landing", () => {
    // The reporter's shape: an optimistic node whose own async derives from a
    // signal, with a further async memo downstream. Click = signal change +
    // override; the override's downstream flight and the source refetch
    // overlap. Before the fix the graph kept deriving from the override until
    // the override's downstream flight landed and only THEN started deriving
    // from the arrived truth — two sequential flights, ~double the delay.
    function reporterGraph() {
      const [value, setValue] = createSignal(0);
      const doubleFetch = deferredFetcher((v: number) => v * 2);
      const flights: Array<{ n: number; resolve: () => void }> = [];
      const log: string[] = [];
      let double!: SourceAccessor<number>;
      let setDouble!: (v: number) => void;
      createRoot(() => {
        [double, setDouble] = createOptimistic(() => doubleFetch.fetch(value()));
        const asyncMemo = createMemo(() => {
          const n = double();
          return new Promise<string>(resolve =>
            flights.push({ n, resolve: () => resolve(`${n} async`) })
          );
        });
        const b = createLoadingBoundary(
          () => `double=${double()} async=${asyncMemo()}`,
          () => "loading"
        );
        createRenderEffect(b, s => {
          log.push(s);
        });
      });
      return { setValue, doubleFetch, flights, log, double, setDouble };
    }

    async function primed() {
      const g = reporterGraph();
      flush();
      g.doubleFetch.resolveAll();
      await settle();
      g.flights.shift()!.resolve();
      await settle();
      expect(g.log.at(-1)).toBe("double=0 async=0 async");
      g.log.length = 0;
      return g;
    }

    it("differing arrival: downstream async restarts from the truth immediately; screen and untracked reads keep what showed until commit", async () => {
      const g = await primed();

      g.setValue(1);
      g.setDouble(3);
      flush();
      // The override's downstream flight (3) is in the air; the screen holds
      // for it (A17: lane effects wait for their downstream async).
      expect(g.flights.map(f => f.n)).toEqual([3]);
      expect(g.log).toEqual([]);
      expect(g.double()).toBe(3);

      // The source lands with 2 ≠ 3. The graph moves to 2 NOW: a flight for 2
      // starts without waiting for the 3-flight.
      g.doubleFetch.resolveAll();
      await settle();
      expect(g.flights.map(f => f.n)).toEqual([3, 2]);
      expect(latest(g.double)).toBe(2); // the arrived truth
      // Untracked read: what the screen shows. The guess never revealed (the
      // lane held on its downstream flight through the boundary), so it is
      // void at the correction and the committed value stays (A18
      // amendment, 2026-10-05: correction display is what showed).
      expect(g.double()).toBe(0);
      expect(isPending(g.double)).toBe(true); // displayed ≠ final
      expect(g.log).toEqual([]);

      // The superseded 3-flight landing changes nothing — it is not the truth.
      g.flights.shift()!.resolve();
      await settle();
      expect(g.log).toEqual([]);
      expect(g.double()).toBe(0);

      // The 2-flight lands: the transaction commits, the optimism is gone.
      g.flights.shift()!.resolve();
      await settle();
      expect(g.log).toEqual(["double=2 async=2 async"]);
      expect(g.double()).toBe(2);
      expect(isPending(g.double)).toBe(false);
    });

    it("equal arrival: confirms silently — no new work, the lane's flight completes the frame", async () => {
      const g = await primed();

      g.setValue(1);
      g.setDouble(2); // the user guessed right
      flush();
      expect(g.flights.map(f => f.n)).toEqual([2]);

      g.doubleFetch.resolveAll();
      await settle();
      // Nothing restarted; the value is simply confirmed.
      expect(g.flights.map(f => f.n)).toEqual([2]);
      expect(latest(g.double)).toBe(2);
      expect(g.double()).toBe(2);
      expect(g.log).toEqual([]); // still held for the downstream flight

      g.flights.shift()!.resolve();
      await settle();
      expect(g.log).toEqual(["double=2 async=2 async"]);
      expect(isPending(g.double)).toBe(false);
    });

    // The source need not be the node's own async. The common real-world
    // shape wraps an async memo synchronously — `createOptimistic(() =>
    // userCategory())` — and the truth reaches the optimistic node as a SYNC
    // recompute when the upstream memo lands. "If the source recomputes it
    // doesn't matter if it is async or not" (maintainer, 2026-09-10).
    it("sync wrapper over an async source: the upstream landing supersedes just the same", async () => {
      const [value, setValue] = createSignal(0);
      const doubleFetch = deferredFetcher((v: number) => v * 2);
      const flights: Array<{ n: number; resolve: () => void }> = [];
      const log: string[] = [];
      let double!: SourceAccessor<number>;
      let setDouble!: (v: number) => void;
      createRoot(() => {
        const upstream = createMemo(() => doubleFetch.fetch(value()));
        [double, setDouble] = createOptimistic(() => upstream());
        const asyncMemo = createMemo(() => {
          const n = double();
          return new Promise<string>(resolve =>
            flights.push({ n, resolve: () => resolve(`${n} async`) })
          );
        });
        const b = createLoadingBoundary(
          () => `double=${double()} async=${asyncMemo()}`,
          () => "loading"
        );
        createRenderEffect(b, s => {
          log.push(s);
        });
      });
      flush();
      doubleFetch.resolveAll();
      await settle();
      flights.shift()!.resolve();
      await settle();
      expect(log.at(-1)).toBe("double=0 async=0 async");
      log.length = 0;

      setValue(1);
      setDouble(3);
      flush();
      expect(flights.map(f => f.n)).toEqual([3]);

      doubleFetch.resolveAll();
      await settle();
      expect(flights.map(f => f.n)).toEqual([3, 2]);
      expect(latest(double)).toBe(2);
      expect(double()).toBe(0); // the never-shown guess is void (A18 amendment, 2026-10-05)
      expect(isPending(double)).toBe(true);
      expect(log).toEqual([]);

      flights.shift()!.resolve();
      await settle();
      expect(log).toEqual([]);
      flights.shift()!.resolve();
      await settle();
      expect(log).toEqual(["double=2 async=2 async"]);
      expect(double()).toBe(2);
      expect(isPending(double)).toBe(false);
    });

    // Ordering: "a new value from the source" postdates the override. A
    // source write and an override in the SAME batch derive nothing new —
    // the override is written over that batch's truth knowingly and stays the
    // graph's value until the commit reveals it.
    it("same-batch source write and override: the override is the newer intent, no supersession", async () => {
      const [sig, setSig] = createSignal(1);
      const log: number[] = [];
      let node!: SourceAccessor<number>;
      let setNode!: (v: number) => void;
      createRoot(() => {
        [node, setNode] = createOptimistic(() => sig() * 2);
        const derived = createMemo(() => node() + 1);
        createRenderEffect(derived, v => {
          log.push(v);
        });
      });
      flush();
      expect(log).toEqual([3]);

      let release!: () => void;
      const run = action(function* () {
        setSig(2); // truth: 4
        setNode(9); // override written over it, same batch
        yield new Promise<void>(r => (release = r));
      });
      const done = run();
      await settle();
      expect(node()).toBe(9);
      expect(latest(node)).toBe(9); // not superseded: the override is the graph's value
      expect(isPending(node)).toBe(true); // ...though the held 4 differs (A24)
      expect(log).toEqual([3, 10]); // derivation follows the override

      release();
      await done;
      await settle();
      await settle();
      expect(node()).toBe(4);
      expect(log.at(-1)).toBe(5);
    });

    // Holds, not actions (re-pinned 2026-12-11, Ryan: actions don't matter).
    // Two rapid actions on one node merge into one hold, and the OLDER
    // action's refetch can land after the newer override. Its answer is the
    // hold's truth like any landing: it is staged beneath the guess and its
    // downstream asks (D-34), so isPending is true. Nothing leaks back: the
    // screen and latest() keep the guess until the merged commit, and the
    // newer answer replaces it in the hold, so the commit shows it once.
    it("holds only: an older action's answer beneath a newer action's guess stays off screen until the merged commit — no leak-back", async () => {
      const resolveUp: Array<(v: number) => void> = [];
      const flights: Array<{ n: number; resolve: () => void }> = [];
      const log: string[] = [];
      let upstream!: SourceAccessor<number>;
      let double!: SourceAccessor<number>;
      let setDouble!: (v: number) => void;
      createRoot(() => {
        upstream = createMemo(() => new Promise<number>(r => resolveUp.push(r)));
        [double, setDouble] = createOptimistic(() => upstream());
        const asyncMemo = createMemo(() => {
          const n = double();
          return new Promise<string>(resolve =>
            flights.push({ n, resolve: () => resolve(`${n} async`) })
          );
        });
        const b = createLoadingBoundary(
          () => `double=${double()} async=${asyncMemo()}`,
          () => "loading"
        );
        createRenderEffect(b, s => {
          log.push(s);
        });
      });
      flush();
      resolveUp.shift()!(0);
      await settle();
      flights.shift()!.resolve();
      await settle();
      expect(log.at(-1)).toBe("double=0 async=0 async");
      log.length = 0;

      const releases: Array<() => void> = [];
      const select = action(function* (guess: number) {
        setDouble(guess);
        yield new Promise<void>(r => releases.push(r));
        refresh(upstream);
      });

      const a = select(3);
      flush();
      const b = select(5);
      flush();
      expect(flights.map(f => f.n)).toEqual([3, 5]);
      expect(double()).toBe(5);
      flights.shift()!.resolve();
      flights.shift()!.resolve();
      await settle();
      expect(log.at(-1)).toBe("double=5 async=5 async");
      log.length = 0;

      // Action A (older) completes: its refetch answers 2 ≠ the displayed 5.
      releases[0]();
      await settle();
      expect(resolveUp).toHaveLength(1);
      resolveUp.shift()!(2);
      await settle();
      // The hold's truth: its downstream asks, the screen does not move.
      expect(flights.map(f => f.n)).toEqual([2]);
      expect(latest(double)).toBe(5); // the displayed guess, until the commit
      expect(double()).toBe(5);
      expect(isPending(double)).toBe(true); // the held 2 differs (A24)
      expect(log).toEqual([]);

      // Action B completes: its answer 6 replaces 2 in the hold.
      releases[1]();
      await settle();
      expect(resolveUp).toHaveLength(1);
      resolveUp.shift()!(6);
      await settle();
      expect(flights.map(f => f.n)).toEqual([2, 6]);
      expect(latest(double)).toBe(5); // the displayed guess, until the commit (D-34, #4689)
      expect(double()).toBe(5);
      expect(log).toEqual([]);

      flights.shift()!.resolve(); // superseded by 6's request: no frame
      await settle();
      expect(log).toEqual([]);
      flights.shift()!.resolve();
      await a;
      await b;
      await settle();
      expect(log).toEqual(["double=6 async=6 async"]);
      expect(double()).toBe(6);
      expect(isPending(double)).toBe(false);
    });

    // Same-value twin (review on #3347): the newer action predicts the SAME
    // value as the older one. The write takes the same-value fast path — no
    // new override, the holds merge — and asks nothing new downstream. Holds,
    // not actions (re-pinned 2026-12-11): the older action's answer is the
    // merged hold's truth like any landing, so its downstream asks and reads
    // pending, while the screen keeps the guess until the merged commit.
    it("holds only: a same-value re-prediction asks nothing new; an older action's answer beneath it is the hold's truth", async () => {
      const resolveUp: Array<(v: number) => void> = [];
      const flights: Array<{ n: number; resolve: () => void }> = [];
      const pendingLog: boolean[] = [];
      let upstream!: SourceAccessor<number>;
      let double!: SourceAccessor<number>;
      let asyncMemo!: SourceAccessor<string>;
      let setDouble!: (v: number) => void;
      createRoot(() => {
        upstream = createMemo(() => new Promise<number>(r => resolveUp.push(r)));
        [double, setDouble] = createOptimistic(() => upstream());
        asyncMemo = createMemo(() => {
          const n = double();
          return new Promise<string>(resolve =>
            flights.push({ n, resolve: () => resolve(`${n} async`) })
          );
        });
        createRenderEffect(
          () => [double(), asyncMemo(), isPending(asyncMemo)] as const,
          () => {}
        );
        createRenderEffect(
          () => isPending(asyncMemo),
          p => void pendingLog.push(p)
        );
      });
      flush();
      resolveUp.shift()!(0);
      await settle();
      flights.shift()!.resolve();
      await settle();
      pendingLog.length = 0;

      const releases: Array<() => void> = [];
      const select = action(function* (guess: number) {
        setDouble(guess);
        yield new Promise<void>(r => releases.push(r));
        refresh(upstream);
      });

      const a = select(5);
      flush();
      const b = select(5); // same value: fast path
      flush();
      expect(flights.map(f => f.n)).toEqual([5]);
      flights.shift()!.resolve();
      await settle();
      expect([double(), isPending(asyncMemo)]).toEqual([5, false]);
      pendingLog.length = 0;

      // Action A (older) completes: its refetch answers 2 ≠ the displayed 5,
      // the hold's truth beneath the guess (D-34): its downstream asks.
      releases[0]();
      await settle();
      expect(resolveUp).toHaveLength(1);
      resolveUp.shift()!(2);
      await settle();
      expect(flights.map(f => f.n)).toEqual([2]);
      expect(latest(double)).toBe(5); // the displayed guess, until the commit
      expect(isPending(asyncMemo)).toBe(true);
      expect(pendingLog).toEqual([true]);

      // Action B (the override's own) completes: its answer supersedes.
      releases[1]();
      await settle();
      expect(resolveUp).toHaveLength(1);
      resolveUp.shift()!(6);
      await settle();
      expect(flights.map(f => f.n)).toEqual([2, 6]);
      expect(latest(double)).toBe(5); // the displayed guess, until the commit (D-34, #4689)
      flights.shift()!.resolve(); // superseded by 6's request
      flights.shift()!.resolve();
      await a;
      await b;
      await settle();
      expect([double(), isPending(asyncMemo)]).toEqual([6, false]);
    });

    it("no downstream async: a differing arrival corrects at the landing (simple graph, unchanged)", async () => {
      const [value, setValue] = createSignal(0);
      const doubleFetch = deferredFetcher((v: number) => v * 2);
      const log: number[] = [];
      let double!: SourceAccessor<number>;
      let setDouble!: (v: number) => void;
      createRoot(() => {
        [double, setDouble] = createOptimistic(() => doubleFetch.fetch(value()));
        createRenderEffect(double, v => {
          log.push(v);
        });
      });
      flush();
      doubleFetch.resolveAll();
      await settle();
      log.length = 0;

      setValue(1);
      setDouble(3);
      flush();
      expect(log).toEqual([3]);

      doubleFetch.resolveAll();
      await settle();
      // Nothing else is held: the correction is the commit.
      expect(log).toEqual([3, 2]);
      expect(double()).toBe(2);
      expect(isPending(double)).toBe(false);
    });
  });
});

describe("A19 (was C1): isPending(x) = the observable value of x is not final", () => {
  // Ruling (2026-07-07): three causes of non-finality — (i) write held by a
  // transition (ends at commit), (ii) own async in flight (ends at
  // resolution), (iii) fresh value held uncommitted by an entangled
  // transition (ends at that commit). Pending while any cause holds, final
  // the moment none does. Uninitialized async is loading, not pending —
  // the initial NotReady plays to boundaries (SSR/hydration), see A16.
  // These tests pin the cause-(i) half and the boundary interplay. Causes
  // (ii)/(iii) — verdicts that must survive the transition's death — were
  // implemented by the #2838 redesign and are pinned in the "V1–V4" describe
  // at the bottom of this file.

  it("cause (i): a held trigger write is pending until commit, final at commit", async () => {
    const [tick, setTick] = createSignal(1);
    const fetcher = deferredFetcher((t: number) => t * 10);

    let data!: SourceAccessor<number>;
    createRoot(() => {
      data = createMemo(() => fetcher.fetch(tick()));
      createRenderEffect(data, () => {});
    });
    flush();
    fetcher.resolveAll();
    await settle();
    expect(isPending(tick)).toBe(false);

    setTick(2);
    flush();
    // The write is held: the observable tick() is still 1 — not final.
    expect(tick()).toBe(1);
    expect(isPending(tick)).toBe(true);
    expect(isPending(data)).toBe(true); // its refetch is in flight too

    fetcher.resolveAll();
    await settle();
    // Commit: everything observable is final.
    expect(tick()).toBe(2);
    expect(isPending(tick)).toBe(false);
    expect(isPending(data)).toBe(false);
  });

  it("initialized refetch under a nested loading boundary: content holds, verdicts stay pending until resolution", async () => {
    const [tick, setTick] = createSignal(1);
    const fetcher = deferredFetcher((t: number) => t * 10);
    let rendered: unknown;

    let data!: SourceAccessor<number>;
    createRoot(() => {
      data = createMemo(() => fetcher.fetch(tick()));
      const boundary = createLoadingBoundary(
        () => `v:${data()}`,
        () => "loading"
      );
      createRenderEffect(
        () => (rendered = boundary()),
        () => {}
      );
    });
    flush();
    fetcher.resolveAll();
    await settle();
    expect(rendered).toBe("v:10");

    setTick(2);
    flush();
    // Initialized refetch: no fallback — the boundary holds the old content
    // (fallbacks are for initial loads), and both verdicts report non-final.
    expect(rendered).toBe("v:10");
    expect(isPending(tick)).toBe(true);
    expect(isPending(data)).toBe(true);

    fetcher.resolveAll();
    await settle();
    expect(rendered).toBe("v:20");
    expect(isPending(tick)).toBe(false);
    expect(isPending(data)).toBe(false);
  });

  it("nav revealing an uninitialized async: trigger pending until the new view can show, data is loading (not pending)", async () => {
    const [location, setLocation] = createSignal(1);
    const fetcher = deferredFetcher((t: number) => t * 10);
    let rendered: unknown;

    // page2's data is only read once we navigate — uninitialized until then.
    createRoot(() => {
      const page2Data = createMemo(() => fetcher.fetch(location()));
      const boundary = createLoadingBoundary(
        () => (location() === 2 ? `page2:${page2Data()}` : "page1"),
        () => "fallback"
      );
      createRenderEffect(
        () => (rendered = boundary()),
        () => {}
      );
    });
    flush();
    expect(rendered).toBe("page1");

    setLocation(2);
    flush();
    // The nav can't land yet (page2's data is uninitialized): old view holds,
    // the trigger's observable value is not final.
    expect(rendered).toBe("page1");
    expect(location()).toBe(1);
    expect(isPending(location)).toBe(true);

    fetcher.resolveAll();
    await settle();
    // The new view can show its landed value: nothing is pending anymore.
    expect(rendered).toBe("page2:20");
    expect(location()).toBe(2);
    expect(isPending(location)).toBe(false);
  });
});

describe("A20 (re-ruled 2026-07-13): optimistic writes are verdict-inert — no mask, no announcement", () => {
  // Question-scoped pending model (supersedes the 2026-07-07c mask ruling —
  // see the question-scoped pending plan and question-scoped-pending.test.ts):
  // a read is pending iff a VALUE CHANGE is in flight for it that has not yet
  // revealed, or it carries a live affects() mark.
  //
  // - An active optimistic override DISPLAYS (A17 unchanged) but neither
  //   announces pending on its own slot nor silences anyone else's. A real
  //   question change upstream keeps the slot pending right through the
  //   override — honest mixed state.
  // - Same-question motion (a confirming refetch of unchanged inputs) is
  //   quiet: not pending, override or no override.
  // - Plain reads watch the committed channel: pending during an in-flight
  //   NEW-question fetch AND while a resolved value is still held by its
  //   transition.
  // - `latest` reads watch the fresh channel: holds never pend it, only an
  //   actually-in-flight new-question fetch does.

  it("optimistic computed: an upstream question change pends the slot while the override displays", async () => {
    const fetcher = deferredFetcher((t: number) => t * 10);
    const [id, setId] = createSignal(1);
    let data!: SourceAccessor<number>;
    let setData!: (v: number) => void;
    createRoot(() => {
      [data, setData] = createOptimistic(() => fetcher.fetch(id()));
      createRenderEffect(data, () => {});
    });
    flush();
    fetcher.resolveAll();
    await settle();
    expect(isPending(data)).toBe(false);

    setId(2);
    setData(999); // prediction for id=2
    flush();
    expect(data()).toBe(999); // A17: the override is the value
    expect(isPending(id)).toBe(true); // plain channel: held write, superseded at commit
    expect(isPending(data)).toBe(true); // id=2's answer is in flight — the write can't silence it
    expect(isPending(() => latest(data))).toBe(true); // the fresh channel awaits the same answer

    fetcher.resolveAll();
    await settle();
    // Own source landed: override cleared (A18), everything final at once.
    expect(data()).toBe(20);
    expect(isPending(id)).toBe(false);
    expect(isPending(data)).toBe(false);
    expect(isPending(() => latest(data))).toBe(false);
  });

  it("optimistic signal in an action: the override never reads pending — the affordance IS the flag", async () => {
    // The flag pattern: `adding()` itself is the affordance you render.
    // Deriving "action in flight" from isPending(adding) misreads the model —
    // optimistic writes are verdict-inert; read the optimistic value, not a
    // verdict about it.
    const [adding, setAdding] = createOptimistic(false);
    let release!: () => void;
    let run!: () => Promise<void>;
    createRoot(() => {
      createRenderEffect(adding, () => {});
      run = action(function* () {
        setAdding(true);
        yield new Promise<void>(r => (release = r));
      });
    });
    flush();
    expect(isPending(adding)).toBe(false);

    const done = run();
    flush();
    expect(adding()).toBe(true); // override visible (A17) — this is the affordance
    expect(isPending(adding)).toBe(false); // verdict-inert: no change in flight for this slot

    release();
    await done;
    await settle();
    expect(adding()).toBe(false);
    expect(isPending(adding)).toBe(false);
  });

  it("store: an optimistic edit reads settled on the leaves it touched; untouched siblings stay settled too", async () => {
    let release!: () => void;
    let run!: () => Promise<void>;
    let state!: { title: string; author: string };
    let setState!: (fn: (s: { title: string; author: string }) => void) => void;
    createRoot(() => {
      [state, setState] = createOptimisticStore({ title: "t1", author: "a1" });
      createRenderEffect(
        () => `${state.title}|${state.author}`,
        () => {}
      );
      run = action(function* () {
        setState(s => {
          s.title = "t2";
        });
        yield new Promise<void>(r => (release = r));
      });
    });
    flush();

    const done = run();
    flush();
    expect(state.title).toBe("t2");
    // Plain optimistic store: no source can supersede anything (non-derived),
    // and the write is verdict-inert — nothing reads pending.
    expect(isPending(() => state.title)).toBe(false);
    expect(isPending(() => state.author)).toBe(false);

    release();
    await done;
    await settle();
    expect(state.title).toBe("t1"); // reverted (non-derived store: transaction-scoped)
    expect(isPending(() => state.title)).toBe(false);
    expect(isPending(() => state.author)).toBe(false);
  });

  it("no store-wide mask: an optimistic write mid-refetch cannot silence a question change (A21 deleted)", async () => {
    // Re-ruled 2026-07-13 (question-scoped pending): the old A21 pin here
    // asserted the exact "foos bug" — one optimistic write silenced the whole
    // store while an unrelated new question was still in flight. Under the
    // question-scoped model a new question (tick changed) pends every leaf
    // until its answer reveals, and the optimistic write merely displays.
    // Writers who really do know the refetch's scope declare it with
    // affects(); nothing turns pending OFF.
    let resolveFetch!: (v: { title: string; author: string }) => void;
    const [tick, setTick] = createSignal(0);
    let state!: { title: string; author: string };
    let setState!: (fn: (s: { title: string; author: string }) => void) => void;
    createRoot(() => {
      [state, setState] = createOptimisticStore(
        () => {
          tick();
          return new Promise<{ title: string; author: string }>(r => (resolveFetch = r));
        },
        { title: "t0", author: "a0" }
      );
      createRenderEffect(
        () => `${state.title}|${state.author}`,
        () => {}
      );
    });
    flush();
    resolveFetch({ title: "t1", author: "a1" });
    await settle();
    expect(isPending(() => state.title)).toBe(false);

    // Contrast (proves the probes are live): a pure refetch pends every leaf.
    setTick(1);
    flush();
    expect(isPending(() => state.title)).toBe(true);
    expect(isPending(() => state.author)).toBe(true);

    // An optimistic write mid-refetch displays immediately but is
    // verdict-inert: the in-flight question change keeps EVERY leaf pending,
    // written and untouched alike.
    setState(s => {
      s.title = "t-opt";
    });
    flush();
    expect(state.title).toBe("t-opt");
    expect(isPending(() => state.title)).toBe(true);
    expect(isPending(() => state.author)).toBe(true);

    // Fresh data lands: override consumed, answer revealed — settled.
    resolveFetch({ title: "t2", author: "a2" });
    await settle();
    expect(state.title).toBe("t2");
    expect(isPending(() => state.title)).toBe(false);

    // A later real input change pends again (verdicts stayed live).
    setTick(2);
    flush();
    expect(isPending(() => state.title)).toBe(true);
    expect(isPending(() => state.author)).toBe(true);
    resolveFetch({ title: "t3", author: "a3" });
    await settle();
    expect(isPending(() => state.title)).toBe(false);
  });
});

describe("A22: pending is per-node — store-wide is only the firewall's own work (A9/A21)", () => {
  const tick = () => new Promise(r => setTimeout(r, 0));

  it("a plain store written in a transition pends exactly the touched leaves", async () => {
    const [x, setX] = createStore({ count: 0, foo: 0 });
    let resolveDownstream!: () => void;

    const dispose = createRoot(d => {
      const downstream = createMemo(async () => {
        const v = x.count;
        if (v > 0) await new Promise<void>(r => (resolveDownstream = r));
        return v;
      });
      createRenderEffect(
        () => downstream(),
        () => {}
      );
      createRenderEffect(
        () => [x.count, x.foo],
        () => {}
      );
      return d;
    });
    flush();
    await tick();

    // Write (all writes are transitions): downstream async holds the commit.
    setX(s => {
      s.count++;
    });
    flush();
    expect(x.count).toBe(0); // held
    expect(isPending(() => x.count)).toBe(true); // the touched leaf
    expect(isPending(() => x.foo)).toBe(false); // untouched sibling
    expect(isPending(() => x)).toBe(false); // proxy-level read: nothing

    resolveDownstream();
    await tick();
    flush();
    expect(x.count).toBe(1);
    expect(isPending(() => x.count)).toBe(false);
    dispose();
  });

  // Q-A's escape hatch (plan §41.4): a container nobody subscribes to is
  // staged without a node — the backing swap and the fold queue are the
  // whole staging — and the seam materializes and holds the node only when
  // the flush parks. The hold must then cover keys no reader ever asked for:
  // a handler's read of one sees the committed frame until the landing.
  it("a never-read key of a container held through a park reads committed until the landing", async () => {
    const [x, setX] = createStore({ count: 0, foo: 0 });
    let resolveDownstream!: () => void;
    const dispose = createRoot(d => {
      const downstream = createMemo(async () => {
        const v = x.count;
        if (v > 0) await new Promise<void>(r => (resolveDownstream = r));
        return v;
      });
      createRenderEffect(
        () => downstream(),
        () => {}
      );
      return d;
    });
    flush();
    await tick();

    setX(s => {
      s.count++;
      s.foo = 5; // no node: never read before this write
    });
    flush();
    expect(x.count).toBe(0); // held
    expect(x.foo).toBe(0); // held too — not folded under the park

    resolveDownstream();
    await tick();
    flush();
    expect(x.count).toBe(1);
    expect(x.foo).toBe(5);
    dispose();
  });

  it("a projection write held by downstream async pends only the written leaf", async () => {
    const [$src, setSrc] = createSignal(1);
    let resolveDownstream!: () => void;
    let proj!: { a: number; b: number };

    const dispose = createRoot(d => {
      proj = createProjection(
        (s: { a: number; b: number }) => {
          s.a = $src() * 10;
        },
        { a: 0, b: 0 }
      );
      const downstream = createMemo(async () => {
        const v = proj.a;
        if (v > 10) await new Promise<void>(r => (resolveDownstream = r));
        return v;
      });
      createRenderEffect(
        () => downstream(),
        () => {}
      );
      createRenderEffect(
        () => [proj.a, proj.b],
        () => {}
      );
      return d;
    });
    flush();
    await tick();

    setSrc(2);
    flush();
    expect(proj.a).toBe(10); // held at the stale committed value
    expect(isPending(() => proj.a)).toBe(true);
    expect(isPending(() => proj.b)).toBe(false);

    resolveDownstream();
    await tick();
    flush();
    expect(proj.a).toBe(20);
    expect(isPending(() => proj.a)).toBe(false);
    dispose();
  });

  // Re-pinned 2026-10-03 (L2, signal parity): the fetch's landing resumes
  // the frame that asked it; the downstream re-pass over the landed value is
  // that frame's work, and its flight holds the frame — `data` reveals with
  // `downstream`, as a memo chain's `a` does under `b`'s flight (the signal
  // twin reads `a=10, pending` through phase 2). The old pin (leaves commit
  // under the downstream hold) was the pre-L2 firewall's own commit — and
  // under L2 it held only while the frame's render reader dropped its link
  // to the flight on re-run (the frame landed with its flight still up).
  it("verdicts never inherit consumers' in-flight state: leaves reveal with the frame the landing resumes", async () => {
    const [$id, setId] = createSignal(1);
    let resolveFetch!: () => void;
    let resolveDownstream!: () => void;
    let gate = false;
    let store!: { data: number; other: number };

    const dispose = createRoot(d => {
      [store] = createStore(
        async (s: { data: number; other: number }) => {
          const id = $id();
          if (gate) await new Promise<void>(r => (resolveFetch = r));
          s.data = id * 10;
        },
        { data: 0, other: 0 }
      );
      const downstream = createMemo(async () => {
        const v = store.data;
        if (v > 10) await new Promise<void>(r => (resolveDownstream = r));
        return v;
      });
      createRenderEffect(
        () => downstream(),
        () => {}
      );
      createRenderEffect(
        () => [store.data, store.other],
        () => {}
      );
      return d;
    });
    flush();
    await tick();
    gate = true;

    // Phase 1 — the firewall's own fetch in flight: store-wide (A9).
    setId(2);
    flush();
    expect(isPending(() => store.data)).toBe(true);
    expect(isPending(() => store.other)).toBe(true);

    // Phase 2 — the fetch lands and the frame resumes: downstream re-passes
    // over the landed value and goes async, holding the frame — the landed
    // `data` is a value change in flight (pending, A24); the untouched
    // sibling has none (per-node).
    resolveFetch();
    await tick();
    expect(store.data).toBe(10);
    expect(isPending(() => store.data)).toBe(true);
    expect(isPending(() => store.other)).toBe(false);

    resolveDownstream();
    await tick();
    flush();
    expect(store.data).toBe(20);
    expect(isPending(() => store.data)).toBe(false);
    dispose();
  });
});

describe("A23: the isPending probe is reads-only — returns are never inspected", () => {
  const tick = () => new Promise(r => setTimeout(r, 0));

  it("returning the store proxy reads nothing; reads are what report", async () => {
    const [$id, setId] = createSignal(1);
    let store!: { data: number };

    const dispose = createRoot(d => {
      [store] = createStore(
        async (s: { data: number }) => {
          const id = $id();
          await Promise.resolve();
          s.data = id * 10;
        },
        { data: 0 }
      );
      createRenderEffect(
        () => store.data,
        () => {}
      );
      return d;
    });
    flush();
    await tick();

    // Firewall refetch in flight:
    setId(2);
    flush();
    expect(isPending(() => store.data)).toBe(true); // leaf read reports (A9)
    expect(isPending(() => ({ ...store }))).toBe(true); // spread reads report
    expect(isPending(() => store)).toBe(false); // the return value means nothing

    await tick();
    expect(isPending(() => store.data)).toBe(false);
    dispose();
  });
});

/**
 * V1–V4 — the four known violations found while characterizing the
 * blocked-merged-transition window (2026-07-06/07), fixed by the #2838
 * companion/shadow redesign (2026-07-07). Formerly `it.fails` pins in
 * spec-async-open-questions.test.ts; promoted here on the day they flipped.
 *
 * The "blocked-merged window": a node's own fetch resolved, but a shared
 * reader entangles it with another still-pending async source, so nothing
 * commits yet.
 */
describe("V1–V5: verdicts in and after the blocked-merged window (fixed 2026-07-07)", () => {
  // Shared harness: data's async is entangled with a second async source
  // through a shared reader; data's own fetch has resolved, but the merged
  // transition is still blocked on the other fetch.
  async function enterBlockedWindow(kind: "plain" | "optimistic", prime: boolean) {
    const [id, setId] = createSignal(1);
    const [other, setOther] = createSignal(1);
    const dataFetch = deferredFetcher((t: number) => t * 10);
    const otherFetch = deferredFetcher((t: number) => t * 100);

    let data!: SourceAccessor<number>;
    createRoot(() => {
      if (kind === "plain") {
        data = createMemo(() => dataFetch.fetch(id()));
      } else {
        data = createOptimistic(() => dataFetch.fetch(id()))[0];
      }
      const mOther = createMemo(() => otherFetch.fetch(other()));
      const joined = createMemo(() => `${data()}|${mOther()}`);
      createRenderEffect(joined, () => {});
    });
    flush();
    dataFetch.resolveAll();
    otherFetch.resolveAll();
    await settle();
    if (prime) {
      latest(data);
      isPending(data);
    }

    setId(2);
    setOther(2);
    flush();
    dataFetch.resolveAll();
    await settle();
    // In the window now: data's fetch resolved to 20, transition blocked on other.
    return {
      data,
      finish: async () => {
        otherFetch.resolveAll();
        await settle();
      }
    };
  }

  // Control: the plain memo's behavior in the window — the reference point
  // A13 holds the resting optimistic node to.
  it("control (plain memo): stale read, fresh latest, isPending true in the window", async () => {
    const w = await enterBlockedWindow("plain", true);
    expect(w.data()).toBe(10);
    expect(latest(w.data)).toBe(20);
    expect(isPending(w.data)).toBe(true);
    await w.finish();
    expect(w.data()).toBe(20);
    expect(isPending(w.data)).toBe(false);
  });

  // V1 (A13): a resting optimistic node in the window matches the plain-memo
  // control — stale read, isPending TRUE. Fixed by (a) removing the #2799
  // carve-out from computePendingState (a resting node never holds a revert
  // target — revert targets only coexist with an ACTIVE override — so a held
  // value on a resting node is always a refetch/transition hold), and (b)
  // asyncWrite's resting hold syncing companions like every other write.
  it("V1/A13: resting optimistic reports isPending true in the window", async () => {
    const w = await enterBlockedWindow("optimistic", true);
    expect(w.data()).toBe(10);
    expect(latest(w.data)).toBe(20);
    expect(isPending(w.data)).toBe(true);
    await w.finish();
    expect(w.data()).toBe(20);
    expect(isPending(w.data)).toBe(false);
  });

  // V1, unprimed variant: companions created *inside* the window must derive
  // the same verdict as pre-existing ones — verdicts don't depend on when the
  // consumer first probed.
  it("V1/A13: a companion created inside the window derives the same verdict", async () => {
    const w = await enterBlockedWindow("optimistic", false);
    expect(isPending(w.data)).toBe(true);
    await w.finish();
    expect(isPending(w.data)).toBe(false);
  });

  // V2 (A7/A13): latest()'s verdict must not be read-order dependent. An
  // early probe (made while both fetches were in flight) must not freeze the
  // shadow at the stale value for the rest of the window. Fixed by the same
  // resting-hold companion sync: the arriving value is pushed into the
  // shadow instead of waiting for a recompute that never comes.
  it("V2/A7: an early probe does not freeze latest() at the stale value for the window", async () => {
    const w = await enterBlockedWindow("optimistic", true);
    // (enterBlockedWindow probed once in-flight via prime, then the data
    // fetch landed.) latest() now shows the fresh in-flight value:
    expect(latest(w.data)).toBe(20);
    expect(isPending(w.data)).toBe(true);
    await w.finish();
    expect(latest(w.data)).toBe(20);
    expect(isPending(w.data)).toBe(false);
  });

  // V3 (A19): isPending is data-centric — cause (ii) of non-finality (own
  // async in flight) survives the transition's death. In pure-signals graphs
  // (no render-effect reporters) the transition completes on the first flush
  // while the refetch is still in flight; the companion must re-derive from
  // the data's state, not keep a transition-scoped verdict. Fixed by the
  // settlement checkpoint: optimistic reverts re-derive companions from
  // committed state (snapCompanionsToState).
  it("V3/A19: isPending stays true during the post-transition refetch window", async () => {
    const [tick, setTick] = createSignal(1);
    const fetcher = deferredFetcher((t: number) => t * 10);

    let data!: SourceAccessor<number>;
    createRoot(() => {
      data = createMemo(() => fetcher.fetch(tick()));
    });

    isPending(data); // companion exists before the write
    fetcher.resolveAll();
    await settle();
    expect(latest(data)).toBe(10);
    expect(isPending(data)).toBe(false);

    setTick(2);
    flush();
    // Transition already completed (no reporters), refetch in flight, the
    // observable value is the stale 10 — not final, so pending is true.
    expect(latest(data)).toBe(10);
    expect(isPending(data)).toBe(true);

    fetcher.resolveAll();
    await settle();
    expect(latest(data)).toBe(20);
    expect(isPending(data)).toBe(false);
  });

  // V4 — RE-RULED 2026-07-07c: the latest-form filter is GONE. `latest`
  // strips holds (a held value is its self-applied override — mask), never
  // in-flight async: a leaf downstream of an in-flight firewall refetch is
  // pending in BOTH forms ("true only if downstream of in-progress async"
  // includes the refetch). The row-scoped quiet that the old filter provided
  // is served by co-written data flags, not by verdict forms. What survives
  // of V4 is the stuck-companion fix: once the refresh settles, both
  // verdicts clear (the firewall's status change pokes probed leaf
  // companions).
  it("V4/A20: both forms report a pure firewall refresh on a resting leaf, and both clear at settle", async () => {
    let resolveFetch!: (n: number) => void;
    const [tick, setTick] = createSignal(0);
    let state!: { title: string };
    createRoot(() => {
      [state] = createOptimisticStore(
        async (s: { title: string }) => {
          tick();
          const n = await new Promise<number>(r => (resolveFetch = r));
          s.title = "server" + n;
        },
        { title: "init" }
      );
      createRenderEffect(
        () => state.title,
        () => {}
      );
    });
    flush();
    resolveFetch(1);
    await settle();
    expect(state.title).toBe("server1");

    // Pure refresh: no optimistic edit anywhere, the fetch is in flight —
    // both channels are superseded by it, so both forms report it.
    setTick(1);
    flush();
    expect(isPending(() => state.title)).toBe(true);
    expect(isPending(() => latest(() => state.title))).toBe(true);

    resolveFetch(2);
    await settle();
    expect(state.title).toBe("server2");
    expect(isPending(() => state.title)).toBe(false);
    expect(isPending(() => latest(() => state.title))).toBe(false);
  });

  // V5 (A17/A18 corollary — found and fixed with the revert-target
  // elimination, 2026-07-07b): an authoritative refetch value held in the
  // blocked-merged window must survive a first optimistic write. The old
  // model stashed a revert target on first override (`_pendingValue =
  // _value`), clobbering the held refetch result; the override's revert then
  // resurrected the STALE committed value. With no revert targets, the held
  // value stays a pending commit and elevates at its own transition's commit
  // — unobservably under the override (A17) — so the revert reveals the
  // refetch result.
  it("V5/A17: optimistic write in the blocked window does not clobber the held refetch value", async () => {
    const [id, setId] = createSignal(1);
    const [other, setOther] = createSignal(1);
    const dataFetch = deferredFetcher((t: number) => t * 10);
    const otherFetch = deferredFetcher((t: number) => t * 100);

    let data!: SourceAccessor<number>;
    let setData!: (v: number) => void;
    let release!: () => void;
    let run!: () => Promise<void>;
    createRoot(() => {
      [data, setData] = createOptimistic(() => dataFetch.fetch(id()));
      const mOther = createMemo(() => otherFetch.fetch(other()));
      const joined = createMemo(() => `${data()}|${mOther()}`);
      createRenderEffect(joined, () => {});
      run = action(function* () {
        setData(999);
        yield new Promise<void>(r => (release = r));
      });
    });
    flush();
    dataFetch.resolveAll();
    otherFetch.resolveAll();
    await settle();
    expect(data()).toBe(10);

    // Enter the blocked window: data's fetch lands (20, held), other pending.
    setId(2);
    setOther(2);
    flush();
    dataFetch.resolveAll();
    await settle();
    expect(latest(data)).toBe(20);

    // Optimistic write while the window holds 20.
    const done = run();
    flush();
    expect(data()).toBe(999); // override visible (A17)

    // Everything settles: other fetch lands, action releases, override reverts.
    otherFetch.resolveAll();
    await settle();
    release();
    await done;
    await settle();

    // The refetch produced 20 for id=2; the revert must reveal it, not 10.
    expect(data()).toBe(20);
    expect(latest(data)).toBe(20);
    expect(isPending(data)).toBe(false);
  });
});

// A transaction's commit is silent: the staging walk was the notification, and
// every subscriber it marked recomputed under the transaction and parked. A
// reader that links to a held node AFTER that walk — an effect created during
// the hold, a memo first pulled under it — is served the committed value
// (stale-reader rule) and would never hear of the reveal. read() records such
// a reader for the transaction's commit replay (the `_gatedSubs` contract
// lanes use); the transaction's own effects are not recorded — they re-derive
// on their own (parked run / contested re-derive, #3322) and a replay would
// publish the frame twice. Surfaced by the #3330 store twin (a store key first
// read under a held adoption), but a plain signal shows it as well.
describe("a reader that links to a held node during the hold re-derives at the commit", () => {
  const tick = () => new Promise<void>(r => setTimeout(r, 0));
  const drain = async () => {
    for (let i = 0; i < 6; i++) await tick();
    flush();
  };

  it("a render effect created while an action holds a signal write: committed now, the truth at the commit", async () => {
    const [s, setS] = createSignal(0);
    const early: number[] = [];
    createRoot(() => {
      createRenderEffect(
        () => s(),
        v => {
          early.push(v);
        }
      );
    });
    flush();
    let release!: () => void;
    const run = action(function* () {
      setS(1);
      yield new Promise<void>(r => (release = r));
    });
    const done = run();
    await drain();
    const late: number[] = [];
    createRoot(() => {
      createRenderEffect(
        () => s(),
        v => {
          late.push(v);
        }
      );
    });
    flush();
    expect(early).toEqual([0]);
    expect(late).toEqual([0]);
    release();
    await done;
    await drain();
    expect(early).toEqual([0, 1]);
    expect(late).toEqual([0, 1]);
    expect(s()).toBe(1);
  });

  it("the transaction's own effect is not replayed: one frame per reveal", async () => {
    const [a, setA] = createSignal(0);
    const [b, setB] = createSignal(0);
    const log: string[] = [];
    createRoot(() => {
      createRenderEffect(
        () => `${a()}:${b()}`,
        v => {
          log.push(v);
        }
      );
    });
    flush();
    let release!: () => void;
    const run = action(function* () {
      setA(1);
      yield new Promise<void>(r => (release = r));
    });
    const done = run();
    await drain();
    // A mainline write mid-hold re-runs the effect as a stale reader of the
    // held `a` (masked to 0) — it is the transaction's own effect and
    // re-derives at the commit through the contested path, not a replay.
    setB(1);
    flush();
    expect(log).toEqual(["0:0", "0:1"]);
    release();
    await done;
    await drain();
    expect(log).toEqual(["0:0", "0:1", "1:1"]);
  });
});
