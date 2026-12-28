import { expect, test } from "vitest";
import {
  createErrorBoundary,
  createMemo,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  isPending
} from "../src/index.js";

// The item is loading and shown elsewhere through an error boundary. Opening a
// panel whose label reads `isPending(item)` does not depend on the item, so the
// panel opens at once, with "checking" in it (F-6).
const tick = async () => {
  for (let i = 0; i < 4; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

for (const by of ["a memo", "the signal"])
  test(`a panel mounted by ${by} opens at once beside a loading item`, async () => {
    let finish!: (v: string) => void;
    const seen: { shown?: boolean; label?: string } = {};
    const [shown, setShown] = createSignal(false);
    const [selected, setSelected] = createSignal(0);
    const dispose = createRoot(d => {
      const item = createMemo<any>(() =>
        selected() ? new Promise<string>(r => (finish = r)) : "none"
      );
      createRenderEffect(createErrorBoundary(item, () => "failed") as any, () => {});
      createRenderEffect(selected, () => {});
      createRenderEffect(shown, v => void (seen.shown = v));
      // JSX compiles a condition to a `{ sync: true }` memo.
      const label = createMemo(() =>
        createMemo(() => isPending(item), { sync: true })() ? "checking" : item()
      );
      const text = () => (shown() ? label() : "");
      const open = by === "a memo" ? createMemo(() => text() !== "") : shown;
      createRenderEffect(
        () => {
          if (open()) createRenderEffect(text, v => void (seen.label = v));
        },
        () => {}
      );
      return d;
    });
    await tick();
    setSelected(5);
    await tick();
    setShown(true);
    await tick();
    expect(seen).toEqual({ shown: true, label: "checking" });
    finish("item 5");
    await tick();
    expect(seen).toEqual({ shown: true, label: "item 5" });
    dispose();
  });
