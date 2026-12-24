/**
 * Two holds over one shared memo, each with requests keyed on it. A landing
 * reverts only its own flag, so the memo has one answer per landing while both
 * are open: `A:B` for A's, `B:A` for B's. Every order of answers, a third hold
 * and an unrelated write, with either side's requests never answering.
 *
 * Holds land independently, no frame mixes two states and nothing ends stale.
 * What is on screen beside an answer is the very value that answer was asked
 * with. Every execution is cleaned up once, never while the screen shows it, and
 * at the end one is left of each. The exact questions are pinned below.
 */
import { afterEach, describe, expect, it } from "vitest";
import {
  action,
  createMemo,
  createOptimistic,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  latest,
  onCleanup,
  resetErrorHalt
} from "../src/index.js";

type Read = (k: "A" | "B" | "C" | "x") => any;
type Kind = (r: Read, prev: any, own: (t: string) => any) => any;
const text = (v: any): string => (v !== null && typeof v === "object" ? v.t : String(v));
const flags = (r: Read) => (["A", "B", "C"] as const).filter(k => r(k)).join("+");
const withdraws = (r: Read) =>
  r("A") ? (r("C") ? "c" : "x" + r("x")) : r("C") ? "x" + r("x") : "c0";

const KINDS: Record<string, Kind> = {
  string: flags,
  "a withdrawn input": withdraws,
  prev: (r, prev) => (r("A") ? (r("B") ? "both" : "inbox") : r("B") ? "cal" : `(${prev})`),
  "a new object": r => ({ t: flags(r) }),
  "a new object over a withdrawn input": r => ({ t: withdraws(r) }),
  "an owned child": (r, _p, own) => own(flags(r))
};
// The branch each of a hold's requests is in.
const SHAPES: Record<string, number[]> = {
  "one request": [0],
  "two requests in one branch": [0, 0],
  "two branches": [0, 1]
};
type Event = "C" | "x" | "A" | "B";

const tick = async () => {
  for (let i = 0; i < 3; i++) {
    await Promise.resolve();
    await Promise.resolve();
    flush();
  }
};

/** How the shared memo reads a flag: nothing here needs `latest` to be loaded. */
const READS: Record<string, (flag: () => any) => any> = {
  "a plain read": flag => flag(),
  "a latest read": flag => latest(flag)
};

async function play(
  read: (flag: () => any) => any,
  kind: Kind,
  shape: number[],
  order: Event[],
  never: "A" | "B" | null
) {
  const open: { h: string; key: string; go: () => void }[] = [];
  const asked: string[] = [];
  const wrong: string[] = [];
  const screen: Record<string, any> = {};
  /** Every value with an owned child and every request, until its cleanup. */
  const live = new Set<any>();
  const born = (o: any): any => {
    live.add(o);
    onCleanup(() => {
      if (!live.delete(o)) wrong.push(`${text(o)} cleaned up twice`);
    });
    return o;
  };
  const s: any = {};
  const saves: Record<string, () => void> = {};
  const dispose = createRoot(d => {
    const flag: any = {},
      set: any = {},
      data: any = {};
    for (const k of ["A", "B", "C"]) [flag[k], set[k]] = createOptimistic(false);
    const [x, setX] = createSignal(1);
    s.x = () => setX(n => n + 1);
    for (const k of ["A", "B"]) {
      const [v, setV] = createSignal(1);
      data[k] = v;
      s[k] = action(function* () {
        set[k](true);
        setV(2);
        yield new Promise<void>(r => (saves[k] = r));
      });
    }
    s.C = action(function* () {
      set.C(true);
      yield new Promise<void>(r => (saves.C = r));
    });
    const shared = createMemo((prev: any) =>
      kind(
        k => (k === "x" ? x() : read(flag[k])),
        prev === undefined ? "" : text(prev),
        t => {
          const o = born({ t });
          createMemo(() => onCleanup(() => live.has(o) || wrong.push(`${t} outlived its child`)));
          return o;
        }
      )
    );
    createRenderEffect(shared, v => void (screen.shared = v));
    for (const k of ["A", "B"]) {
      const branch = (b: number) => {
        shape.forEach((at, i) => {
          if (at !== b) return;
          const answer = createMemo(() => {
            const v: any = shared(),
              key = `${k}${i}:${text(v)}`;
            asked.push(key);
            const q = born({ t: key, ask: k + i });
            return new Promise<any>(r => open.push({ h: k, key, go: () => r({ key, v, q }) }));
          });
          createRenderEffect(answer, v => {
            screen[k + i] = v;
            return () => delete screen[k + i];
          });
        });
        return b;
      };
      createRenderEffect(data[k], v => void (screen[k] = v));
      for (const b of new Set(shape)) {
        const node = createMemo(() => (data[k]() === 2 ? branch(b) : -1));
        createRenderEffect(node, () => {});
      }
    }
    return d;
  });
  const owned = kind === KINDS["an owned child"];
  const check = (at: string) => {
    for (const k of ["A", "B"])
      if (screen[k] === 2)
        shape.forEach((_, i) => {
          const a = screen[k + i];
          const want = `${k}${i}:${text(screen.shared)}`;
          if (!a) wrong.push(`${at}: ${k} is on screen without its answer ${i}`);
          else if (a.key !== want) wrong.push(`${at}: ${a.key} beside ${want}`);
          else if (a.v !== screen.shared)
            wrong.push(`${at}: ${a.key} was asked with another object`);
          else if (!live.has(a.q)) wrong.push(`${at}: ${a.key} is on screen, cleaned up`);
        });
    if (owned && !live.has(screen.shared)) wrong.push(`${at}: the shared value is cleaned up`);
  };
  const answer = async (h: string) => {
    for (let n = 0; n < 6; n++) {
      const mine = open.filter(o => o.h === h);
      if (!mine.length || h === never) break;
      for (const o of mine) open.splice(open.indexOf(o), 1);
      mine.forEach(o => o.go());
      await tick();
      check(`answers for ${h}`);
    }
  };
  flush();
  await tick();
  s.A();
  await tick();
  s.B();
  await tick();
  saves.A();
  await tick();
  saves.B();
  await tick();
  check("both saved");
  let c = false;
  for (const e of order) {
    if (e === "A" || e === "B") await answer(e);
    else if (e === "x") s.x();
    else if ((c = !c)) s.C();
    else saves.C();
    await tick();
    check(e);
  }
  if (c) saves.C();
  await tick();
  for (let i = 0; i < 3; i++) for (const h of ["A", "B"]) await answer(h);
  check("the end");
  const landed = ["A", "B"].filter(k => screen[k] === 2).join("");
  if (never === null) {
    const left = [...live].map(o => o.ask ?? "shared").sort();
    const want = shape.flatMap((_, i) => ["A" + i, "B" + i]);
    if (owned) want.push("shared");
    if (left.join() !== want.sort().join()) wrong.push(`the end: ${left} left, not ${want}`);
  }
  dispose();
  flush();
  if (live.size) wrong.push(`disposed: ${[...live].map(text)} left`);
  return { wrong, landed, asked };
}

