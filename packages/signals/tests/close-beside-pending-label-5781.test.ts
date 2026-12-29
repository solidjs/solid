import { afterEach, expect, test } from "vitest";
import {
  action,
  createErrorBoundary,
  createMemo,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  isPending
} from "../src/index.js";

// A panel's label shows `isPending` of a check that is out. What the label's
// effect builds is display-ahead too: closing the panel does not wait for the
// check (F-6). `{ sync: true }` memos are how JSX compiles a condition.

let dispose = () => {};
afterEach(() => dispose());

const tick = async () => {
  for (let i = 0; i < 4; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};
const when = (fn: () => boolean) => createMemo(fn, { sync: true })();

function panel(form: "inline" | "memo", boundary: boolean) {
  let finish!: (v: number) => void;
  let api!: { check: () => void; set: (v: boolean) => void };
  const seen: { shown?: boolean; label?: string } = {};
  createRoot(d => {
    dispose = d;
    const [shown, setShown] = createSignal(true);
    const [query, setQuery] = createSignal(0);
    const raw = createMemo<number | null>(() =>
      query() ? (new Promise<number>(r => (finish = r)) as any) : null
    );
    const score = boundary ? (createErrorBoundary(raw, () => 0) as () => number | null) : raw;
    const label = () =>
      when(() => isPending(score)) ? "checking" : score() === null ? "" : "score " + score();
    const text = form === "memo" ? createMemo(label) : label;
    const read = () => (when(() => !shown()) ? "" : text());
    createRenderEffect(shown, v => void (seen.shown = v));
    const visible = createMemo(() => read() !== "");
    const condition = createMemo(visible, { sync: true });
    createRenderEffect(
      () => {
        if (condition()) createRenderEffect(read, v => void (seen.label = v));
      },
      () => {}
    );
    api = { check: () => setQuery(n => n + 1), set: setShown };
  });
  return {
    seen,
    ...api,
    finish: async (v: number) => {
      finish(v);
      await tick();
    }
  };
}

for (const form of ["inline", "memo"] as const)
  for (const boundary of [true, false])
    for (const by of ["an action", "a plain write"])
      test(`${by} closes at once; label ${form}, ${boundary ? "with" : "without"} a boundary`, async () => {
        const p = panel(form, boundary);
        await tick();
        p.check();
        await tick();
        expect(p.seen).toEqual({ shown: true, label: "checking" });
        await p.finish(1);
        expect(p.seen).toEqual({ shown: true, label: "score 1" });
        p.check();
        await tick();
        expect(p.seen).toEqual({ shown: true, label: "checking" });
        if (by === "an action")
          action(function* () {
            p.set(false);
          })();
        else p.set(false);
        await tick();
        expect(p.seen.shown).toBe(false);
        // Opened again while the check is still out, then answered.
        p.set(true);
        await tick();
        expect(p.seen).toEqual({ shown: true, label: "checking" });
        await p.finish(2);
        expect(p.seen).toEqual({ shown: true, label: "score 2" });
      });
