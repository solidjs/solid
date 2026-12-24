/**
 * An unrelated synchronous write does no work proportional to the number of open
 * holds, guesses or `isPending` readers, and neither does opening one more hold.
 * Counted, not timed: V8's precise coverage gives how often every block of the
 * engine ran for one write.
 */
import { Session } from "node:inspector";
import { expect, it } from "vitest";
import {
  action,
  createMemo,
  createOptimistic,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  isPending,
  latest
} from "../src/index.js";

const session = new Session();
session.connect();
const post = (method: string, params?: object): any => {
  let out: any;
  session.post(method as any, params as any, (e: any, r: any) => {
    if (e) throw e;
    out = r;
  });
  return out;
};

/** How often the engine's blocks ran during `fn`. The dev build's check of every node
 * at the end of a flush is not counted: its callback has no name, nor its helpers' files. */
function work(fn: () => void): number {
  post("Profiler.enable");
  post("Profiler.startPreciseCoverage", { callCount: true, detailed: true });
  post("Profiler.takePreciseCoverage");
  fn();
  const { result } = post("Profiler.takePreciseCoverage");
  post("Profiler.stopPreciseCoverage");
  let n = 0;
  for (const s of result)
    if (/\/src\/core\/(forks|scheduler|core|async|heap|graph|effect|owner)\./.test(s.url))
      for (const f of s.functions) if (f.functionName) for (const r of f.ranges) n += r.count;
  return n;
}

const never = new Promise<never>(() => {});
const KINDS: Record<string, () => () => void> = {
  "holds read by isPending": () => {
    const [s, set] = createSignal(0);
    const m = createMemo(() => (s() ? never : 0));
    createRenderEffect(
      () => (isPending(m) ? "..." : m()),
      () => {}
    );
    return () => void set(1);
  },
  "holds read by latest": () => {
    const [s, set] = createSignal(0);
    const m = createMemo(() => (s() ? never : 0));
    createRenderEffect(
      () => `${latest(s)} ${m()}`,
      () => {}
    );
    return () => void set(1);
  },
  guesses: () => {
    const [s, set] = createSignal(0);
    const [saving, setSaving] = createOptimistic(false);
    createRenderEffect(
      () => (saving() ? "saving " : "") + s(),
      () => {}
    );
    const save = action(function* () {
      setSaving(true);
      set(1);
      yield never;
    });
    return () => void save();
  },
  "guesses read by one memo each": () => {
    const [s, set] = createSignal(0);
    const [saving, setSaving] = createOptimistic(false);
    const m = createMemo(() => [s(), saving()]);
    createRenderEffect(m, () => {});
    const save = action(function* () {
      setSaving(true);
      set(1);
      yield never;
    });
    return () => void save();
  }
};

/** The work of an unrelated write, and of opening one more hold, beside `n` open ones. */
function beside(kind: string, n: number): [write: number, open: number] {
  const [other, setOther] = createSignal(0);
  let open!: (() => void)[];
  const dispose = createRoot(d => {
    createRenderEffect(other, () => {});
    open = Array.from({ length: n + 3 }, KINDS[kind]);
    return d;
  });
  flush();
  const last = open.pop()!;
  for (const go of open) (go(), flush());
  // Warm: a node's first run differs.
  for (let i = 1; i < 4; i++) (setOther(i), flush());
  const write = work(() => (setOther(9), flush()));
  const opened = work(() => (last(), flush()));
  dispose();
  flush();
  return [write, opened];
}

for (const kind in KINDS)
  it(`${kind}: the same work beside 10 and beside 200`, () => {
    beside(kind, 10);
    const [few, fewOpen] = beside(kind, 10),
      [many, manyOpen] = beside(kind, 200);
    expect(few).toBeGreaterThan(20);
    // A block V8 re-optimizes can count once more or less.
    expect(Math.abs(many - few)).toBeLessThan(5);
    // One loop over the open holds asks each whether it changed.
    expect(manyOpen - fewOpen).toBeLessThan(190 * 40);
  });
