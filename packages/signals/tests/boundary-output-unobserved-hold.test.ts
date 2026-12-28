// A boundary's output forwards a pending as its source would: only a reader that
// still shows it holds the change (F-3, F-6).
import { expect, test } from "vitest";
import {
  action,
  createErrorBoundary,
  createLoadingBoundary,
  createMemo,
  createProjection,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  isPending,
  latest
} from "../src/index.js";

const tick = async () => {
  for (let i = 0; i < 4; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

type Reader = (out: () => number, query: () => number) => () => unknown;

const readers: Record<string, [Reader, boolean]> = {
  plain: [out => out, true],
  memo: [out => createMemo(() => out() * 2), true],
  projection: [
    out => {
      const p = createProjection(() => ({ v: out() }), { v: 0 });
      return () => p.v;
    },
    true
  ],
  nested: [out => createErrorBoundary(out, () => -2), true],
  pair: [out => () => [isPending(out), out()], true],
  frame: [out => createMemo(() => [isPending(out), out()]), true],
  probe: [out => () => isPending(out), false],
  latest: [out => () => latest(out), false],
  latestThroughMemo: [
    out => {
      const m = createMemo(out);
      return () => latest(m);
    },
    false
  ],
  gated: [out => () => (createMemo(() => isPending(out), { sync: true })() ? 0 : out()), false],
  dropped: [(out, query) => () => (query() === 2 ? 0 : out()), false],
  droppedThroughMemo: [
    (out, query) => {
      const m = createMemo(out);
      return () => (query() === 2 ? 0 : m());
    },
    false
  ],
  droppedForFrame: [
    (out, query) => {
      const x = createMemo(query);
      return createMemo(() => (query() === 2 ? [isPending(x), x()] : out()));
    },
    false
  ]
};

async function held(read: Reader, boundary: boolean) {
  let finish!: (v: number) => void;
  const [query, setQuery] = createSignal(0);
  const dispose = createRoot(d => {
    const raw = createMemo<number>(() =>
      query() ? (new Promise<number>(r => (finish = r)) as any) : 0
    );
    const out = boundary ? createErrorBoundary(raw, () => -1) : raw;
    createRenderEffect(read(out, query), () => {});
    return d;
  });
  await tick();
  setQuery(1);
  await tick();
  finish(3);
  await tick();
  setQuery(2);
  await tick();
  const waiting = query() === 1;
  finish(5);
  await tick();
  expect(query()).toBe(2);
  dispose();
  return waiting;
}

for (const [name, [read, holds]] of Object.entries(readers))
  test(`an <Errored> output holds its change as its source would (${name})`, async () => {
    expect(await held(read, false)).toBe(holds);
    expect(await held(read, true)).toBe(holds);
  });

const laneReaders: Record<string, [Reader, number]> = {
  plain: [out => out, 0],
  memo: [out => createMemo(out), 0],
  pair: [out => () => [isPending(out), out()], 0],
  frame: [out => createMemo(() => [latest(out), out()]), 0],
  probe: [out => () => isPending(out), 1],
  latest: [out => () => latest(out), 1],
  gated: [out => () => (createMemo(() => isPending(out), { sync: true })() ? 0 : out()), 1],
  dropped: [(out, id) => () => (latest(id) ? 0 : out()), 1],
  droppedForFrame: [(out, id) => createMemo(() => (latest(id) ? [isPending(id), id()] : out())), 1]
};

async function laneAhead(read: Reader, boundary: "none" | "loading" | "error") {
  const [id, setId] = createSignal(0);
  const gates = new Map<number, () => void>();
  let resume!: () => void;
  let run!: () => Promise<void>;
  let shown = 0;
  const dispose = createRoot(d => {
    const details = createMemo(() => {
      const v = latest(id);
      return new Promise<number>(r => gates.set(v, () => r(v)));
    });
    createRenderEffect(
      () => latest(id),
      v => void (shown = v)
    );
    const out =
      boundary === "loading"
        ? createLoadingBoundary(details, () => -1)
        : boundary === "error"
          ? createErrorBoundary(details, () => -1)
          : details;
    createRenderEffect(read(out, id), () => {});
    run = action(function* () {
      setId(1);
      yield new Promise<void>(r => (resume = r));
    });
    return d;
  });
  flush();
  gates.get(0)!();
  await tick();
  const done = run();
  await tick();
  const ahead = shown;
  gates.get(1)!();
  await tick();
  expect(shown).toBe(1);
  resume();
  await done;
  await tick();
  dispose();
  return ahead;
}

for (const [name, [read, ahead]] of Object.entries(laneReaders))
  test(`a boundary's output holds a lane as its source would (${name})`, async () => {
    for (const boundary of ["none", "loading", "error"] as const)
      expect(await laneAhead(read, boundary)).toBe(ahead);
  });
