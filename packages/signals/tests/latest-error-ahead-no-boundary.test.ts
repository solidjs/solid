/**
 * An error only a lane shows — read through `latest` ahead of an action that
 * has not committed it — halts nothing (D-41). With no boundary to take it
 * the effect keeps what it shows, and other updates go on; the action's
 * later answer shows as any value does, and only an error the action commits
 * is the screen's.
 */
import { expect, it } from "vitest";
import {
  action,
  createMemo,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  latest
} from "../src/index.js";

const tick = async () => {
  for (let i = 0; i < 3; i++) {
    await new Promise(r => setTimeout(r, 0));
    try {
      flush();
    } catch {}
  }
};

for (const depth of [0, 1, 2])
  it(`the action answers again before it ends, through ${depth} memos`, async () => {
    const [version, setVersion] = createSignal(0);
    const [n, setN] = createSignal(0);
    const data = createMemo(() => {
      if (version() === 1) throw new Error("failed");
      return "v" + version();
    });
    const frames: string[] = [];
    let other = 0;
    let end!: () => void;
    let start!: () => Promise<unknown>;
    const dispose = createRoot(d => {
      let ahead: () => string = () => latest(data);
      for (let i = 0; i < depth; i++) ahead = createMemo(ahead);
      createRenderEffect(
        () => ahead(),
        v => void frames.push(v),
        { schedule: true }
      );
      createRenderEffect(n, v => void (other = v));
      start = action(function* () {
        setVersion(1);
        yield new Promise<void>(r => (end = r));
        setVersion(2);
      });
      return d;
    });
    await tick();
    const running = start();
    await tick();
    expect(frames).toEqual(["v0"]);
    setN(5);
    flush();
    expect(other).toBe(5);
    end();
    await running;
    await tick();
    expect(frames).toEqual(["v0", "v2"]);
    dispose();
  });
