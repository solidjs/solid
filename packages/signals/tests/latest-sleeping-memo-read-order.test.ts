/**
 * `latest(x)` is `x`'s newest answer whichever of the pass's reads comes
 * first (D-22). A branch a probe opens reads `detail()` plainly and
 * `latest(view)`, where nothing read `view` before: the plain read stops the
 * branch's first pass, so `view` is first read by the pass over the screen —
 * and still answers from the hold, as it does when it is read first.
 */
import { expect, it } from "vitest";
import {
  createMemo,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  isPending,
  latest
} from "../src/index.js";

const tick = async () => {
  for (let i = 0; i < 3; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

for (const first of ["latest", "plain"])
  it(`a branch reading latest(view) and detail(), ${first} read first`, async () => {
    const [id, setId] = createSignal(0);
    let land!: (v: number) => void;
    const detail = createMemo(() => (id(), new Promise<number>(r => (land = r))));
    const view = createMemo(() => `id ${id()} detail ${latest(detail)}`);
    const frames: string[] = [];
    const dispose = createRoot(d => {
      const gate = createMemo(() => isPending(detail));
      const branch = createMemo(() =>
        gate()
          ? createMemo(() => {
              let v, p;
              if (first === "latest") ((v = latest(view)), (p = detail()));
              else ((p = detail()), (v = latest(view)));
              return `${v} | ${p}`;
            })
          : () => "closed"
      );
      createRenderEffect(
        () => branch()(),
        v => void frames.push(v)
      );
      return d;
    });
    await tick();
    land(10);
    await tick();
    setId(1);
    await tick();
    // The branch shows with its gate: the hold's `view` beside the screen's `detail`.
    expect(frames).toEqual(["closed", "id 1 detail 10 | 10"]);
    land(20);
    await tick();
    expect(frames).toEqual(["closed", "id 1 detail 10 | 10", "closed"]);
    dispose();
  });
