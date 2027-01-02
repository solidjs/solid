import { afterEach, describe, expect, it } from "vitest";
import {
  createErrorBoundary,
  createMemo,
  createProjection,
  createRenderEffect,
  createRoot,
  createSignal,
  createStore,
  flush
} from "../src/index.js";

// A shown error stays the display while its source's input loads again, and the
// source asks again when that input settles, even to an equal value (D-41).

let dispose = () => {};
afterEach(() => dispose());

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}
const tick = async () => {
  await new Promise(r => setTimeout(r, 0));
  flush();
};

type Make = (body: () => void) => () => unknown;

// `body` reads the input and throws while the source is set to fail.
const makers: Record<string, Make> = {
  memo: body =>
    createMemo(() => {
      body();
      return "good";
    }),
  projection: body => {
    const p = createProjection<{ v: string }>(
      () => {
        body();
        return { v: "good" };
      },
      {} as { v: string }
    );
    return () => p.v;
  },
  store: body => {
    const [s] = createStore<{ v: string }>(
      () => {
        body();
        return { v: "good" };
      },
      {} as { v: string }
    );
    return () => s.v;
  }
};

async function scene(make: Make, hadValue: boolean) {
  const requests = [deferred<string>(), deferred<string>()];
  const [version, setVersion] = createSignal(0);
  const [bad, setBad] = createSignal(!hadValue);
  const seen: unknown[] = [];
  let runs = 0;
  createRoot(d => {
    dispose = d;
    const input = createMemo(() => requests[version()].promise);
    const source = make(() => {
      runs++;
      input();
      if (bad()) throw new Error("broken");
    });
    const content = createErrorBoundary(
      () => `value: ${source()}`,
      error => `failed: ${(error() as Error).message}`
    );
    createRenderEffect(content, v => void seen.push(v));
  });
  requests[0].resolve("1");
  await tick();
  await tick();
  if (hadValue) {
    setBad(true);
    await tick();
  }
  expect(seen.at(-1)).toBe("failed: broken");
  const before = { runs, shown: seen.length };
  setVersion(1);
  await tick();
  return { requests, seen, before, ranSince: () => runs - before.runs };
}

describe.each(Object.keys(makers))("%s that threw", name => {
  describe.each([false, true])("with an earlier value: %s", hadValue => {
    it("keeps its error and runs again when the input settles to an equal value", async () => {
      const s = await scene(makers[name], hadValue);
      expect(s.seen.length).toBe(s.before.shown);
      s.requests[1].resolve("1");
      await tick();
      await tick();
      expect(s.ranSince()).toBe(1);
      expect(s.seen.length).toBe(s.before.shown);
      expect(s.seen.at(-1)).toBe("failed: broken");
    });

    it("keeps its error and runs again when the input settles to a different value", async () => {
      const s = await scene(makers[name], hadValue);
      s.requests[1].resolve("2");
      await tick();
      await tick();
      expect(s.ranSince()).toBe(1);
      expect(s.seen.length).toBe(s.before.shown);
      expect(s.seen.at(-1)).toBe("failed: broken");
    });
  });
});

describe("a memo that threw", () => {
  it("shows its recovery when the run after an equal input settles", async () => {
    const requests = [deferred<string>(), deferred<string>()];
    const [version, setVersion] = createSignal(0);
    const [fail, setFail] = createSignal(true);
    const seen: unknown[] = [];
    createRoot(d => {
      dispose = d;
      const input = createMemo(() => requests[version()].promise);
      const m = createMemo(() => {
        input();
        if (fail()) throw new Error("broken");
        return "good";
      });
      const content = createErrorBoundary(
        () => `value: ${m()}`,
        error => `failed: ${(error() as Error).message}`
      );
      createRenderEffect(content, v => void seen.push(v));
    });
    requests[0].resolve("1");
    await tick();
    await tick();
    expect(seen.at(-1)).toBe("failed: broken");
    setVersion(1);
    await tick();
    const shownBefore = seen.length;
    expect(seen.at(-1)).toBe("failed: broken");
    setFail(false);
    requests[1].resolve("1");
    await tick();
    await tick();
    expect(seen.length).toBeGreaterThan(shownBefore);
    expect(seen.at(-1)).toBe("value: good");
  });

  it("shows the input's own error when the input rejects", async () => {
    const requests = [deferred<string>(), deferred<string>()];
    const [version, setVersion] = createSignal(0);
    const seen: unknown[] = [];
    createRoot(d => {
      dispose = d;
      const input = createMemo(() => requests[version()].promise);
      const m = createMemo(() => {
        input();
        throw new Error("broken");
      });
      const content = createErrorBoundary(
        () => `value: ${m()}`,
        error => `failed: ${(error() as Error).message}`
      );
      createRenderEffect(content, v => void seen.push(v));
    });
    requests[0].resolve("1");
    await tick();
    await tick();
    expect(seen.at(-1)).toBe("failed: broken");
    setVersion(1);
    await tick();
    requests[1].reject(new Error("next"));
    await tick();
    await tick();
    expect(seen.at(-1)).toBe("failed: next");
  });
});
