import { describe, expect, it } from "vitest";
import {
  action,
  affects,
  createMemo,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  isPending,
  latest,
  refresh
} from "../src/index.js";

const tick = async () => {
  for (let i = 0; i < 8; i++) await Promise.resolve();
  flush();
};

describe("refresh(memo) answering synchronously inside an action is a quiet re-ask (F-9, D-31, #5315)", () => {
  for (const mode of ["sync", "async"] as const) {
    for (const conditionMemo of [false, true] as const) {
      const via = conditionMemo ? " via memo" : "";
      it(`issue #5315 repro (${mode} re-ask after initial async load${via})`, async () => {
        let n = 0;
        const shown: string[] = [];
        let o!: ReturnType<typeof createMemo<string>>;
        const dispose = createRoot(dispose => {
          o = createMemo(() =>
            n++ === 0 || mode === "async" ? Promise.resolve(`v${n}`) : `v${n}`
          );
          const pending = conditionMemo ? createMemo(() => isPending(o)) : () => isPending(o);
          createRenderEffect(
            () => `${o()} pending=${pending()} latest=${latest(o)}`,
            v => {
              shown.push(v);
            }
          );
          return dispose;
        });
        try {
          flush();
          await tick();
          expect(shown.at(-1)).toBe("v1 pending=false latest=v1");

          let gate!: () => void;
          action(function* () {
            refresh(o);
            yield new Promise<void>(r => {
              gate = r;
            });
          })();
          flush();
          // Check during the action's own flush AND after microtask ticks while the hold is open.
          expect(shown.at(-1)).toBe(
            mode === "sync" ? "v1 pending=false latest=v2" : "v1 pending=false latest=v1"
          );
          await tick();
          expect(shown.at(-1)).toBe("v1 pending=false latest=v2");

          gate();
          await tick();
          expect(shown.at(-1)).toBe("v2 pending=false latest=v2");
        } finally {
          dispose();
        }
      });
    }
  }

  it("pure sync memo (no prior async flight) refreshed inside an action stays quiet until commit", async () => {
    let n = 1;
    const shown: string[] = [];
    let o!: ReturnType<typeof createMemo<string>>;
    const dispose = createRoot(dispose => {
      o = createMemo(() => `v${n}`);
      createRenderEffect(
        () => `${o()} pending=${isPending(o)}`,
        v => {
          shown.push(v);
        }
      );
      return dispose;
    });
    try {
      flush();
      expect(shown).toEqual(["v1 pending=false"]);

      let gate!: () => void;
      action(function* () {
        n = 2;
        refresh(o);
        yield new Promise<void>(r => {
          gate = r;
        });
      })();
      flush();
      expect(shown.at(-1)).toBe("v1 pending=false");
      await tick();
      expect(shown.at(-1)).toBe("v1 pending=false");

      // A second sync refresh returning the same held value remains quiet.
      refresh(o);
      flush();
      expect(shown.at(-1)).toBe("v1 pending=false");

      gate();
      await tick();
      expect(shown.at(-1)).toBe("v2 pending=false");
    } finally {
      dispose();
    }
  });

  it("declared reload (affects + sync refresh) inside an action still reads as pending", async () => {
    let n = 1;
    const shown: string[] = [];
    let o!: ReturnType<typeof createMemo<string>>;
    const dispose = createRoot(dispose => {
      o = createMemo(() => `v${n}`);
      createRenderEffect(
        () => `${o()} pending=${isPending(o)}`,
        v => {
          shown.push(v);
        }
      );
      return dispose;
    });
    try {
      flush();
      expect(shown).toEqual(["v1 pending=false"]);

      let gate!: () => void;
      action(function* () {
        n = 2;
        affects(o);
        refresh(o);
        yield new Promise<void>(r => {
          gate = r;
        });
      })();
      flush();
      expect(shown.at(-1)).toBe("v1 pending=true");
      await tick();
      expect(shown.at(-1)).toBe("v1 pending=true");

      gate();
      await tick();
      expect(shown.at(-1)).toBe("v2 pending=false");
    } finally {
      dispose();
    }
  });

  it("refresh followed by an input change in the same tick still marks the memo pending", async () => {
    const shown: string[] = [];
    let setS!: (v: number) => void;
    let o!: ReturnType<typeof createMemo<string>>;
    const dispose = createRoot(dispose => {
      const [s, _setS] = createSignal(1);
      setS = _setS;
      o = createMemo(() => `v${s()}`);
      createRenderEffect(
        () => `${o()} pending=${isPending(o)}`,
        v => {
          shown.push(v);
        }
      );
      return dispose;
    });
    try {
      flush();
      expect(shown).toEqual(["v1 pending=false"]);

      let gate!: () => void;
      action(function* () {
        refresh(o);
        setS(2);
        yield new Promise<void>(r => {
          gate = r;
        });
      })();
      flush();
      expect(shown.at(-1)).toBe("v1 pending=true");
      await tick();
      expect(shown.at(-1)).toBe("v1 pending=true");

      gate();
      await tick();
      expect(shown.at(-1)).toBe("v2 pending=false");
    } finally {
      dispose();
    }
  });
});
