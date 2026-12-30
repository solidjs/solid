import { afterEach, expect, test } from "vitest";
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

const wait = async () => {
  for (let i = 0; i < 4; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

type Make = (id: () => unknown, ran: () => void, bad: () => boolean) => () => unknown;

const memo: Make = (id, ran, bad) =>
  createMemo(() => {
    id();
    ran();
    if (bad()) throw new Error("broken");
    return "good";
  });
const projection: Make = (id, ran, bad) => {
  const p = createProjection<{ v: string }>(
    () => {
      id();
      ran();
      if (bad()) throw new Error("broken");
      return { v: "good" };
    },
    {} as { v: string }
  );
  return () => p.v;
};
const store: Make = (id, ran, bad) => {
  const [s] = createStore<{ v: string }>(
    () => {
      id();
      ran();
      if (bad()) throw new Error("broken");
      return { v: "good" };
    },
    {} as { v: string }
  );
  return () => s.v;
};

async function run(make: Make, answers: string[], hadValue: boolean) {
  const [version, setVersion] = createSignal(0);
  const [bad, setBad] = createSignal(!hadValue);
  const seen: unknown[] = [];
  let runs = 0;
  createRoot(d => {
    dispose = d;
    const id = createMemo(async () => answers[version()]);
    const source = make(id, () => runs++, bad);
    const content = createErrorBoundary(
      () => `value: ${source()}`,
      error => `failed: ${(error() as Error).message}`
    );
    createRenderEffect(content, v => void seen.push(v));
  });
  await wait();
  if (hadValue) {
    setBad(true);
    await wait();
  }
  const runsBefore = runs;
  seen.length = 0;
  setVersion(1);
  await wait();
  return { seen, reruns: runs - runsBefore, shown: seen.at(-1) };
}

for (const [name, make] of [
  ["memo", memo],
  ["projection", projection],
  ["store", store]
] as const) {
  for (const hadValue of [false, true]) {
    for (const answers of [
      ["1", "1"],
      ["1", "2"]
    ]) {
      test(`${name} ${hadValue ? "with" : "without"} an earlier value keeps its error when the input settles to ${answers[0] === answers[1] ? "an equal" : "a different"} value`, async () => {
        const r = await run(make, answers, hadValue);
        expect(r.seen.every(v => v === "failed: broken")).toBe(true);
        expect(r.reruns).toBe(1);
      });
    }
  }
}