const EVENTS: Event[] = ["C", "x", "A", "B"];
const orders: Event[][] = [[]];
for (const o of orders) if (o.length < 3) for (const e of EVENTS) orders.push([...o, e]);

afterEach(() => {
  resetErrorHalt();
  flush();
});

describe.each(Object.keys(READS))("each hold lands on its own answer: %s", how => {
  for (const kind in KINDS)
    for (const shape in SHAPES)
      it(`${kind}, ${shape}`, async () => {
        const bad: string[] = [];
        for (const never of [null, "A", "B"] as const)
          for (const o of orders) {
            const r = await play(READS[how], KINDS[kind], SHAPES[shape], o, never);
            const want = never === "A" ? "B" : never === "B" ? "A" : "AB";
            const at = `${o.join(",") || "no events"}${never ? `, ${never} never answers` : ""}`;
            if (r.wrong.length) bad.push(`${at}: ${r.wrong[0]}`);
            if (r.landed !== want) bad.push(`${at}: landed ${r.landed || "nothing"}, not ${want}`);
          }
        expect(bad.length + " bad\n" + bad.slice(0, 6).join("\n")).toBe("0 bad\n");
      });
});

/**
 * The exact questions, in order. Both holds are open, then saved, when the events
 * begin: the state with both landed is asked first, then each hold's landing.
 *
 * A new value of `prev` is a new question for whoever may read it, so a new
 * object is asked about once more than a string where the screen moved on (C).
 */
const both = "A0: B0: A0:B B0:A";
const ASKED: [name: string, kinds: string[], Record<string, string>][] = [
  [
    "both flags",
    ["string", "a new object", "an owned child"],
    {
      none: both,
      A: both,
      B: both,
      x: both,
      "x,A": both,
      C: `${both} B0:A+C A0:B+C B0:A A0:B`,
      "C,C": `${both} B0:A+C A0:B+C B0:A A0:B`,
      "A,C": `${both} A0:B+C A0:C B0:C A0:B A0:B A0:C`
    }
  ],
  [
    "a withdrawn input",
    ["a withdrawn input", "a new object over a withdrawn input"],
    {
      none: "A0:c0 B0:c0 B0:x1",
      A: "A0:c0 B0:c0 B0:x1",
      B: "A0:c0 B0:c0 B0:x1",
      x: "A0:c0 B0:c0 B0:x1 B0:x2",
      "x,A": "A0:c0 B0:c0 B0:x1 B0:x2",
      C: "A0:c0 B0:c0 B0:x1 B0:c A0:x1 B0:x1",
      "C,C": "A0:c0 B0:c0 B0:x1 B0:c A0:x1 B0:x1",
      "A,C": "A0:c0 B0:c0 B0:x1 A0:x1 B0:c0"
    }
  ],
  [
    "prev",
    ["prev"],
    Object.fromEntries(
      ["none", "A", "B", "x", "x,A", "C", "C,C", "A,C"].map(o => [o, "A0:() B0:() A0:cal B0:inbox"])
    )
  ]
];
/** What a new object adds: the screen's own new object is its next `prev`. */
const MORE: Record<string, Record<string, string>> = {
  "both flags": {
    C: `${both} B0:A+C A0:B+C B0:A+C A0:B+C B0:A A0:B`,
    "C,C": `${both} B0:A+C A0:B+C B0:A+C A0:B+C B0:A A0:B`
  }
};

describe.each(Object.keys(READS))("the exact questions: %s", how => {
  for (const [name, kinds, want] of ASKED)
    for (const kind of kinds)
      it(`${name}: ${kind}`, async () => {
        const got: Record<string, string> = {};
        for (const o in want) {
          const order = o === "none" ? [] : (o.split(",") as Event[]);
          got[o] = (await play(READS[how], KINDS[kind], [0], order, null)).asked.join(" ");
        }
        expect(got).toEqual(/^a new|^an owned/.test(kind) ? { ...want, ...MORE[name] } : want);
      });
});
