/**
 * #5712: one write to N async memos read with `isPending` settles in O(N).
 *
 * Each settle flush used to run `blockedBy(t._nodes, t)` and
 * `blockedBy(l._nodes, l)` over full transaction node lists (`l` holding the N
 * `isPending` readers with no pending nodes of its own), and `laneSeam(l)`
 * scanned `p._reruns` and all of `l._nodes` even when the lane had no queued
 * render effects or newly staged nodes. Settling each memo individually now
 * scales linearly in N.
 */
import { describe, expect, it } from "vitest";
import * as source from "../src/index.js";

const microtask = () => new Promise<void>(r => queueMicrotask(r));

async function runSequentialSettle(
  core: typeof source,
  N: number,
  effectKind: "user" | "render",
  reverse = false
): Promise<{ ms: number; settled: number }> {
  const {
    createEffect,
    createMemo,
    createRenderEffect,
    createRoot,
    createSignal,
    flush,
    isPending
  } = core;

  let settled = 0;
  let expected = 0;
  let dispose!: () => void;
  let setSource!: (v: number) => void;
  let nextResolvers: Array<() => void> = [];

  createRoot(d => {
    dispose = d;
    const [sourceSig, set] = createSignal(0);
    setSource = set;
    const useEffect = effectKind === "render" ? createRenderEffect : createEffect;

    for (let i = 0; i < N; i++) {
      const value = createMemo(() => {
        const v = sourceSig();
        if (v === 0) return 0;
        return new Promise<number>(resolve => {
          nextResolvers.push(() => resolve(v));
        });
      });
      useEffect(
        () => ({ v: value(), pending: isPending(value) }),
        ({ v, pending }) => {
          if (v === expected && !pending) settled++;
        }
      );
    }
  });

  flush();
  expect(settled).toBe(N);
  settled = 0;
  expected = 1;
  nextResolvers = [];

  const start = performance.now();
  setSource(1);
  flush();

  const order = reverse ? nextResolvers.slice().reverse() : nextResolvers;
  for (let i = 0; i < order.length; i++) {
    order[i]();
    await microtask();
  }
  flush();
  const ms = performance.now() - start;
  dispose();
  return { ms, settled };
}

describe("N async memos with isPending settle in linear time (#5712)", () => {
  it("settles correctly for both createEffect and createRenderEffect (forward and reverse)", async () => {
    const fwdUser = await runSequentialSettle(source, 200, "user", false);
    expect(fwdUser.settled).toBe(200);

    const revRender = await runSequentialSettle(source, 200, "render", true);
    expect(revRender.settled).toBe(200);
  });

  it("maintains correctness across repeated updates while settling N memos", async () => {
    const { createEffect, createMemo, createRoot, createSignal, flush, isPending } = source;
    const N = 100;
    const pendingSeen: boolean[] = [];
    const values = new Array<number>(N).fill(0);
    let setSource!: (v: number) => void;
    let resolvers: Array<() => void> = [];
    let dispose!: () => void;

    createRoot(d => {
      dispose = d;
      const [sig, set] = createSignal(0);
      setSource = set;
      for (let i = 0; i < N; i++) {
        const idx = i;
        const m = createMemo(() => {
          const v = sig();
          if (v === 0) return 0;
          return new Promise<number>(resolve => {
            resolvers.push(() => resolve(v));
          });
        });
        createEffect(
          () => ({ v: m(), p: isPending(m) }),
          ({ v, p }) => {
            values[idx] = v;
            pendingSeen[idx] = p;
          }
        );
      }
    });

    flush();
    expect(values.every(v => v === 0)).toBe(true);
    expect(pendingSeen.every(p => !p)).toBe(true);

    setSource(1);
    flush();
    expect(pendingSeen.every(Boolean)).toBe(true);

    for (let i = 0; i < 50; i++) {
      resolvers[i]();
      await microtask();
    }
    flush();
    expect(pendingSeen.every(Boolean)).toBe(true);

    resolvers = [];
    setSource(2);
    flush();
    for (let i = 0; i < resolvers.length; i++) {
      resolvers[i]();
      await microtask();
    }
    flush();
    expect(values.every(v => v === 2)).toBe(true);
    expect(pendingSeen.every(p => !p)).toBe(true);
    dispose();
  });

  for (const kind of ["user", "render"] as const) {
    it(`scaling across sequential settles is linear on built prod artifact (${kind})`, async () => {
      const prod = (await import("../dist/prod/index.js")) as typeof source;
      const best = async (N: number, k: number) => {
        let min = Infinity;
        for (let i = 0; i < k; i++) {
          const { ms, settled } = await runSequentialSettle(prod, N, kind);
          expect(settled).toBe(N);
          min = Math.min(min, ms);
        }
        return min;
      };

      await best(200, 1);
      let ratio = Infinity;
      for (let round = 0; round < 3 && ratio >= 24; round++) {
        const small = await best(500, 3);
        const large = await best(4000, 2);
        ratio = Math.min(ratio, large / Math.max(small, 0.5));
      }
      expect(ratio).toBeLessThan(24);
    }, 30_000);
  }
});
