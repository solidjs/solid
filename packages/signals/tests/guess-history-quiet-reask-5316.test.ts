import { afterEach, describe, expect, it, vi } from "vitest";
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
  refresh
} from "../src/index.js";

const settle = async () => {
  for (let r = 0; r < 3; r++) {
    for (let i = 0; i < 10; i++) await Promise.resolve();
    flush();
  }
};
const cleanup: (() => void)[] = [];
afterEach(async () => {
  for (const c of cleanup.splice(0)) c();
  await settle();
});

async function guessInDisposedRoot() {
  let go!: () => void;
  let setG!: (v: number) => void;
  const dispose = createRoot(d => {
    setG = createOptimistic(0)[1];
    return d;
  });
  action(function* () {
    setG(1);
    yield new Promise<void>(r => (go = r));
  })();
  flush();
  await settle();
  go();
  await settle();
  dispose();
  await settle();
}

async function twoRefreshActions(afterYield = false) {
  let resolveFetch!: (v: string) => void;
  let sync = false;
  const seen: string[] = [];
  let o!: () => string;
  createRoot(d => {
    cleanup.push(d);
    const [id] = createSignal(0);
    o = createMemo(() => {
      id();
      return sync ? "c1" : new Promise<string>(r => (resolveFetch = r));
    });
    createRenderEffect(
      () => `${o()}|${latest(o)}|${isPending(o)}`,
      v => void seen.push(v)
    );
  });
  flush();
  resolveFetch("t0");
  await settle();
  const act = () =>
    action(function* () {
      if (afterYield) yield Promise.resolve();
      refresh(o);
      yield new Promise(() => {});
    })();
  sync = true;
  act();
  flush();
  await settle();
  sync = false;
  act();
  flush();
  await settle();
  return seen;
}

// Order matters: the first test runs before any guess in this module instance.
describe("#5316 an earlier guess in another root does not change a later refresh", () => {
  it("F-9 a refresh in flight stays quiet with no guess yet", async () => {
    expect((await twoRefreshActions()).at(-1)).toBe("t0|c1|false");
    expect((await twoRefreshActions(true)).at(-1)).toBe("t0|c1|false");
  });

  it("F-9 a refresh in flight stays quiet after a disposed root's guess", async () => {
    await guessInDisposedRoot();
    expect((await twoRefreshActions()).at(-1)).toBe("t0|c1|false");
  });

  it("F-9 a refresh after a yield stays quiet after a disposed root's guess", async () => {
    await guessInDisposedRoot();
    expect((await twoRefreshActions(true)).at(-1)).toBe("t0|c1|false");
  });

  it("a guess during a refresh in flight does not warn OPTIMISTIC_WRITE_WHILE_LOADING after an earlier guess", async () => {
    await guessInDisposedRoot();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      let resolveFetch!: (v: string) => void;
      let sync = false;
      let o!: () => string;
      let setO!: (v: string) => void;
      createRoot(d => {
        cleanup.push(d);
        const [id] = createSignal(0);
        [o, setO] = createOptimistic(() => {
          id();
          return sync ? "c1" : new Promise<string>(r => (resolveFetch = r));
        });
        createRenderEffect(
          () => o(),
          () => {}
        );
      });
      flush();
      resolveFetch("t0");
      await settle();
      const act = () =>
        action(function* () {
          refresh(o);
          yield new Promise(() => {});
        })();
      sync = true;
      act();
      flush();
      await settle();
      sync = false;
      act();
      flush();
      await settle();
      action(function* () {
        setO("g");
        yield new Promise(() => {});
      })();
      flush();
      await settle();
      const codes = warn.mock.calls.map(c => String(c[0]));
      expect(codes.filter(c => c.includes("OPTIMISTIC_WRITE_WHILE_LOADING"))).toEqual([]);
    } finally {
      warn.mockRestore();
    }
  });
});
