/**
 * #5566: an errored source is asked again only by its own inputs, `refresh`,
 * or the reset of an `<Errored>` that caught it (D-41). A reader re-run by its
 * own inputs sees the error: a summary's filter does not refetch the column.
 */
import { expect, it } from "vitest";
import {
  createErrorBoundary,
  createMemo,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  refresh
} from "../src/index.js";

const settle = async () => {
  for (let i = 0; i < 4; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

/** A column over `cards`, and a filtered count of it through two memos. */
function board() {
  const s = { asks: 0, fail: true, screen: {} as Record<string, unknown> };
  let actions!: {
    setPage: (v: number) => void;
    setOpen: (v: boolean) => void;
    refresh: () => void;
    reset: () => void;
    dispose: () => void;
  };
  createRoot(dispose => {
    const [page, setPage] = createSignal(0);
    const [open, setOpen] = createSignal(false);
    const cards = createMemo(async () => {
      page();
      s.asks++;
      await 0;
      if (s.fail) throw new Error("offline");
      return [{ done: true }, { done: false }];
    });
    const shown = createMemo(() => (open() ? cards().filter(c => !c.done) : cards()));
    const count = createMemo(() => shown().length);
    let reset!: () => void;
    const view = (name: string, fn: () => unknown) => {
      const out = createErrorBoundary(fn, (e, r) => {
        if (name === "summary") reset = r;
        return (e() as Error).message;
      });
      createRenderEffect(out, v => void (s.screen[name] = v));
    };
    view("column", () => cards().length);
    view("summary", count);
    actions = {
      setPage,
      setOpen,
      refresh: () => refresh(cards),
      reset: () => reset(),
      dispose
    };
  });
  return { s, ...actions };
}
const offline = { column: "offline", summary: "offline" };

it("a reader's own input never asks again", async () => {
  const { s, setOpen, dispose } = board();
  await settle();
  expect(s.screen).toEqual(offline);
  for (const open of [true, false, true]) {
    setOpen(open);
    await settle();
    expect(s.asks).toBe(1);
    expect(s.screen).toEqual(offline);
  }
  dispose();
});

it("the source's own input, and refresh, ask once and update every view", async () => {
  for (const ask of ["setPage", "refresh"] as const) {
    const b = board();
    await settle();
    b.setOpen(true);
    await settle();
    b.s.fail = false;
    b[ask](1);
    await settle();
    expect(b.s.asks).toBe(2);
    expect(b.s.screen).toEqual({ column: 2, summary: 1 });
    b.dispose();
  }
});

it("a boundary reset asks the source through the memos, once per reset", async () => {
  const { s, setOpen, reset, dispose } = board();
  await settle();
  setOpen(true);
  await settle();
  reset();
  await settle();
  expect(s.asks).toBe(2);
  expect(s.screen).toEqual(offline);
  s.fail = false;
  reset();
  await settle();
  expect(s.asks).toBe(3);
  expect(s.screen).toEqual({ column: 2, summary: 1 });
  dispose();
});
