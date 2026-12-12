// A guess shows like a write (11-26, 12-11): a new mount whose pass reads only
// guesses shows them at once, even while its action's request is out. This is
// the createOptimistic form of #4569's isPending mount (S-40).
import { expect, it } from "vitest";
import {
  action,
  createLoadingBoundary,
  createMemo,
  createOptimistic,
  createRenderEffect,
  createRoot,
  flush
} from "../src/index.js";

const tick = async () => {
  for (let i = 0; i < 4; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

it("a never-shown mount whose pass reads only guesses shows them at once", async () => {
  const asks: Record<string, (v: any) => void> = {};
  const ask = (k: string) => new Promise<any>(r => (asks[k] = r));
  let out: any,
    leaf = "";
  const frames: string[] = [];
  let act!: () => void;
  createRoot(() => {
    const a = createMemo(() => ask("a"));
    const [gate, setGate] = createOptimistic(false);
    const [o, setO] = createOptimistic("s");
    act = action(function* () {
      setGate(true);
      setO("p");
      yield ask("x");
    });
    const b = createLoadingBoundary(
      () => {
        createRenderEffect(
          () => (gate() ? o() : a()),
          v => void (leaf = v)
        );
        return "content";
      },
      () => "loading"
    );
    createRenderEffect(b, v => void (out = v));
  });
  const shown = () => (out === "content" ? leaf : out);
  flush();
  await tick();
  frames.push(shown());
  act();
  await tick();
  frames.push(shown());
  asks.x(1);
  await tick();
  // Content once shown stays: the reverted read waits on screen.
  frames.push(shown());
  expect(frames).toEqual(["loading", "p", "p"]);
});
