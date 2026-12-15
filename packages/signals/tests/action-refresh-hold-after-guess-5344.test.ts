/**
 * #5344: an action's `refresh()` holds its answer until the action ends even
 * when another action's guess on the same value came first (D-31, D-33).
 */
import { afterEach, describe, expect, it } from "vitest";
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
  refresh,
  resetErrorHalt,
  type Setter,
  type SourceAccessor
} from "../src/index.js";

const disposers: Array<() => void> = [];
const gates: Array<() => void> = [];

const tick = async () => {
  for (let i = 0; i < 4; i++) {
    flush();
    await new Promise(r => setTimeout(r, 0));
  }
};

const defer = <T = void>() => {
  let res!: (v: T) => void;
  const p = new Promise<T>(r => {
    res = r;
  });
  gates.push(() => res(undefined as T));
  return { p, res };
};

afterEach(async () => {
  for (let g; (g = gates.pop()); ) g();
  await tick();
  for (let d; (d = disposers.pop()); ) d();
  resetErrorHalt();
  flush();
});

const runAction = (fn: () => void, gate: { p: Promise<void> }) =>
  action(function* () {
    fn();
    yield gate.p;
  })();

async function startPair(order: "guess-first" | "refresh-first", A: () => void, B: () => void) {
  if (order === "guess-first") (A(), await tick(), B());
  else (B(), await tick(), A());
  await tick();
}

function setupAsync(build?: (c: SourceAccessor<string>) => () => string) {
  let shown = "";
  let server = "t0";
  const pending: Array<() => void> = [];
  let o!: SourceAccessor<string>;
  let setO!: Setter<string>;
  disposers.push(
    createRoot(dispose => {
      const [c, sc] = createOptimistic(async () => {
        const v = server;
        return await new Promise<string>(r => pending.push(() => r(v)));
      });
      o = c;
      setO = sc;
      const view = build
        ? build(c)
        : () => `screen=${c()} latest=${latest(c)} isPending=${isPending(c)}`;
      createRenderEffect(view, v => void (shown = v));
      return dispose;
    })
  );
  return {
    o,
    setO,
    pending,
    get shown() {
      return shown;
    },
    get server() {
      return server;
    },
    set server(v: string) {
      server = v;
    },
    async load() {
      flush();
      pending.shift()!();
      await tick();
    }
  };
}

async function setupAsyncPair(order: "guess-first" | "refresh-first", yieldRefresh = false) {
  const h = setupAsync();
  await h.load();
  expect(h.shown).toBe("screen=t0 latest=t0 isPending=false");

  const gateA = defer();
  const gateB = defer();
  let delivered: string | undefined;
  await startPair(
    order,
    () => runAction(() => h.setO("guess"), gateA),
    () =>
      action(function* () {
        h.server = "c1";
        if (yieldRefresh) delivered = (yield refresh(h.o)) as string;
        else refresh(h.o);
        yield gateB.p;
      })()
  );
  return {
    o: h.o,
    setO: h.setO,
    pending: h.pending,
    gateA,
    gateB,
    get shown() {
      return h.shown;
    },
    get delivered() {
      return delivered;
    },
    get server() {
      return h.server;
    },
    set server(v: string) {
      h.server = v;
    }
  };
}

