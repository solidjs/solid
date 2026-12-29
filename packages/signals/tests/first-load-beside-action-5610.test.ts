import { afterEach, expect, it } from "vitest";
import {
  action,
  createLoadingBoundary,
  createMemo,
  createRenderEffect,
  createRoot,
  createSignal,
  flush
} from "../src/index.js";

// #5610: a bare `createRoot` mount schedules no flush, so the render effect the
// boundary caught was still queued when an action's flush came, and was parked
// with that action. The boundary then kept its fallback until the action ended.
// What an armed boundary catches holds nothing outside it, and shows at its own
// landing (F-4).
const tick = async () => {
  for (let i = 0; i < 4; i++) {
    await new Promise(r => setTimeout(r));
    flush();
  }
};

let dispose = () => {};
afterEach(() => dispose());

for (const outer of [false, true])
  for (const inner of [false, true])
    for (const writes of [false, true])
      it(`content shows when its data arrives, beside an open action (outer schedule ${outer}, inner ${inner}, action writes ${writes})`, async () => {
        let answer!: (v: string) => void, finish!: () => void;
        const shown: string[] = [];
        const text: string[] = [];
        const other: number[] = [];
        const [n, setN] = createSignal(0);
        createRoot(d => {
          dispose = d;
          const data = createMemo(() => new Promise<string>(r => (answer = r)));
          const section = createLoadingBoundary(
            () => {
              createRenderEffect(data, v => void text.push(v), { schedule: inner });
              return "content";
            },
            () => "fallback"
          );
          createRenderEffect(section, v => void shown.push(v as string), { schedule: outer });
          createRenderEffect(n, v => void other.push(v));
        });
        await tick();
        const done = action(function* () {
          if (writes) setN(1);
          yield new Promise<void>(r => (finish = r));
        })();
        await tick();
        expect(shown).toEqual(["fallback"]);

        answer("data");
        await tick();
        expect(shown).toEqual(["fallback", "content"]);
        expect(text).toEqual(["data"]);
        expect(other).toEqual([0]);

        finish();
        await done;
        await tick();
        expect(shown).toEqual(["fallback", "content"]);
        expect(other).toEqual(writes ? [0, 1] : [0]);
      });

// The mount and the action share a tick, so they share a flush whatever the
// effects schedule.
for (const schedule of [false, true])
  it(`content shows when its data arrives, mounted in the action's own tick (schedule ${schedule})`, async () => {
    let answer!: (v: string) => void, finish!: () => void;
    const shown: string[] = [];
    const [n, setN] = createSignal(0);
    createRoot(d => {
      dispose = d;
      const data = createMemo(() => new Promise<string>(r => (answer = r)));
      const section = createLoadingBoundary(
        () => {
          createRenderEffect(data, () => {}, { schedule });
          return "content";
        },
        () => "fallback"
      );
      createRenderEffect(section, v => void shown.push(v as string), { schedule });
      createRenderEffect(n, () => {});
    });
    const done = action(function* () {
      setN(1);
      yield new Promise<void>(r => (finish = r));
    })();
    await tick();
    answer("data");
    await tick();
    expect(shown.at(-1)).toBe("content");
    finish();
    await done;
  });
