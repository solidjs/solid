/**
 * #5240, ruled 12-09 (Q4) and re-confirmed 12-13 (Ryan): the landing uses the
 * node's own `equals`. A comparator that throws there errors the node; with
 * no boundary that halts reactivity, so these cases live in a file of their
 * own, each in its own run (a halt stops every later test in the file).
 */
import {
  action,
  createOptimistic,
  createRenderEffect,
  createRoot,
  flush,
  getObserver,
  latest,
  refresh
} from "../src/index.js";
import { REACTIVE_FRAME_READ } from "../src/core/constants.js";
import { resetErrorHalt, transactions } from "../src/core/scheduler.js";

// (Each case halts reactivity: the next starts revived.)
afterEach(() => resetErrorHalt());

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

// A throw while the hold's lanes end (a guess's `equals`, an existing path)
// skips its landing after the scheduler removed it: the registry lets go of
// the hold before that, and disposing the reader leaves nothing.
it("#5240: a hold whose lanes' end throws leaves no mark and retains no reader", async () => {
  const errors: string[] = [];
  const onError = (e: unknown) => void errors.push((e as Error).message);
  process.on("unhandledRejection", onError);
  process.on("uncaughtException", onError);
  const resume = Promise.withResolvers<void>(),
    end = Promise.withResolvers<void>();
  let server = "B",
    finishing = false,
    calls = 0;
  const h = createRoot(dispose => {
    const [x, setX] = createOptimistic(async () => server);
    const [y, setY] = createOptimistic("b", {
      equals(a, b) {
        if (!finishing) return a === b;
        if (++calls === 2) throw new Error("lane teardown");
        return true;
      }
    });
    createRenderEffect(y, () => {});
    return { x, setX, setY, dispose };
  });
  // The kept reader, in a root of its own.
  const reader = createRoot(d => {
    let c: any;
    createRenderEffect(
      () => ((c ??= getObserver()), latest(h.x)),
      () => {}
    );
    return {
      get c() {
        return c;
      },
      d
    };
  });
  try {
    await settle();
    const save = action(function* () {
      h.setX("G");
      yield resume.promise;
      h.setY("g");
      yield end.promise;
    })();
    await settle();
    server = "S";
    refresh(h.x);
    await settle();
    resume.resolve();
    await settle();
    expect(transactions.length).toBe(1);
    finishing = true;
    end.resolve();
    await save.catch(onError);
    await settle();
    expect(errors).toEqual(["lane teardown"]);
    expect(transactions.length).toBe(0);
    // No frame mark left on the reader: it holds no later flight (F-6).
    expect(reader.c._flags & REACTIVE_FRAME_READ).toBe(0);
    reader.d();
    h.dispose();
    await settle();
  } finally {
    finishing = false;
    process.off("unhandledRejection", onError);
    process.off("uncaughtException", onError);
    h.dispose();
  }
});

it("a hold whose lanes' end throws does not lose another hold's re-run", async () => {
  const errors: string[] = [];
  const onError = (e: unknown) => void errors.push((e as Error).message);
  process.on("unhandledRejection", onError);
  process.on("uncaughtException", onError);
  const resume = Promise.withResolvers<void>(),
    endX = Promise.withResolvers<void>(),
    endZ = Promise.withResolvers<void>();
  let server = "B",
    finishing = false,
    calls = 0,
    observer: any,
    shown: string | undefined;
  const h = createRoot(dispose => {
    const [x, setX] = createOptimistic(async () => server);
    const [y, setY] = createOptimistic("b", {
      equals(a, b) {
        if (!finishing) return a === b;
        if (++calls === 2) throw new Error("lane teardown");
        return true;
      }
    });
    const [z, setZ] = createOptimistic(async () => server);
    createRenderEffect(y, () => {});
    return { x, setX, setY, z, setZ, dispose };
  });
  const stop = createRoot(d => {
    createRenderEffect(
      () => ((observer = getObserver()), latest(h.x) + "/" + latest(h.z)),
      v => void (shown = v)
    );
    return d;
  });
  try {
    await settle();
    const saveX = action(function* () {
      h.setX("GX");
      yield resume.promise;
      h.setY("g");
      yield endX.promise;
    })();
    await settle();
    const saveZ = action(function* () {
      h.setZ("GZ");
      yield endZ.promise;
    })();
    await settle();
    server = "S";
    refresh(h.x);
    await settle();
    refresh(h.z);
    await settle();
    resume.resolve();
    await settle();
    expect(shown).toBe("GX/GZ");
    expect(transactions.length).toBe(2);
    const txX = transactions[0];
    finishing = true;
    endX.resolve();
    await saveX.catch(onError);
    await settle();
    finishing = false;
    expect(errors).toEqual(["lane teardown"]);
    expect(transactions).not.toContain(txX);
    // The failed landing queued nothing: the reader is not retained by it.
    expect(txX._reruns).not.toContain(observer);
    endZ.resolve();
    await saveZ;
    await settle();
    expect(shown?.endsWith("/S")).toBe(true);
    expect(latest(h.z)).toBe("S");
    stop();
    h.dispose();
    await settle();
    expect(txX._reruns).not.toContain(observer);
  } finally {
    finishing = false;
    process.off("unhandledRejection", onError);
    process.off("uncaughtException", onError);
    stop();
    h.dispose();
  }
});
