import { expect, test } from "vitest";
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
  for (let i = 0; i < 6; i++) {
    await new Promise(r => setTimeout(r));
    flush();
  }
};

for (const how of ["a setter", "an action"])
  test(`a pick made in ${how} opens its detail at once`, async () => {
    let pick!: (id: number) => void;
    const seen: any = {};
    createRoot(() => {
      const [selected, setSelected] = createSignal(0);
      const card = createMemo<any>(() => (selected() ? new Promise(() => {}) : null)); // never answers here
      pick =
        how === "a setter"
          ? id => {
              setSelected(id);
            }
          : action(function* (id: number) {
              setSelected(id);
            });
      const detail = createMemo(() => {
        if (!selected()) return "nothing picked";
        createRenderEffect(
          () => isPending(card),
          v => {
            seen.busy = v;
          }
        ); // <button disabled={isPending(card)}>
        return "detail";
      });
      createRenderEffect(detail, v => {
        seen.detail = v;
      });
    });
    await tick();
    expect(seen).toEqual({ detail: "nothing picked" });
    pick(1);
    await tick();
    expect(seen).toEqual({ detail: "detail", busy: true }); // fails for the action: still "nothing picked"
  });
