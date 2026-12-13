/**
 * #5240, ruled 12-09 (Q4) and re-confirmed 12-13 (Ryan): the landing uses the
 * node's own `equals`. A comparator that throws there errors the node; with
 * no boundary that halts reactivity, so this case lives in a file of its own.
 */
import {
  action,
  createOptimistic,
  createRenderEffect,
  createRoot,
  flush,
  latest,
  refresh
} from "../src/index.js";

const settle = async (n = 4) => {
  for (let i = 0; i < n; i++) {
    flush();
    await new Promise(r => setTimeout(r, 0));
  }
};

// Ruled 12-09 (Q4), re-confirmed 12-13 (Ryan): the landing uses the
// node's own `equals`, so a comparator that throws there errors the node.
it("a throwing equals comparator: the landing calls it and the node errors", async () => {
  let server = "B",
    throwNow = false,
    calls = 0;
  const errors: string[] = [];
  const onError = (e: unknown) => void errors.push((e as Error).message);
  process.on("unhandledRejection", onError);
  process.on("uncaughtException", onError);
  const end = Promise.withResolvers<void>();
  let screen: unknown, binding: unknown;
  const h = createRoot(dispose => {
    const [x, setX] = createOptimistic(async () => server, {
      equals(a, b) {
        if (throwNow) {
          calls++;
          throw new Error("comparator");
        }
        return a === b;
      }
    });
    createRenderEffect(x, v => void (screen = v));
    createRenderEffect(
      () => latest(x),
      v => void (binding = v)
    );
    return { x, setX, dispose };
  });
  await settle();
  const save = action(function* () {
    h.setX("G");
    yield end.promise;
  })();
  await settle();
  server = "S";
  refresh(h.x);
  await settle();
  expect([screen, binding]).toEqual(["G", "G"]);
  throwNow = true;
  try {
    end.resolve();
    await save.catch(e => onError(e));
    try {
      await settle();
    } catch (e) {
      onError(e);
    }
    expect(calls).toBeGreaterThan(0);
    expect(errors).toContain("comparator");
    expect(() => latest(h.x)).toThrow("comparator");
  } finally {
    throwNow = false;
    process.off("unhandledRejection", onError);
    process.off("uncaughtException", onError);
    h.dispose();
  }
});
