/**
 * F-1, F-2, D-9: one publication decision per frame. What a hold's landing
 * replaces is prepared inside the hold, with the requests it makes; the
 * commit, the cleanup and the effects come together once all of it is ready.
 */
import { describe, expect, it } from "vitest";
import {
  action,
  createMemo,
  createOptimistic,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  onCleanup
} from "../src/index.js";

const tick = async () => {
  for (let i = 0; i < 4; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

/** Outer content for `k`, inner content for `j` that asks for its answer. */
function setup(owned: boolean) {
  const [k0, setK] = createSignal(0),
    [guessK, setGuessK] = createOptimistic<number | null>(null),
    [j, setJ] = createSignal(0),
    [n, setN] = createSignal(0);
  const k = () => guessK() ?? k0();
  const answers: (() => void)[] = [],
    log: string[] = [];
  let screen: any = null,
    shownK = 0,
    shownJ = 0,
    runs = 0;
  const piece = (name: string, body: (o: any) => void) => {
    const o: any = { name, live: true, answer: undefined, inner: null };
    onCleanup(() => ((o.live = false), log.push("clean " + name)));
    body(o);
    return o;
  };
  const show = (make: () => any, to: (o: any) => void) => {
    if (owned) createRenderEffect(make, to);
    else createRenderEffect(createMemo(make), to);
  };
  const dispose = createRoot(dispose => {
    const outer = createMemo(() => {
      const key = k();
      return piece("k" + key, o =>
        show(
          () => {
            runs++;
            const key2 = j();
            return piece(`k${key} j${key2}`, i => {
              const a = createMemo(() => {
                const v = j();
                return new Promise<number>(r => answers.push(() => r(v)));
              });
              createRenderEffect(a, v => void (i.answer = v));
            });
          },
          i => void (o.inner = i)
        )
      );
    });
    createRenderEffect(outer, o => void (screen = o));
    createRenderEffect(k, v => void (shownK = v));
    createRenderEffect(j, v => void (shownJ = v));
    createRenderEffect(n, v => void log.push("n" + v));
    return dispose;
  });
  flush();
  const answer = async () => {
    for (const a of answers.splice(0)) a();
    await tick();
  };
  const check = () => {
    expect(screen.live && screen.inner.live).toBe(true);
    expect(screen.name).toBe("k" + shownK);
    expect(screen.inner.name).toBe(`k${shownK} j${shownJ}`);
    expect(screen.inner.answer).toBe(shownJ);
    return screen.inner.name;
  };
  return {
    setK,
    setJ,
    setN,
    setGuessK,
    answer,
    check,
    log,
    dispose,
    runs: () => runs,
    asks: () => answers.length
  };
}

for (const owned of [false, true])
  describe(`inner content created by ${owned ? "a render effect" : "a memo"}`, () => {
    for (const [name, first, second] of [
      ["outer then inner", "setK", "setJ"],
      ["inner then outer", "setJ", "setK"]
    ] as const)
      it(`two writes, ${name}: one frame, once every request has its answer`, async () => {
        const s = setup(owned);
        await s.answer();
        expect(s.check()).toBe("k0 j0");
        s.log.length = 0;
        s[first](1);
        flush();
        expect(s.check()).toBe("k0 j0");
        s[second](1);
        flush();
        for (let i = 0; i < 4 && s.asks(); i++) {
          // Nothing committed or cleaned up on screen while a request is out.
          expect(s.check()).toBe("k0 j0");
          await s.answer();
        }
        expect(s.check()).toBe("k1 j1");
        expect(s.log.filter(x => x === "clean k0")).toHaveLength(1);
        s.dispose();
        flush();
      });

    it("an unrelated write shows at once while the landing is prepared", async () => {
      const s = setup(owned);
      await s.answer();
      s.setJ(1);
      flush();
      s.setK(1);
      flush();
      await s.answer();
      s.log.length = 0;
      s.setN(5);
      flush();
      expect(s.log).toContain("n5");
      s.check();
      for (let i = 0; i < 4 && s.asks(); i++) await s.answer();
      expect(s.check()).toBe("k1 j1");
      s.dispose();
      flush();
    });

    it("a write that supersedes the prepared landing lands on its own answer", async () => {
      const s = setup(owned);
      await s.answer();
      s.setJ(1);
      flush();
      s.setK(1);
      flush();
      await s.answer();
      s.setJ(2);
      flush();
      s.check();
      for (let i = 0; i < 6 && s.asks(); i++) {
        s.check();
        await s.answer();
      }
      expect(s.check()).toBe("k1 j2");
      s.dispose();
      flush();
    });

    it("a guess taken back: the input and the rebuilt content publish together", async () => {
      const s = setup(owned);
      await s.answer();
      let end!: () => void;
      action(function* () {
        s.setGuessK(1);
        yield new Promise<void>(r => (end = r));
      })();
      flush();
      expect(s.check()).toBe("k0 j0");
      await s.answer();
      expect(s.check()).toBe("k1 j0");
      end();
      await tick();
      expect(s.check()).toBe("k1 j0");
      await s.answer();
      expect(s.check()).toBe("k0 j0");
      s.dispose();
      flush();
    });
  });

it("a write from an effect of the same flush is not lost while a landing is prepared", async () => {
  const [a, setA] = createSignal(0),
    [b, setB] = createSignal(0),
    [seen, setSeen] = createSignal(0, { ownedWrite: true });
  const answers: (() => void)[] = [],
    log: string[] = [];
  createRoot(() => {
    const m = createMemo(() => {
      const v = a();
      return v ? new Promise<number>(r => answers.push(() => r(v))) : 0;
    });
    createRenderEffect(m, () => {});
    createRenderEffect(
      () => `${a()} ${b()}`,
      v => {
        log.push(v);
        setSeen(x => x + 1);
      }
    );
    createRenderEffect(seen, v => void log.push("seen " + v));
  });
  flush();
  setA(1);
  flush();
  setB(1);
  flush();
  expect(log.at(-1)).toBe("seen 2");
  expect(log).toContain("0 1");
  answers.splice(0).forEach(r => r());
  await tick();
  expect(log.slice(-2)).toEqual(["1 1", "seen 3"]);
});
