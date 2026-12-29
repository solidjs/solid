// #5722: while a failed list is asked again after an action, a reader that
// mounts shows the error the readers on screen show, not the guess over the
// last good answer (F-1, D-41).
import { expect, test } from "vitest";
import {
  action,
  createErrorBoundary,
  createMemo,
  createOptimistic,
  createOptimisticStore,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  refresh
} from "../src/index.js";

const tick = async () => {
  for (let i = 0; i < 6; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

for (const kind of ["a signal", "a signal over a memo", "a store"] as const)
  for (const again of ["the action's own refresh", "a refresh beside the guess"] as const)
    test(`${kind}: two readers agree after ${again}`, async () => {
      const asked: { resolve(v: number[]): void; reject(e: Error): void }[] = [];
      const seen: { first?: string; second?: string } = {};
      let ask!: () => void, remove!: () => void, open!: () => void;
      let accept!: () => void, end: (() => void) | undefined;
      createRoot(() => {
        const fetch = () =>
          new Promise<number[]>((resolve, reject) => void asked.push({ resolve, reject }));
        let list: () => number[], setList: any, source: any;
        if (kind === "a store") {
          const [store, set] = createOptimisticStore<number[]>(fetch, []);
          list = () => store;
          setList = set;
          source = store;
        } else {
          const memo = kind === "a signal over a memo" && createMemo(fetch);
          const [value, set] = createOptimistic<number[]>(memo ? () => memo() : fetch);
          list = value;
          setList = set;
          source = memo || value;
        }
        const [opened, setOpened] = createSignal(false);
        open = () => setOpened(true);
        ask = () => void refresh(source);
        remove = action(function* () {
          setList((l: number[]) => l.filter(id => id !== 5));
          yield new Promise<void>(r => (accept = r));
          if (again === "the action's own refresh") refresh(source);
          else yield new Promise<void>(r => (end = r));
        });
        const read = () =>
          createErrorBoundary(
            () => list().join(),
            () => "failed"
          );
        const first = read();
        const second = createMemo(() => (opened() ? read() : () => "closed"));
        createRenderEffect(
          () => (first as any)(),
          v => {
            seen.first = v;
          }
        );
        createRenderEffect(
          () => (second() as any)(),
          v => {
            seen.second = v;
          }
        );
      });
      await tick();
      asked.pop()!.resolve([3, 4, 5]);
      await tick();
      ask();
      await tick();
      asked.pop()!.reject(new Error("no"));
      await tick();
      expect(seen).toEqual({ first: "failed", second: "closed" });

      remove();
      await tick();
      accept();
      if (again !== "the action's own refresh") ask();
      await tick();
      open();
      await tick();
      expect(seen).toEqual({ first: "failed", second: "failed" });

      asked.pop()!.resolve([3, 4]);
      await tick();
      end?.();
      await tick();
      expect(seen).toEqual({ first: "3,4", second: "3,4" });
    });