describe("#5344 action refresh() holds after another action's guess (D-31, D-33)", () => {
  for (const order of ["guess-first", "refresh-first"] as const) {
    it(`${order}: A ends, then refresh resolves while B is still open`, async () => {
      const h = await setupAsyncPair(order);
      expect(h.shown).toBe("screen=guess latest=guess isPending=false");

      h.gateA.res();
      await tick();
      expect(h.shown).toBe("screen=guess latest=guess isPending=false");

      h.pending.shift()!();
      await tick();
      expect(h.shown).toBe("screen=guess latest=guess isPending=false");

      h.gateB.res();
      await tick();
      expect(h.shown).toBe("screen=c1 latest=c1 isPending=false");
    });

    it(`${order}: refresh resolves while both open, then A ends while B is still open`, async () => {
      const h = await setupAsyncPair(order);

      h.pending.shift()!();
      await tick();
      expect(h.shown).toBe("screen=guess latest=guess isPending=false");

      h.gateA.res();
      await tick();
      expect(h.shown).toBe("screen=guess latest=guess isPending=false");

      h.gateB.res();
      await tick();
      expect(h.shown).toBe("screen=c1 latest=c1 isPending=false");
    });

    it(`${order}: B ends before A, then refresh resolves while A is still open`, async () => {
      const h = await setupAsyncPair(order);

      h.gateB.res();
      await tick();
      expect(h.shown).toBe("screen=guess latest=guess isPending=false");

      h.pending.shift()!();
      await tick();
      expect(h.shown).toBe("screen=guess latest=guess isPending=false");

      h.gateA.res();
      await tick();
      expect(h.shown).toBe("screen=c1 latest=c1 isPending=false");
    });

    it(`${order}: yielding refresh(o) inside B delivers the staged value while screen keeps guess (D-31)`, async () => {
      const h = await setupAsyncPair(order, true);
      expect(h.delivered).toBeUndefined();

      h.pending.shift()!();
      await tick();
      expect(h.delivered).toBe("c1");
      expect(h.shown).toBe("screen=guess latest=guess isPending=false");

      h.gateA.res();
      await tick();
      expect(h.shown).toBe("screen=guess latest=guess isPending=false");

      h.gateB.res();
      await tick();
      expect(h.shown).toBe("screen=c1 latest=c1 isPending=false");
    });

    it(`${order}: downstream memo stays on guess while B is open`, async () => {
      const h = setupAsync(c => {
        const upper = createMemo(() => c().toUpperCase());
        return () => `screen=${upper()} isPending=${isPending(c)}`;
      });
      await h.load();

      const gateA = defer();
      const gateB = defer();
      await startPair(
        order,
        () => runAction(() => h.setO("guess"), gateA),
        () => runAction(() => ((h.server = "val1"), refresh(h.o)), gateB)
      );
      expect(h.shown).toBe("screen=GUESS isPending=false");

      gateA.res();
      await tick();
      h.pending.shift()!();
      await tick();
      expect(h.shown).toBe("screen=GUESS isPending=false");

      gateB.res();
      await tick();
      expect(h.shown).toBe("screen=VAL1 isPending=false");
    });

    it(`${order}: sync createOptimistic refresh in B stays held after A ends`, async () => {
      let shown = "";
      let server = "t0";
      let o!: SourceAccessor<string>;
      let setO!: Setter<string>;
      disposers.push(
        createRoot(dispose => {
          const [c, sc] = createOptimistic(() => server);
          o = c;
          setO = sc;
          createRenderEffect(
            () => `screen=${c()} latest=${latest(c)}`,
            v => void (shown = v)
          );
          return dispose;
        })
      );
      flush();
      await tick();

      const gateA = defer();
      const gateB = defer();
      await startPair(
        order,
        () => runAction(() => setO("guess"), gateA),
        () => runAction(() => ((server = "c1"), refresh(o)), gateB)
      );
      expect(shown).toBe("screen=guess latest=guess");

      gateA.res();
      await tick();
      expect(shown).toBe("screen=guess latest=guess");

      gateB.res();
      await tick();
      expect(shown).toBe("screen=c1 latest=c1");
    });
  }

  it("control: refresh() outside any action commits once A ends and does not hold sibling writes", async () => {
    const h = setupAsync();
    let otherShown = 0;
    let setOther!: Setter<number>;
    disposers.push(
      createRoot(dispose => {
        const [other, so] = createSignal(0);
        setOther = so;
        createRenderEffect(other, v => void (otherShown = v));
        return dispose;
      })
    );
    await h.load();

    const gateA = defer();
    runAction(() => h.setO("guess"), gateA);
    await tick();

    h.server = "c1";
    setOther(1);
    refresh(h.o);
    await tick();
    expect(otherShown).toBe(1);
    expect(h.shown).toBe("screen=guess latest=guess isPending=false");

    gateA.res();
    await tick();
    h.pending.shift()!();
    await tick();
    expect(h.shown).toBe("screen=c1 latest=c1 isPending=false");
  });

  it("chained refreshes: third action C keeps the answer held after A and B end", async () => {
    const h = await setupAsyncPair("guess-first");
    const gateC = defer();
    runAction(() => ((h.server = "c2"), refresh(h.o)), gateC);
    await tick();

    h.gateA.res();
    h.gateB.res();
    await tick();
    while (h.pending.length) h.pending.shift()!();
    await tick();
    expect(h.shown).toBe("screen=guess latest=guess isPending=false");

    gateC.res();
    await tick();
    expect(h.shown).toBe("screen=c2 latest=c2 isPending=false");
  });

  it("same-tick non-action hold: refresh(o) beside a pending async memo holds after A ends", async () => {
    const h = setupAsync(c => () => `o=${c()} isPending=${isPending(c)}`);
    let shownM = -1;
    const pendingM: Array<() => void> = [];
    let setOther!: Setter<number>;
    disposers.push(
      createRoot(dispose => {
        const [other, so] = createSignal(0);
        setOther = so;
        const m = createMemo(async () => {
          const n = other();
          return await new Promise<number>(r => pendingM.push(() => r(n)));
        });
        createRenderEffect(m, v => void (shownM = v));
        return dispose;
      })
    );
    flush();
    h.pending.shift()!();
    pendingM.shift()!();
    await tick();

    const gateA = defer();
    runAction(() => h.setO("guess"), gateA);
    await tick();

    h.server = "c1";
    setOther(1);
    refresh(h.o);
    await tick();

    gateA.res();
    await tick();
    h.pending.shift()!();
    await tick();
    expect(h.shown).toBe("o=guess isPending=false");
    expect(shownM).toBe(0);

    pendingM.shift()!();
    await tick();
    expect(h.shown).toBe("o=c1 isPending=false");
    expect(shownM).toBe(1);
  });
});
