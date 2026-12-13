import { afterEach, describe, expect, it } from "vitest";
import {
  createMemo,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  isPending,
  latest,
  resetErrorHalt
} from "../src/index.js";

function deferred<T = void>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>(r => (resolve = r));
  return { promise, resolve };
}

async function tick(n = 4) {
  for (let i = 0; i < n; i++) await Promise.resolve();
  flush();
}

describe("a derivation reading a held signal through latest()/isPending() keeps its prev", () => {
  afterEach(() => {
    resetErrorHalt();
  });

  for (const kind of ["createSignal", "createMemo"] as const) {
    for (const read of ["latest", "isPending"] as const) {
      it(`${kind} + ${read}(): an equal pass under the hold does not turn the next pass's prev into NOT_PENDING`, async () => {
        const prevs: unknown[] = [];
        const gates = { current: deferred() };
        let setFilter!: (v: string) => void;
        let dispose!: () => void;
        createRoot(d => {
          dispose = d;
          const [filter, set] = createSignal("a");
          setFilter = set;
          const data = createMemo(async () => {
            const f = filter();
            await gates.current.promise;
            return f;
          });
          createRenderEffect(data, () => {});
          const compute = (prev: string[] = []) => {
            read === "latest" ? latest(filter) : isPending(filter);
            prevs.push(prev);
            return [...prev];
          };
          const equals = (a: string[], b: string[]) => a.length === b.length;
          const names =
            kind === "createSignal"
              ? createSignal<string[]>(compute, { equals })[0]
              : createMemo<string[]>(compute, { equals });
          createRenderEffect(names, () => {});
        });
        flush();
        const mountGate = gates.current;
        gates.current = deferred();
        mountGate.resolve();
        await tick();
        expect(prevs).toEqual([[]]);

        setFilter("b");
        flush();
        setFilter("c");
        expect(() => flush()).not.toThrow();
        await tick();
        // (isPending stays true from b to c: its reader does not run again.)
        expect(prevs).toEqual(read === "isPending" ? [[], []] : [[], [], []]);

        gates.current.resolve();
        for (let i = 0; i < 4; i++) await Promise.resolve();
        expect(() => flush()).not.toThrow();
        // (Nor at the landing: its pass over the lane computed what the screen keeps.)
        expect(prevs).toEqual(read === "isPending" ? [[], []] : [[], [], []]);
        dispose();
      });
    }
  }
});
