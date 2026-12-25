// #5639: a guess on a value whose last answer failed waits behind the error
// (D-41, S-59 row 5), for a reader that mounts later as for those on screen: two
// readers of one value agree (F-1).
import { expect, test } from "vitest";
import {
  action,
  createErrorBoundary,
  createMemo,
  createOptimistic,
  createOptimisticStore,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  refresh
} from "../src/index.js";

const tick = async () => {
  for (let i = 0; i < 6; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

type Step = "ask" | "fail" | "answer" | "guess" | "end" | "open";

function setup(kind: "a signal" | "a signal over a memo" | "a store") {
  const seen: { first?: string; second?: string } = {};
  const steps = {} as Record<Step, () => unknown>;
  createRoot(() => {
    const ask = () =>
      new Promise<number[]>((resolve, reject) => {
        steps.answer = () => resolve([3, 4, 5]);
        steps.fail = () => reject(new Error("no"));
      });
    let list: () => number[], setList: any, source: any;
    if (kind === "a store") {
      const [store, set] = createOptimisticStore<number[]>(ask, []);
      list = () => store;
      setList = set;
      source = store;
    } else {
      const memo = kind === "a signal over a memo" && createMemo(ask);
      const [value, set] = createOptimistic<number[]>(memo ? () => memo() : ask);
      list = value;
      setList = set;
      source = memo || value;
    }
    const [opened, setOpened] = createSignal(false);
    steps.open = () => setOpened(true);
    steps.ask = () => void refresh(source);
    const close = action(function* () {
      setList((l: number[]) => l.filter(id => id !== 5));
      yield new Promise<void>(r => (steps.end = r));
    });
    steps.guess = () => void close();
    const read = () =>
      createErrorBoundary(
        () => list().join(),
        () => "failed"
      );
    const first = read();
    const second = createMemo(() => (opened() ? read() : () => "closed"));
    createRenderEffect(
      () => (first as any)(),
      v => {
        seen.first = v;
      }
    );
    createRenderEffect(
      () => (second() as any)(),
      v => {
        seen.second = v;
      }
    );
  });
  return {
    seen,
    async run(...names: Step[]) {
      for (const name of names) {
        steps[name]();
        await tick();
      }
    }
  };
}

for (const kind of ["a signal", "a signal over a memo", "a store"] as const) {
  test(`${kind}: a guess made after the failure waits behind the error`, async () => {
    const t = setup(kind);
    await tick();
    await t.run("answer", "ask", "fail", "guess", "open");
    expect(t.seen).toEqual({ first: "failed", second: "failed" });
    await t.run("end");
    expect(t.seen).toEqual({ first: "failed", second: "failed" });
  });

  test(`${kind}: readers agree when the failure comes under the guess`, async () => {
    const t = setup(kind);
    await tick();
    await t.run("answer", "guess", "ask");
    expect(t.seen).toEqual({ first: "3,4", second: "closed" });
    await t.run("fail", "open");
    expect(t.seen.second).toBe(t.seen.first);
    await t.run("end");
    expect(t.seen).toEqual({ first: "failed", second: "failed" });
  });

  test(`${kind}: a retry that answers shows once the guess has ended`, async () => {
    const t = setup(kind);
    await tick();
    await t.run("answer", "ask", "fail", "guess", "open", "ask", "answer", "end");
    expect(t.seen).toEqual({ first: "3,4,5", second: "3,4,5" });
  });
}
