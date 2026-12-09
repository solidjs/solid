import { expect, it } from "vitest";
import {
  action,
  createErrorBoundary,
  createOptimistic,
  createRenderEffect,
  createRoot,
  flush,
  latest,
  refresh
} from "../src/index.js";

const settle = async () => {
  for (let i = 0; i < 6; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

// A guess kept over a different truth lands by the user's `equals` (Q4,
// 2026-12-09). A comparator that throws there is x's error (D-38): staged on
// the held node like any answer, it shows at the reveal through <Errored>
// (D-41), never the truth it could not compare.
it("a comparator that throws at a guess's landing is the node's error, shown at the reveal (D-38)", async () => {
  let server = "B",
    throwNow = false;
  const end = Promise.withResolvers<void>();
  const seen: string[] = [];
  let setX!: (v: string) => void;
  let x!: () => string;
  const dispose = createRoot(d => {
    [x, setX] = createOptimistic(async () => server, {
      equals(a, b) {
        if (throwNow) throw new Error("comparator");
        return a === b;
      }
    });
    const view = createErrorBoundary(
      () => latest(x),
      (e: () => any) => `ERR ${e()?.message}`
    );
    createRenderEffect(view, v => void seen.push(String(v)));
    return d;
  });
  await settle();
  const save = action(function* () {
    setX("G");
    yield end.promise;
  })();
  await settle();
  server = "S";
  refresh(x);
  await settle();
  expect(seen.at(-1)).toBe("G");
  throwNow = true;
  end.resolve();
  await save.catch(() => {});
  await settle();
  throwNow = false;
  expect(seen).toEqual(["B", "G", "ERR comparator"]);
  dispose();
});
