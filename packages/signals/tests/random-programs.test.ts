/**
 * Random small programs: 2-3 overlapping actions that guess values, add list rows
 * and write signals that async memos read, with answers and action ends in a
 * random order. Each rule's own test covers one shape; these find two rules that
 * are fine alone and wrong together, such as two changes that wait for each other.
 *
 * - Once every request has answered and every action has ended, the screen shows
 *   exactly what was written (F-1).
 * - A list row is never on screen before its first answer (F-2).
 * - One signal never shows two values at once (F-1). Some programs still break
 *   this: `MIXED` is how many of the seeds below do. Lower it with a fix, never raise it.
 *
 * To see a failing program's steps: `SEED=3730 npx vitest run tests/random-programs.test.ts`.
 */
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
  mapArray
} from "../src/index.js";

const COUNT = 4000;
const PARTS = 4;
const MIXED = 26;
/** Programs past `COUNT` that stayed stuck for good before #5894 and #5899. */
const KNOWN = [
  8153, 9331, 11954, 13556, 15345, 16276, 16733, 18123, 22889, 23588, 30896, 35479, 37813, 37902,
  38825, 38943, 43030, 46321, 50146, 50297, 52070, 52399, 52533, 57565, 57764, 62140, 100309,
  100367, 101304, 103532, 104703, 105221, 106059, 107674, 110387, 112977, 117504, 118586, 120059,
  120568, 128059, 129263, 129643, 131275, 132354, 133329, 136727, 137131, 137550, 140909, 142979,
  146831, 147116, 149170, 149255, 150755, 151594, 152001, 153345, 153739, 154585, 155950, 157076,
  157312, 159697, 161001
];

type Act = {
  guesses: [n: number, v: number][];
  writes: [n: number, v: number][];
  /** Writes its signals at the end, not at the start. */
  late: boolean;
  /** Adds this list row; 0: none. */
  row: number;
  /** Makes its guesses real at the end. */
  keep: boolean;
};

