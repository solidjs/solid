import { afterEach, expect, test } from "vitest";
import {
  createErrorBoundary,
  createMemo,
  createRenderEffect,
  createRoot,
  createSignal,
  flush
} from "../src/index.js";

// A thrown error stays on display when a dependency loads again and settles to an
// equal value; the computation runs again to answer (D-41).

let dispose = () => {};
afterEach(() => dispose());

const wait = async () => {
  for (let i = 0; i < 4; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

async function run(answers: string[]) {
  const [version, setVersion] = createSignal(0);
  let shown: unknown;
  let runs = 0;
  createRoot(d => {
    dispose = d;
    const id = createMemo(async () => answers[version()]);
    const failing = createMemo(() => {
      id();
      runs++;
      throw new Error("broken");
    });
    const content = createErrorBoundary(
      () => `value: ${failing()}`,
      error => `failed: ${(error() as Error).message}`
    );
    createRenderEffect(content, v => void (shown = v));
  });
  await wait();
  const before = shown;
  setVersion(1);
  await wait();
  return { before, after: shown, runs };
}

test("an error stays when the dependency settles to a different value", async () => {
  const r = await run(["1", "2"]);
  expect(r).toEqual({ before: "failed: broken", after: "failed: broken", runs: 2 });
});

test("an error stays when the dependency settles to an equal value", async () => {
  const r = await run(["1", "1"]);
  expect(r.before).toBe("failed: broken");
  expect(r.after).toBe("failed: broken");
  expect(r.runs).toBe(2);
});
