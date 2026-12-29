import { test, expect } from "vitest";
import {
  action,
  createMemo,
  createRenderEffect,
  createRoot,
  createSignal,
  flush
} from "../src/index.js";

// #5468: a held pass keeps its previous reads linked past `_depsTail` (D-10).
// Here `n`'s held pass stopped reading `m`, and `m` then started reading `n`.
// Counted by the height pass, that old read lifts `n` above `m`, `m`'s current
// read lifts `m` above `n`, and the two climb until the heap's array overflows.
test("#5468 a held pass's old read does not lift heights against a current one", async () => {
  let done!: () => void;
  const seen: unknown[] = [];
  let setGate!: (v: boolean) => void, setFlag!: (v: boolean) => void;
  const dispose = createRoot(d => {
    const [gate, _setGate] = createSignal(true);
    const [flag, _setFlag] = createSignal(false);
    setGate = _setGate;
    setFlag = _setFlag;
    // Same value either way: only `m`'s height changes when it starts reading `n`.
    const m: () => number = createMemo(() => (flag() ? (n(), 0) : 0));
    const n: () => number = createMemo(() => (gate() ? m() : 7));
    createRenderEffect(
      () => [n(), m()],
      v => {
        seen.push(v);
      }
    );
    return d;
  });
  flush();
  expect(seen).toEqual([[0, 0]]);

  action(function* () {
    setGate(false);
    yield new Promise<void>(r => (done = r));
  })();
  flush();
  setFlag(true);
  flush();
  expect(seen).toEqual([[0, 0]]);

  done();
  for (let i = 0; i < 4; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
  expect(seen).toEqual([
    [0, 0],
    [7, 0]
  ]);
  dispose();
});
