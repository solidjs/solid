import { expect, it } from "vitest";
import {
  action,
  createEffect,
  createOptimistic,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  onSettled,
  refresh,
  untrack
} from "../src/index.js";

// #5701: what runs at an action's end runs after the screen shows that end
// (D-29). A request made there may not keep the old screen over the values
// that landed: the next guess is written over what the screen shows (F-1, F-11).

const tick = async () => {
  for (let i = 0; i < 4; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

for (const where of ["onSettled", "an effect"] as const)
  it(`a refresh() in ${where} at an action's end leaves the screen on the landed value`, async () => {
    const waits: Record<string, (v?: any) => void> = {};
    const ask = (key: string) => new Promise<any>(r => (waits[key] = r));
    const shown: string[] = [];
    let rows!: () => number[];
    let close!: (id: number) => void;
    const dispose = createRoot(dispose => {
      const [answer] = createSignal<number[]>(() => ask("list"));
      const [optimistic, setRows] = createOptimistic<number[]>(() => answer());
      const [closed, setClosed] = createSignal(0);
      rows = optimistic;
      close = action(function* (id: number) {
        setRows(list => list.filter(r => r !== id));
        setClosed(id);
        yield ask("close " + id);
        if (where === "onSettled")
          onSettled(() => {
            refresh(answer);
          });
      });
      createRenderEffect(
        () => rows().join(),
        v => {
          shown.push(v);
        }
      );
      createEffect(closed, id => {
        if (id && where === "an effect") refresh(answer);
      });
      return dispose;
    });
    flush();
    await tick();
    waits.list([1, 2, 3]);
    await tick();
    expect(shown.splice(0)).toEqual(["1,2,3"]);
    close(1);
    await tick();
    expect(shown.splice(0)).toEqual(["2,3"]);
    waits["close 1"]();
    await tick();
    // The action ended and the list has not answered yet: the guess reverts.
    expect(shown.splice(0)).toEqual(["1,2,3"]);
    expect(untrack(rows).join()).toBe("1,2,3");
    close(2);
    await tick();
    expect(shown.splice(0)).toEqual(["1,3"]);
    waits.list([3]);
    waits["close 2"]();
    await tick();
    waits.list([3]);
    await tick();
    expect(shown[shown.length - 1]).toBe("3");
    dispose();
  });
