import { expect, test } from "vitest";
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

const settle = async () => {
  for (let i = 0; i < 4; i++) {
    await new Promise(r => setTimeout(r));
    flush();
  }
};

// Two panels say "checking" while their document's score loads, so nothing on
// screen waits for a score and a selection shows at once (F-3, D-25), whether or
// not an error boundary passes the score on.
for (const boundary of [false, true])
  for (const inAction of [false, true]) {
    const setup = () => {
      let answer!: (score: number) => void;
      const shown = { left: "", right: "", selected: 0 };
      const doing = (change: () => void) =>
        inAction
          ? action(function* () {
              change();
            })
          : change;
      const page = createRoot(dispose => {
        const [left, setLeft] = createSignal(1);
        const [right, setRight] = createSignal(2);
        const [asked1, ask1] = createSignal(false);
        const [asked2, ask2] = createSignal(false);
        const request1 = createMemo<number>(() =>
          asked1() ? (new Promise<number>(r => (answer = r)) as any) : 0
        );
        const request2 = createMemo<number>(() =>
          asked2() ? (new Promise<number>(() => {}) as any) : 0
        );
        const score1 = boundary ? createErrorBoundary(request1, () => 0) : request1;
        const score2 = boundary ? createErrorBoundary(request2, () => 0) : request2;
        const panel = (selected: () => number, side: "left" | "right") => {
          const doc = createMemo(selected);
          // JSX compiles a condition to a `{ sync: true }` memo.
          const status = createMemo(() => {
            if (!createMemo(() => doc() !== 0, { sync: true })()) return () => "";
            const score = doc() === 1 ? score1 : score2;
            return isPending(score)
              ? () => "checking"
              : createMemo(() => (score() ? "score " + score() : "empty"));
          });
          createRenderEffect(
            () => status()(),
            v => void (shown[side] = v)
          );
        };
        panel(left, "left");
        panel(right, "right");
        createRenderEffect(right, v => void (shown.selected = v));
        return { setLeft, setRight, ask1, ask2, dispose };
      });
      return { ...page, shown, doing, answer: (score: number) => answer(score) };
    };
    const how = `${boundary ? "through error boundaries" : "directly"}, ${inAction ? "in an action" : "with plain setters"}`;

    test(`swapping two panels shows at once beside a pending score, read ${how}`, async () => {
      const page = setup();
      await settle();
      page.doing(() => page.ask1(true))();
      await settle();
      expect(page.shown).toEqual({ left: "checking", right: "empty", selected: 2 });
      page.doing(() => {
        page.setLeft(2);
        page.setRight(1);
      })();
      await settle();
      expect(page.shown).toEqual({ left: "empty", right: "checking", selected: 1 });
      page.answer(81);
      await settle();
      expect(page.shown).toEqual({ left: "empty", right: "score 81", selected: 1 });
      page.dispose();
    });

    test(`selecting another panel's document shows at once beside its pending score, read ${how}`, async () => {
      const page = setup();
      await settle();
      page.doing(() => {
        page.ask1(true);
        page.ask2(true);
      })();
      await settle();
      expect(page.shown).toEqual({ left: "checking", right: "checking", selected: 2 });
      page.doing(() => {
        page.setRight(1);
        page.ask2(false);
      })();
      await settle();
      expect(page.shown).toEqual({ left: "checking", right: "checking", selected: 1 });
      page.answer(81);
      await settle();
      expect(page.shown).toEqual({ left: "score 81", right: "score 81", selected: 1 });
      page.dispose();
    });
  }
