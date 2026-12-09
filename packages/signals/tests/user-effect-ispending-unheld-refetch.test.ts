import { expect, it } from "vitest";
import {
  createEffect,
  createMemo,
  createRoot,
  createSignal,
  flush,
  isPending
} from "../src/index.js";

const tick = async () => {
  for (let i = 0; i < 4; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

// A plain write re-asks an async memo that only a user effect reads: no
// render effect waits on it, so nothing holds the write (F-2). The effect
// asks `isPending` beside its plain read: the new question re-derives it
// (D-23), and it shows the screen's value with its verdict, then the answer.
it("a user effect reading a refetch beside isPending, with no hold, shows the screen with its verdict (F-2, D-23)", async () => {
  const asks: { res: (v: any) => void; rej: (e: any) => void }[] = [];
  const ask = (_k: string) => new Promise<any>((res, rej) => asks.push({ res, rej }));
  let setFilter!: (v: string) => void;
  const frames: string[] = [];
  const dispose = createRoot(d => {
    const [filter, set] = createSignal("open");
    setFilter = set;
    const m = createMemo(() => ask(filter()));
    const rows = createMemo(async () => (await m()).map((x: any) => x.id));
    createEffect(
      () =>
        rows()
          .map((i: number) => `#${i}`)
          .join(" ") + ` p=${isPending(() => rows().length)}`,
      {
        effect: (v: string) => void frames.push(v),
        error: (e: any) => void frames.push(`ERR ${e?.message}`)
      } as any
    );
    return d;
  });
  await tick();
  asks.shift()!.res([{ id: 1 }, { id: 3 }]);
  await tick();
  setFilter("closed");
  flush();
  await tick();
  asks.shift()!.rej(new Error("timeout"));
  await tick();
  setFilter("open");
  flush();
  await tick();
  asks.shift()!.res([{ id: 1 }, { id: 4 }]);
  await tick();
  // After the error the effect shows the error: the next answer is its next frame.
  expect(frames).toEqual(["#1 #3 p=false", "#1 #3 p=true", "ERR timeout", "#1 #4 p=false"]);
  dispose();
});
