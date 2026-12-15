import { describe, expect, it } from "vitest";
import {
  action,
  createMemo,
  createRenderEffect,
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

// Each hold that writes `s` shows pending while it is out and clears at its
// landing, however the verdict reaches the screen: what showed ahead of a
// landed hold is not what the screen shows after it (F-6, D-23).
describe("isPending across consecutive holds", () => {
  for (const form of ["direct", "memo", "async memo"] as const)
    it(form, async () => {
      const shown: boolean[] = [];
      let set!: (v: number) => void;
      createRoot(() => {
        const [s, setS] = createSignal(0);
        set = setS;
        const read =
          form === "direct"
            ? () => isPending(s)
            : form === "memo"
              ? createMemo(() => isPending(s))
              : createMemo(async () => isPending(s));
        createRenderEffect(read, (p: boolean) => void shown.push(p));
      });
      flush();
      await tick();
      for (let i = 1; i <= 3; i++) {
        let res!: () => void;
        action(function* () {
          set(i);
          yield new Promise<void>(r => (res = r));
        })();
        await tick();
        res();
        await tick();
      }
      expect(shown).toEqual([false, true, false, true, false, true, false]);
    });
});
