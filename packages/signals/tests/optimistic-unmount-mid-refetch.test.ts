import { describe, expect, it } from "vitest";
import {
  action,
  createOptimistic,
  createOptimisticStore,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  refresh
} from "../src/index.js";

const tick = () => new Promise<void>(r => setTimeout(r, 0));

describe("unmounting while a guess waits on its refetch", () => {
  for (const kind of ["createOptimistic", "createOptimisticStore"])
    it(`${kind}: releases the action's other writes`, async () => {
      const [count, setCount] = createSignal(0);
      const shown: number[] = [];
      const disposeApp = createRoot(d => {
        createRenderEffect(count, v => void shown.push(v));
        return d;
      });
      let land!: () => void;
      const load = () => new Promise<number[]>(r => (land = () => r([1])));
      let save!: () => Promise<unknown>;
      const disposePage = createRoot(d => {
        if (kind === "createOptimistic") {
          const [list, setList] = createOptimistic<number[]>(load);
          save = action(function* () {
            setList([1, 2]);
            yield Promise.resolve();
            setCount(1);
            refresh(list);
          });
        } else {
          const [list, setList] = createOptimisticStore<number[]>(load, []);
          save = action(function* () {
            setList(l => void l.push(2));
            yield Promise.resolve();
            setCount(1);
            refresh(list);
          });
        }
        return d;
      });
      flush();
      land();
      await tick();
      flush();
      const saved = save();
      flush();
      await saved;
      flush();
      disposePage();
      flush();
      await tick();
      expect(shown).toEqual([0, 1]);
      setCount(2);
      flush();
      expect(shown).toEqual([0, 1, 2]);
      disposeApp();
    });
});
