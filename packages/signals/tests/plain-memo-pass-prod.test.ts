// Prod build only: dev never takes `plainPass`. Run counts catch a handed-over pass running twice.
import { expect, test } from "vitest";
import {
  createErrorBoundary,
  createMemo,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  onCleanup
} from "../dist/prod/index.js";

const tick = async () => {
  for (let i = 0; i < 8; i++) await Promise.resolve();
  flush();
};

function mount(body: (n: number) => unknown) {
  const [n, setN] = createSignal(0);
  const seen: unknown[] = [];
  let runs = 0;
  const dispose = createRoot(dispose => {
    const view = createErrorBoundary(
      () => {
        const memo = createMemo(() => (runs++, body(n())));
        return () => memo();
      },
      e => () => `error ${(e() as Error).message}`
    );
    const read = (v: unknown): unknown => (typeof v === "function" ? read(v()) : v);
    createRenderEffect(
      () => read(view()),
      v => void seen.push(v)
    );
    return dispose;
  });
  flush();
  const set = (v: number) => {
    setN(v);
    flush();
  };
  return { set, seen, dispose, runs: () => runs };
}

test("a plain re-run publishes once per change and not when equal", () => {
  const m = mount(n => n >> 1);
  m.set(1);
  m.set(2);
  expect(m.seen).toEqual([0, 1]);
  expect(m.runs()).toBe(3);
  m.dispose();
});

test("a re-run that throws reaches the boundary", () => {
  const m = mount(n => {
    if (n === 1) throw new Error("one");
    return n;
  });
  m.set(1);
  expect(m.seen).toEqual([0, "error one"]);
  expect(m.runs()).toBe(2);
  m.dispose();
});

test("a re-run that returns a promise holds the old value until it lands", async () => {
  let land!: (v: string) => void;
  const m = mount(n => (n === 1 ? new Promise(r => (land = r)) : n));
  m.set(1);
  await tick();
  expect(m.seen).toEqual([0]);
  land("landed");
  await tick();
  expect(m.seen).toEqual([0, "landed"]);
  expect(m.runs()).toBe(2);
  m.dispose();
});

test("a re-run that reads a pending memo runs again only when it lands", async () => {
  let land!: (v: string) => void;
  let slow!: () => unknown;
  const dispose = createRoot(dispose => {
    slow = createMemo(() => new Promise(r => (land = r)));
    return dispose;
  });
  const m = mount(n => (n === 1 ? slow() : n));
  m.set(1);
  await tick();
  expect(m.seen).toEqual([0]);
  expect(m.runs()).toBe(2);
  land("landed");
  await tick();
  expect(m.seen).toEqual([0, "landed"]);
  expect(m.runs()).toBe(3);
  m.dispose();
  dispose();
});

test("children a re-run creates live until the next re-run", () => {
  const log: string[] = [];
  const m = mount(n => {
    if (n) {
      createMemo(() => log.push(`child ${n}`));
      onCleanup(() => log.push(`cleanup ${n}`));
    }
    return n;
  });
  m.set(1);
  expect(log).toEqual(["child 1"]);
  m.set(2);
  expect(log).toEqual(["child 1", "child 2", "cleanup 1"]);
  m.dispose();
  expect(log).toEqual(["child 1", "child 2", "cleanup 1", "cleanup 2"]);
});

test("a source a re-run stops reading no longer wakes it", () => {
  const [other, setOther] = createSignal("a");
  const m = mount(n => (n === 0 ? other() : n));
  m.set(1);
  setOther("b");
  flush();
  expect(m.runs()).toBe(2);
  m.set(0);
  expect(m.seen).toEqual(["a", 1, "b"]);
  m.dispose();
});

test("a re-run that disposes its own root publishes nothing", () => {
  const [n, setN] = createSignal(0);
  const seen: number[] = [];
  let runs = 0;
  const memo = createRoot(dispose =>
    createMemo(() => {
      runs++;
      if (n() === 1) dispose();
      return n();
    })
  );
  const dispose = createRoot(dispose => {
    createRenderEffect(memo, v => void seen.push(v));
    return dispose;
  });
  flush();
  setN(1);
  flush();
  setN(2);
  flush();
  expect(seen).toEqual([0]);
  expect(runs).toBe(2);
  dispose();
});
