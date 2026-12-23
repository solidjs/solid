/**
 * Two holds over one shared memo, as in landing-per-hold.test.ts, with a panel
 * on screen that shows the shared memo through a boundary. The shared memo has a
 * different answer in each landing, so the boundary has a different state in
 * each: an error only one landing has, or a fallback for that landing's request.
 *
 * On every frame the panel shows the shared value that is on screen, that
 * value's error, or its fallback. A request a fallback covers holds nothing.
 */
import { afterEach, describe, expect, it } from "vitest";
import {
  action,
  createErrorBoundary,
  createLoadingBoundary,
  createMemo,
  createOptimistic,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  latest,
  resetErrorHalt,
  untrack
} from "../src/index.js";

type Id = "A" | "B" | "C";
type Ask = (key: string) => Promise<string>;
interface Panel {
  view(shared: () => string, ask: Ask): () => unknown;
  /** What the panel may show beside this shared value. */
  shows(shared: string): string[];
  /** Once it has content, the fallback does not come back. */
  keeps?: boolean;
}
const fails = (on: string[]) => (v: string) => {
  if (on.includes(v)) throw new Error(v);
  return `ok ${v}`;
};
const errored = (on: string[]): Panel => ({
  view: shared => {
    const read = fails(on);
    return createErrorBoundary(
      () => createMemo(() => read(shared()))(),
      e => `E ${(e() as Error).message}`
    );
  },
  shows: v => [on.includes(v) ? `E ${v}` : `ok ${v}`]
});
const loading = (inside: boolean, on = true): Panel => ({
  keeps: !on,
  view: (shared, ask) => {
    const load = () => createMemo(() => ask(shared()));
    const data = inside ? null : load();
    return createLoadingBoundary(
      // An accessor: the content does not run again for the answer.
      () => (data ?? load()) as any,
      () => "…",
      on ? { on: () => shared() } : undefined
    );
  },
  shows: v => ["…", v]
});
const PANELS: Record<string, Panel> = {
  "an error only A's landing has": errored(["B"]),
  "an error only B's landing has": errored(["A"]),
  "an error each landing has": errored(["A", "B"]),
  "an error on screen that every landing clears": errored(["A+B"]),
  "Loading on the shared value": loading(false),
  "Loading on the shared value, its request inside": loading(true),
  "Loading that keeps its content": loading(false, false)
};

type Event = "C" | "A" | "B" | "P";
const tick = async () => {
  for (let i = 0; i < 3; i++) {
    await Promise.resolve();
    await Promise.resolve();
    flush();
  }
};

async function play(panel: Panel, order: Event[], never: string | null) {
  const open: { h: string; go: () => void }[] = [];
  const wrong: string[] = [];
  const screen: Record<string, any> = {};
  const start: any = {};
  const saves: Record<string, () => void> = {};
  const dispose = createRoot(d => {
    const flag: any = {},
      set: any = {};
    const ask =
      (h: string): Ask =>
      key =>
        new Promise(r => open.push({ h, go: () => r(key) }));
    for (const k of ["A", "B", "C"]) [flag[k], set[k]] = createOptimistic(false);
    const shared = createMemo(() =>
      (["A", "B", "C"] as Id[]).filter(k => latest(flag[k])).join("+")
    );
    createRenderEffect(shared, v => void (screen.shared = v));
    createRenderEffect(
      untrack(() => panel.view(shared, ask("P"))),
      v => void (screen.panel = v)
    );
    for (const k of ["A", "B", "C"]) {
      const [v, setV] = createSignal(1);
      start[k] = action(function* () {
        set[k](true);
        if (k !== "C") setV(2);
        yield new Promise<void>(r => (saves[k] = r));
      });
      createRenderEffect(v, v => void (screen[k] = v));
      const branch = createMemo(() => {
        if (v() === 1) return;
        const answer = createMemo(() => ask(k)(shared()));
        createRenderEffect(answer, v => void (screen[k + "0"] = v));
        return k;
      });
      createRenderEffect(branch, () => {});
    }
    return d;
  });
  let had = false;
  const check = (at: string) => {
    if (panel.keeps && had && screen.panel === "…") wrong.push(`${at}: back to the fallback`);
    had ||= screen.panel !== "…";
    if (!panel.shows(screen.shared).includes(screen.panel))
      wrong.push(`${at}: panel "${screen.panel}" beside "${screen.shared}"`);
    for (const k of ["A", "B"])
      if (screen[k] === 2 && screen[k + "0"] !== screen.shared)
        wrong.push(`${at}: ${k} has "${screen[k + "0"]}" beside "${screen.shared}"`);
  };
  const answer = async (h: string) => {
    for (let n = 0; n < 6 && h !== never; n++) {
      const mine = open.filter(o => o.h === h);
      if (!mine.length) break;
      for (const o of mine) (open.splice(open.indexOf(o), 1), o.go());
      await tick();
      check(`answers for ${h}`);
    }
  };
  flush();
  await tick();
  await answer("P");
  for (const k of ["A", "B"]) (start[k](), await tick(), check(`${k} starts`));
  for (const k of ["A", "B"]) (saves[k](), await tick(), check(`${k} saved`));
  let c = false;
  for (const e of order) {
    if (e !== "C") await answer(e);
    else if ((c = !c)) start.C();
    else saves.C();
    await tick();
    check(e);
  }
  if (c) saves.C();
  await tick();
  for (let i = 0; i < 3; i++) for (const h of ["A", "B", "P"]) await answer(h);
  check("the end");
  if (never !== "P" && screen.panel === "…") wrong.push("the end: still on the fallback");
  const landed = ["A", "B"].filter(k => screen[k] === 2).join("");
  dispose();
  flush();
  return { wrong, landed };
}

const orders: Event[][] = [[]];
for (const o of orders)
  if (o.length < 3) for (const e of ["C", "A", "B", "P"] as Event[]) orders.push([...o, e]);

afterEach(() => {
  resetErrorHalt();
  flush();
});

describe("a boundary has one state for each landing", () => {
  for (const name in PANELS)
    it(name, async () => {
      const bad: string[] = [];
      for (const never of [null, "A", "B", "P"])
        for (const o of orders) {
          const at = `${o.join(",") || "no events"}${never ? `, ${never} never answers` : ""}`;
          try {
            const r = await play(PANELS[name], o, never);
            const want = never === "A" ? "B" : never === "B" ? "A" : "AB";
            if (r.wrong.length) bad.push(`${at}: ${r.wrong[0]}`);
            if (r.landed !== want) bad.push(`${at}: landed ${r.landed || "nothing"}, not ${want}`);
          } catch (e) {
            bad.push(`${at}: ${String(e).slice(0, 120)}`);
          }
        }
      expect(bad.length + " bad\n" + bad.slice(0, 6).join("\n")).toBe("0 bad\n");
    });
});
