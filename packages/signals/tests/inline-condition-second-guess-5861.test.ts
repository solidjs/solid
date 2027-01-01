import { expect, test } from "vitest";
import {
  action,
  createMemo,
  createOptimistic,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  refresh
} from "../src/index.js";

const tick = async () => {
  for (let i = 0; i < 6; i++) {
    await new Promise(r => setTimeout(r));
    flush();
  }
};

// #5861: a condition memo made by the effect's own pass (an inline `&&`) follows
// a second guess as the list beside it does (F-1, F-11).
for (const options of [{ sync: true }, {}])
  for (const first of ["button", "list"])
    test(`an inline condition ${JSON.stringify(options)} follows a second guess, ${first} first`, async () => {
      let land!: (v: number[]) => void;
      let refreshList!: () => void;
      let guess!: (change: (l: number[]) => number[]) => Promise<void>;
      let disabled: boolean | undefined;
      let list = "";
      const dispose = createRoot(d => {
        const [answer] = createSignal<number[]>(() => new Promise<number[]>(r => (land = r)), {
          loadingValue: []
        });
        const [doing, setDoing] = createOptimistic<number[]>(() => answer());
        const full = createMemo(() => doing().length >= 3);
        refreshList = () => void refresh(answer);
        guess = action(function* (change: (l: number[]) => number[]) {
          setDoing(change);
          yield new Promise(() => {});
        });
        const button = () =>
          createRenderEffect(
            () => createMemo(() => !!full(), options)(),
            v => void (disabled = v)
          );
        if (first === "button") button();
        createRenderEffect(
          () => doing().join(),
          v => void (list = v)
        );
        if (first === "list") button();
        return d;
      });
      flush();
      await tick();
      land([3, 4, 2]);
      await tick();
      expect([list, disabled]).toEqual(["3,4,2", true]);

      refreshList();
      await tick();
      void guess(l => l.filter(id => id !== 3));
      await tick();
      expect([list, disabled]).toEqual(["4,2", false]);
      land([3, 4, 2]);
      await tick();
      void guess(l => [...l, 8]);
      await tick();
      expect([list, disabled]).toEqual(["4,2,8", true]);
      dispose();
    });
