/**
 * A node that never produced a value has none after an error staged in a
 * flush commits over it (D-22): its next request leaves it with no answer,
 * so `latest` keeps the error it last showed and never serves `undefined`.
 *
 * `m1` (async over `m0`) has only ever errored. A write makes `m0` throw
 * again — staged with the flush, then committed — and the next write lets
 * `m1` ask for the first time. The reader under `<Errored>` shows the error
 * until that answer, then the answer.
 */
import { expect, it } from "vitest";
import {
  createErrorBoundary,
  createLoadingBoundary,
  createMemo,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  latest
} from "../src/index.js";

const tick = async () => {
  for (let i = 0; i < 8; i++) await Promise.resolve();
  await new Promise(r => setTimeout(r, 0));
  flush();
};

it("latest of a node with no value yet waits on its first request after a committed staged error", async () => {
  const [s, setS] = createSignal(1);
  const flights: (() => void)[] = [];
  const read: string[] = [];
  const m0 = createMemo(() => {
    const v = s() * 2 + 1;
    if (v % 4 === 3) throw new Error("m0:" + v);
    return v;
  });
  const m1 = createMemo(() => {
    const v = m0() * 2 + 1;
    return new Promise<number>(r => flights.push(() => r(v)));
  });
  const m2 = createMemo(() => {
    const v = s() * 2 + 1;
    return new Promise<number>(r => flights.push(() => r(v)));
  });
  let screen: unknown;
  const dispose = createRoot(d => {
    const out = createLoadingBoundary(
      () =>
        createErrorBoundary(
          () => {
            const cond = createMemo(() => !!m2());
            return createMemo(() => {
              if (!cond()) return "";
              return createMemo(() => {
                const v = "m1 " + latest(m1);
                read.push(v);
                return v;
              });
            });
          },
          () => "[error]"
        ),
      () => "[loading]"
    );
    createRenderEffect(
      () => {
        let v: unknown = out();
        while (typeof v === "function") v = v();
        return v;
      },
      v => void (screen = v)
    );
    return d;
  });
  flush();
  expect(screen).toBe("[loading]");
  flights.shift()!();
  await tick();
  expect(screen).toBe("[error]");
  // `m0` throws again: an error staged with the flush, committed over `m1`.
  setS(3);
  flush();
  await tick();
  expect(screen).toBe("[error]");
  // `m0` answers; `m1` asks for the first time.
  setS(2);
  flush();
  expect(screen).toBe("[error]");
  for (let k = 0; k < 4; k++) {
    while (flights.length) flights.shift()!();
    await tick();
  }
  expect(screen).toBe("m1 11");
  expect(read).toEqual(["m1 11"]);
  dispose();
});