function random(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

async function tick() {
  for (let i = 0; i < 3; i++) {
    await new Promise(r => setImmediate(r));
    flush();
  }
}

/** Runs one program; returns what went wrong and the screen after each step. */
async function run(seed: number): Promise<{ wrong: string; steps: string[] }> {
  const r = random(seed);
  const below = (n: number) => Math.floor(r() * n);
  const chance = (p: number) => r() < p;
  const range = (n: number) => [...Array(n).keys()];

  const guessCount = 1 + below(3),
    signalCount = 1 + below(2);
  const names = [...range(guessCount).map(i => "g" + i), ...range(signalCount).map(i => "s" + i)];
  const some = (p: number) => names.filter(() => chance(p));
  const rowReads = names.filter(n => chance(n[0] === "g" ? 0.5 : 0.25));
  const memos = range(1 + below(2)).map(() => some(0.5));
  const label = chance(0.5) ? some(0.4) : [];
  const probe = chance(0.25);
  const acts: Act[] = range(2 + below(2)).map(() => ({
    guesses: range(guessCount)
      .filter(() => chance(0.45))
      .map(g => [g, 1 + below(3)]),
    writes: range(signalCount)
      .filter(() => chance(0.4))
      .map(s => [s, 1 + below(3)]),
    late: chance(0.4),
    row: chance(0.6) ? 2 + below(2) : 0,
    keep: chance(0.6)
  }));
  const order: ["act" | "end" | "answer", number][] = acts.map((_, i) => ["act", i]);
  for (let i = 0; i < 5; i++)
    order.splice(
      1 + below(order.length),
      0,
      chance(0.35) ? ["end", below(acts.length)] : ["answer", below(4)]
    );

  const screen: Record<string, string> = Object.fromEntries(memos.map((_, i) => ["x" + i, "-"]));
  if (label.length) screen.label = "-";
  if (probe) screen.probe = "-";
  let rows: { text: string }[] = [];
  const shown = () => [rows.map(x => x.text).join(), ...Object.values(screen)].join(" | ");
  let asks: { key: string; answer: () => void }[] = [];
  const read: Record<string, () => number> = {};
  const write: Record<string, (v: number) => void> = {};
  const guess: ((v: number) => void)[] = [];
  const end: (() => void)[] = [];
  let start: (() => unknown)[] = [];

  const dispose = createRoot(d => {
    for (const n of names.filter(n => n[0] === "s")) [read[n], write[n]] = createSignal(0);
    for (const i of range(guessCount)) {
      const [real, setReal] = createSignal(0);
      const [g, setG] = createOptimistic(() => real());
      read["g" + i] = g;
      write["g" + i] = setReal;
      guess[i] = setG;
    }
    const [ids, setIds] = createSignal([1]);
    const [shownIds, setShownIds] = createOptimistic(() => ids());
    const values = (deps: string[]) => deps.map(n => n + read[n]()).join("");
    const load = (prefix: string, deps: string[]) =>
      createMemo(() => {
        const key = prefix + values(deps);
        return new Promise<string>(res => asks.push({ key, answer: () => res(key) }));
      });
    memos.forEach((deps, i) =>
      createRenderEffect(load("x" + i, deps), v => void (screen["x" + i] = v))
    );
    if (label.length)
      createRenderEffect(
        () => values(label),
        v => void (screen.label = "p" + v)
      );
    if (probe) {
      const m = load("y", some(0.4));
      createRenderEffect(
        () => (isPending(() => m()) ? "…" : m()),
        v => void (screen.probe = v)
      );
    }
    createRenderEffect(
      mapArray(shownIds, id => {
        const row = { text: "EMPTY" };
        createRenderEffect(load("r" + id, rowReads), v => void (row.text = v));
        return row;
      }),
      v => void (rows = v)
    );
    const add = (id: number) => (x: number[]) => (x.includes(id) ? x : [...x, id]);
    start = acts.map((a, i) =>
      action(function* () {
        for (const [g, v] of a.guesses) guess[g](v);
        if (a.row) setShownIds(add(a.row));
        if (!a.late) for (const [s, v] of a.writes) write["s" + s](v);
        yield new Promise<void>(res => (end[i] = res));
        if (a.late) for (const [s, v] of a.writes) write["s" + s](v);
        if (a.keep) for (const [g, v] of a.guesses) write["g" + g](v);
        if (a.keep && a.row) setIds(add(a.row));
      })
    );
    return d;
  });

  // What the program wrote, in order: the last screen must show it.
  const truth: Record<string, number> = Object.fromEntries(names.map(n => [n, 0]));
  const truthIds = [1];
  const ended = new Set<number>();
  const finish = (i: number) => {
    end[i]();
    if (ended.has(i)) return;
    ended.add(i);
    const a = acts[i];
    if (a.late) for (const [s, v] of a.writes) truth["s" + s] = v;
    if (!a.keep) return;
    for (const [g, v] of a.guesses) truth["g" + g] = v;
    if (a.row && !truthIds.includes(a.row)) truthIds.push(a.row);
  };

  let wrong = "";
  const steps: string[] = [];
  const look = (step: string) => {
    const now = shown();
    steps.push(step + ": " + now);
    if (now.includes("EMPTY")) wrong ||= "a row without its data";
    const seen: Record<string, string> = {};
    for (const [, n, v] of now.matchAll(/([gs]\d)(\d)/g))
      if ((seen[n] ??= v) !== v) wrong ||= "two values";
  };
  const answerAll = async () => {
    for (let i = 0; i < 12 && asks.length; i++) {
      asks.splice(0).forEach(a => a.answer());
      await tick();
    }
  };

  flush();
  await answerAll();
  look("start");
  for (const [op, i] of order) {
    if (op === "act") {
      if (!acts[i].late) for (const [s, v] of acts[i].writes) truth["s" + s] = v;
      start[i]();
      flush();
    } else if (op === "end") {
      if (!end[i]) continue;
      finish(i);
    } else {
      if (!asks.length) continue;
      asks.splice(i % asks.length, 1)[0].answer();
    }
    await tick();
    look(op + " " + i);
  }
  await answerAll();
  look("all answered");
  for (const i of acts.keys()) finish(i);
  await tick();
  await answerAll();
  look("all ended");

  const values = (deps: string[]) => deps.map(n => n + truth[n]).join("");
  const want = [truthIds.map(id => "r" + id + values(rowReads)).join()];
  memos.forEach((deps, i) => want.push("x" + i + values(deps)));
  if (label.length) want.push("p" + values(label));
  steps.push("written: " + want.join(" | "));
  if (!shown().startsWith(want.join(" | "))) wrong = "a screen that stays wrong";
  dispose();
  return { wrong, steps };
}

const only = process.env.SEED;
if (only)
  it(`program ${only}`, async () => {
    const { wrong, steps } = await run(+only);
    expect(wrong, steps.join("\n")).toBe("");
  });
else {
  let mixed = 0;
  for (let part = 0; part < PARTS; part++)
    it(`programs end right, and show no empty row (${part + 1}/${PARTS})`, async () => {
      const bad: string[] = [];
      const seeds = [...Array(COUNT).keys(), ...KNOWN].filter(s => s % PARTS === part);
      for (const seed of seeds) {
        const { wrong } = await run(seed);
        if (wrong === "two values") mixed++;
        else if (wrong) bad.push(`SEED=${seed}: ${wrong}`);
      }
      expect(bad).toEqual([]);
    }, 60_000);
  it("no more programs than before show two values of one signal", () => {
    expect(mixed).toBe(MIXED);
  });
}
