// #5652: a memo whose held pass threw, with an `equals` that calls the error
// equal to the value on screen. The staged
// error is a change of answer (D-41): the flush keeps it, whatever `equals` says.
import { expect, test } from "vitest";
import {
  action,
  createErrorBoundary,
  createMemo,
  createOptimistic,
  createRenderEffect,
  createRoot,
  createSignal,
  flush
} from "../src/index.js";

const tick = async () => {
  for (let i = 0; i < 8; i++) await Promise.resolve();
  flush();
};

function setup(equals?: (a: unknown, b: unknown) => boolean) {
  const [id, setId] = createSignal(1);
  const [n, setN] = createOptimistic(1);
  const land: Record<number, () => void> = {};
  let cond = "",
    detail = "";
  createRoot(() => {
    const answer = createMemo(() => {
      const i = id();
      return new Promise<string>(r => (land[i] = () => r("answer " + i)));
    });
    const open = createMemo(
      () => {
        n();
        if (id() === 2) throw new Error("boom");
        return true;
      },
      equals ? { equals } : undefined
    );
    createRenderEffect(answer, v => void (detail = v));
    const view = createErrorBoundary(
      () => (open() ? "open" : "closed"),
      e => "error: " + (e() as Error).message
    );
    createRenderEffect(view as () => string, v => void (cond = v));
  });
  flush();
  return { setId, setN, land, get: () => cond + " | " + detail };
}

for (const [name, equals] of [
  ["default equality", undefined],
  ["truthiness equality", (a: unknown, b: unknown) => !a === !b]
] as const) {
  test("a held memo's error shows when the hold lands: " + name, async () => {
    const s = setup(equals);
    s.land[1]();
    await tick();
    expect(s.get()).toBe("open | answer 1");
    s.setId(2);
    flush();
    expect(s.get()).toBe("open | answer 1");
    s.land[2]();
    await tick();
    expect(s.get()).toBe("error: boom | answer 2");
  });

  test("a guess beside it doesn't crash: " + name, async () => {
    const s = setup(equals);
    s.land[1]();
    await tick();
    s.setId(2);
    flush();
    let done!: () => void;
    const run = action(function* () {
      s.setN(5);
      yield new Promise<void>(r => (done = r));
    });
    const p = run();
    flush();
    done();
    await p;
    s.land[2]();
    await tick();
    expect(s.get()).toBe("error: boom | answer 2");
  });
}
