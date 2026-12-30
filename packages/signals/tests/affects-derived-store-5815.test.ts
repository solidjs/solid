import { afterEach, expect, test } from "vitest";
import {
  action,
  affects,
  createMemo,
  createRenderEffect,
  createRoot,
  createSignal,
  createStore,
  flush,
  isPending,
  mapArray,
  untrack
} from "../src/index.js";

let dispose = () => {};
afterEach(() => dispose());

async function runMarkedAction(run: () => void) {
  let resolve!: () => void;
  const done = new Promise<void>(r => {
    resolve = r;
  });
  const act = action(function* () {
    run();
    yield done;
  });
  const p = act();
  flush();
  resolve();
  await p;
  flush();
}

for (const kind of ["last row", "whole list"] as const) {
  test(`#5815 ${kind}: affects() on a list with a derived store scales linearly`, async () => {
    const n = 1000;
    let list!: { id: number; done: boolean }[];
    const states = new Array<boolean>(n);
    createRoot(d => {
      dispose = d;
      [list] = createStore(Array.from({ length: n }, (_, id) => ({ id, done: false })));
      const [open] = createStore(() => list.filter(row => !row.done), []);
      const rows = mapArray(
        () => open,
        (row, idx) => {
          const i = idx();
          createRenderEffect(
            () => isPending(() => row.id),
            v => {
              states[i] = v;
            }
          );
        }
      );
      createRenderEffect(rows, () => {});
    });
    flush();
    expect(states.every(v => v === false)).toBe(true);

    let resolve!: () => void;
    const gate = new Promise<void>(r => {
      resolve = r;
    });
    const start = performance.now();
    const saved = action(function* () {
      if (kind === "last row") affects(list[n - 1], "done");
      else affects(list);
      yield gate;
    })();
    flush();
    expect(states.every(v => v === true)).toBe(true);

    resolve();
    await saved;
    flush();
    expect(performance.now() - start).toBeLessThan(200);
    expect(states.every(v => v === false)).toBe(true);
  });
}

test("#5815 cache invalidation: middle memo recomputing updates marked verdict", async () => {
  let setFlag!: (v: boolean) => void;
  let sigA!: () => number;
  let sigB!: () => number;
  let outer!: () => number;
  let pending = false;

  createRoot(d => {
    dispose = d;
    const [flag, sf] = createSignal(false);
    setFlag = sf;
    const [a] = createSignal(1);
    const [b] = createSignal(2);
    sigA = a;
    sigB = b;
    const middle = createMemo(() => (flag() ? a() : b()));
    outer = createMemo(() => middle() + 10);
    createRenderEffect(
      () => isPending(() => outer()),
      v => {
        pending = v;
      }
    );
  });
  flush();
  expect(pending).toBe(false);

  let releaseA!: () => void;
  const gate = new Promise<void>(r => {
    releaseA = r;
  });
  const saved = action(function* () {
    affects(sigA);
    yield gate;
  })();
  flush();
  // `outer` reads `middle` -> `sigB` (not marked), cached as false.
  expect(pending).toBe(false);

  // `middle` recomputes to read `sigA` while `sigA` is still marked (`markEpoch` unchanged).
  setFlag(true);
  flush();
  expect(pending).toBe(true);

  // `middle` switches back to `sigB` while `sigA` is still marked.
  setFlag(false);
  flush();
  expect(isPending(() => outer())).toBe(false);

  // `sigA` mark releases cleanly.
  void sigB;
  releaseA();
  await saved;
  flush();
  expect(isPending(() => outer())).toBe(false);
});

test("#5815 cache invalidation: writable memo error recovery without _depGen change", async () => {
  let setShouldThrow!: (v: boolean) => void;
  let setInner!: (v: number | ((p: number) => number)) => number;
  let sig!: () => number;
  let outer!: () => number;
  let pending = false;

  createRoot(d => {
    dispose = d;
    const [s] = createSignal(1);
    sig = s;
    const [shouldThrow, st] = createSignal(true);
    setShouldThrow = st;
    const [inner, si] = createSignal(() => {
      const v = s();
      if (shouldThrow()) throw new Error("boom");
      return v;
    });
    setInner = si;
    outer = createMemo(() => {
      try {
        return inner();
      } catch {
        return -1;
      }
    });
    createRenderEffect(
      () => isPending(() => outer()),
      v => {
        pending = v;
      }
    );
  });
  flush();
  expect(pending).toBe(false);

  let release!: () => void;
  const gate = new Promise<void>(r => {
    release = r;
  });
  const saved = action(function* () {
    affects(sig);
    yield gate;
  })();
  flush();
  // `inner` has STATUS_ERROR, so coverage does not flow through it (D-23).
  expect(pending).toBe(false);

  // Manual write clears STATUS_ERROR on `inner` without incrementing `inner._depGen`.
  setShouldThrow(false);
  setInner(42);
  flush();
  expect(pending).toBe(true);

  release();
  await saved;
  flush();
  expect(pending).toBe(false);
});

test("#5815 mid-recompute isPending does not cache partial dependency prefix", async () => {
  let sig!: () => number;
  let setCond!: (v: boolean) => void;
  let trigger!: (v: number) => void;
  let innerMemo!: () => number;
  let outerProbe = false;

  createRoot(d => {
    dispose = d;
    const [v, sv] = createSignal(0);
    const [cond, sc] = createSignal(false);
    const [markedSig] = createSignal(1);
    trigger = sv;
    setCond = sc;
    sig = markedSig;
    innerMemo = createMemo(() => {
      v();
      outerProbe = untrack(() => isPending(() => innerMemo()));
      return cond() ? markedSig() : 0;
    });
    createRenderEffect(innerMemo, () => {});
  });
  flush();
  expect(outerProbe).toBe(false);

  await runMarkedAction(() => {
    affects(sig);
    setCond(true);
    trigger(1);
  });
  // Mid-recompute probe saw only the validated prefix before `markedSig()`, and did
  // not poison the cache for post-recompute probes.
  expect(outerProbe).toBe(false);

  let release!: () => void;
  const gate = new Promise<void>(r => {
    release = r;
  });
  const saved = action(function* () {
    affects(sig);
    yield gate;
  })();
  flush();
  expect(isPending(() => innerMemo())).toBe(true);
  release();
  await saved;
  flush();
});

test("#5815 diamond DAG of memos stays linear with isPending", async () => {
  const L = 22;
  let sig!: () => number;
  let pending = false;

  createRoot(d => {
    dispose = d;
    const [s] = createSignal(1);
    sig = s;
    let layer: (() => number)[] = [createMemo(() => s())];
    for (let i = 0; i < L; i++) {
      const prev = layer;
      layer = [
        createMemo(() => prev[0]() + (prev[1]?.() ?? 0)),
        createMemo(() => prev[0]() - (prev[1]?.() ?? 0))
      ];
    }
    const top = layer[0];
    createRenderEffect(
      () => isPending(() => top()),
      v => {
        pending = v;
      }
    );
  });
  flush();
  expect(pending).toBe(false);

  const start = performance.now();
  let release!: () => void;
  const gate = new Promise<void>(r => {
    release = r;
  });
  const saved = action(function* () {
    affects(sig);
    yield gate;
  })();
  flush();
  expect(pending).toBe(true);
  expect(performance.now() - start).toBeLessThan(100);

  release();
  await saved;
  flush();
  expect(pending).toBe(false);
});
