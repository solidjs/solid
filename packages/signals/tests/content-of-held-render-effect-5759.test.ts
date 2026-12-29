import { expect, test } from "vitest";
import {
  action,
  createMemo,
  createOptimistic,
  createRenderEffect,
  createRoot,
  createSignal,
  flush
} from "../src/index.js";

const tick = async () => {
  for (let i = 0; i < 6; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

// The page is a render effect that creates the content's own render effect.
// `schedule`: its first run waits for the effect phase, as DOM inserts do.
for (const through of ["read directly", "read through a memo"])
  test(`content a held pick opens waits for the pick when a guess it reads changes (${through})`, async () => {
    const waits: Record<string, (v?: any) => void> = {};
    const ask = (k: string) => new Promise<any>(r => (waits[k] = r));
    const seen: string[] = [];
    let remove!: () => void;
    createRoot(() => {
      const [selected, setSelected] = createSignal(0);
      const [count, setCount] = createOptimistic(4);
      const items = createMemo<string>(() => (selected() ? (ask("items") as any) : "none"));
      remove = action(function* () {
        setCount(3);
        setSelected(2);
        yield ask("first");
        setCount(2);
        yield ask("second");
      });
      createRenderEffect(
        () => {
          const id = selected();
          if (!id) return "select";
          const left = through === "read directly" ? count : createMemo(() => count());
          createRenderEffect(
            () => `card ${id}, ${left()} left`,
            v => void seen.push(v),
            { schedule: true }
          );
        },
        v => void (v && seen.push(v))
      );
      createRenderEffect(items, v => void seen.push(v));
    });
    await tick();
    expect(seen).toEqual(["select", "none"]);
    remove();
    await tick();
    waits.first();
    await tick();
    expect(seen).toEqual(["select", "none"]);
    waits.items("items 2");
    await tick();
    expect(seen).toEqual(["select", "none"]);
    waits.second();
    await tick();
    expect(seen.slice(2).sort()).toEqual(["card 2, 4 left", "items 2"]);
  });
