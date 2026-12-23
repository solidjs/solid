/**
 * Two holds over one shared memo, each with requests keyed on it. A landing
 * reverts only its own flag, so the memo has one answer per landing while both
 * are open: `A:B` for A's, `B:A` for B's. Every order of answers, a third hold
 * and an unrelated write, with either side's requests never answering.
 *
 * Holds land independently, no frame mixes two states, nothing ends stale, and
 * what a landing shows was not disposed.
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

async function play(kind: Kind, shape: number[], order: Event[], never: "A" | "B" | null) {
  const open: { h: string; key: string; go: () => void }[] = [];
  const asked: string[] = [];
  const wrong: string[] = [];
  const screen: Record<string, any> = {};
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
        k => (k === "x" ? x() : latest(flag[k])),
        prev === undefined ? "" : text(prev),
        t => {
          const o = { t, dead: false };
          createMemo(() => onCleanup(() => (o.dead = true)));
          onCleanup(() => (o.dead = true));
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
            return new Promise<any>(r => open.push({ h: k, key, go: () => r({ key, v }) }));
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
  const check = (at: string) => {
    for (const k of ["A", "B"])
      if (screen[k] === 2)
        shape.forEach((_, i) => {
          const a = screen[k + i];
          const want = `${k}${i}:${text(screen.shared)}`;
          if (!a) wrong.push(`${at}: ${k} is on screen without its answer ${i}`);
          else if (a.key !== want) wrong.push(`${at}: ${a.key} beside ${want}`);
        });
    if (screen.shared?.dead) wrong.push(`${at}: the shared value's child is disposed`);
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
  dispose();
  flush();
  return { wrong, landed, asked };
}

const EVENTS: Event[] = ["C", "x", "A", "B"];
const orders: Event[][] = [[]];
for (const o of orders) if (o.length < 3) for (const e of EVENTS) orders.push([...o, e]);

afterEach(() => {
  resetErrorHalt();
  flush();
});

describe("each hold lands on its own answer", () => {
  for (const kind in KINDS)
    for (const shape in SHAPES)
      it(`${kind}, ${shape}`, async () => {
        const bad: string[] = [];
        for (const never of [null, "A", "B"] as const)
          for (const o of orders) {
            const r = await play(KINDS[kind], SHAPES[shape], o, never);
            const want = never === "A" ? "B" : never === "B" ? "A" : "AB";
            const at = `${o.join(",") || "no events"}${never ? `, ${never} never answers` : ""}`;
            if (r.wrong.length) bad.push(`${at}: ${r.wrong[0]}`);
            if (r.landed !== want) bad.push(`${at}: landed ${r.landed || "nothing"}, not ${want}`);
          }
        expect(bad.length + " bad\n" + bad.slice(0, 6).join("\n")).toBe("0 bad\n");
      });
});
