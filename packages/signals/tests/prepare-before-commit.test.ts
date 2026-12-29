/**
 * F-1, F-2, D-9: one publication decision per frame. What a hold's landing
 * replaces is prepared inside the hold, with the requests it makes; the
 * commit, the cleanup and the effects come together once all of it is ready.
 *
 * The ordinary scenarios run twice: on the source, where importing the index
 * installs every optional engine, and on a bundle of the ordinary primitives
 * alone, where the scheduler's hooks for guesses and `isPending` are absent.
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build, type Rollup } from "vite";
import { afterAll, describe, expect, it } from "vitest";
import * as full from "../src/index.js";

type Core = Pick<
  typeof full,
  "createMemo" | "createRenderEffect" | "createRoot" | "createSignal" | "flush" | "onCleanup"
>;

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), "../src");
const dir = mkdtempSync(join(tmpdir(), "solid-prepare-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

/** The ordinary primitives alone, tree-shaken as an app without guesses. */
async function coreOnly(): Promise<Core> {
  const entry = join(dir, "entry.ts"),
    out = join(dir, "core.mjs");
  writeFileSync(
    entry,
    `export { createMemo, createRenderEffect, createRoot, createSignal, flush, onCleanup } from "sigsrc";`
  );
  const result = (await build({
    configFile: false,
    logLevel: "silent",
    define: { __DEV__: "false", __OBSERVE__: "false", __TEST__: "false" },
    resolve: { alias: { sigsrc: join(SRC, "index.ts") } },
    build: {
      write: false,
      minify: false,
      target: "esnext",
      lib: { entry, formats: ["es"], fileName: "out" }
    }
  })) as Rollup.RollupOutput[];
  const chunk = result[0].output[0];
  const kept = Object.entries(chunk.modules).filter(([, m]) => m.renderedLength > 0);
  expect(kept.filter(([id]) => /core\/(lanes|guesses|verdict)\.ts$/.test(id))).toEqual([]);
  writeFileSync(out, chunk.code);
  return import(/* @vite-ignore */ pathToFileURL(out).href);
}

const engines: [string, Core][] = [
  ["every engine installed", full],
  ["ordinary primitives alone", await coreOnly()]
];

const tick = async (flush: () => void) => {
  for (let i = 0; i < 4; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

/** Outer content for `k`, inner content for `j` that asks for its answer. */
function setup(core: Core, owned: boolean) {
  const { createMemo, createRenderEffect, createRoot, createSignal, flush, onCleanup } = core;
  const [k, setK] = createSignal(0),
    [j, setJ] = createSignal(0),
    [n, setN] = createSignal(0);
  const answers: (() => void)[] = [],
    log: string[] = [];
  let screen: any = null,
    shownK = 0,
    shownJ = 0;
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
          () =>
            piece(`k${key} j${j()}`, i => {
              const a = createMemo(() => {
                const v = j();
                return new Promise<number>(r => answers.push(() => r(v)));
              });
              createRenderEffect(a, v => void (i.answer = v));
            }),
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
    await tick(flush);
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
    flush,
    answer,
    check,
    log,
    dispose,
    asks: () => answers.length
  };
}

for (const [engine, core] of engines)
  describe(engine, () => {
    describe.each([false, true])("inner content created by a render effect: %s", owned => {
      for (const [name, first, second] of [
        ["outer then inner", "setK", "setJ"],
        ["inner then outer", "setJ", "setK"]
      ] as const)
        it(`two writes, ${name}: one frame, once every request has its answer`, async () => {
          const s = setup(core, owned);
          await s.answer();
          expect(s.check()).toBe("k0 j0");
          s.log.length = 0;
          s[first](1);
          s.flush();
          expect(s.check()).toBe("k0 j0");
          s[second](1);
          s.flush();
          for (let i = 0; i < 4 && s.asks(); i++) {
            // Nothing committed or cleaned up on screen while a request is out.
            expect(s.check()).toBe("k0 j0");
            await s.answer();
          }
          expect(s.check()).toBe("k1 j1");
          expect(s.log.filter(x => x === "clean k0")).toHaveLength(1);
          s.dispose();
          s.flush();
        });

      it("an unrelated write shows at once while the landing is prepared", async () => {
        const s = setup(core, owned);
        await s.answer();
        s.setJ(1);
        s.flush();
        s.setK(1);
        s.flush();
        await s.answer();
        s.log.length = 0;
        s.setN(5);
        s.flush();
        expect(s.log).toContain("n5");
        s.check();
        for (let i = 0; i < 4 && s.asks(); i++) await s.answer();
        expect(s.check()).toBe("k1 j1");
        s.dispose();
        s.flush();
      });

      it("a write that supersedes the prepared landing lands on its own answer", async () => {
        const s = setup(core, owned);
        await s.answer();
        s.setJ(1);
        s.flush();
        s.setK(1);
        s.flush();
        await s.answer();
        s.setJ(2);
        s.flush();
        s.check();
        for (let i = 0; i < 6 && s.asks(); i++) {
          s.check();
          await s.answer();
        }
        expect(s.check()).toBe("k1 j2");
        s.dispose();
        s.flush();
      });
    });

    it("a write from an effect of the same flush is not lost while a landing is prepared", async () => {
      const { createMemo, createRenderEffect, createRoot, createSignal, flush } = core;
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
      await tick(flush);
      expect(log.slice(-2)).toEqual(["1 1", "seen 3"]);
    });
  });

describe("beside a guess", () => {
  const { action, createMemo, createOptimistic, createRenderEffect, createRoot } = full;
  const { createSignal, flush, onCleanup } = full;
  const guess = (write: () => void) => {
    let end!: () => void;
    action(function* () {
      write();
      yield new Promise<void>(r => (end = r));
    })();
    flush();
    return async () => {
      end();
      await tick(flush);
    };
  };

  it("content a hold is removing still follows a guess that ends", async () => {
    const [k, setK] = createSignal(1),
      [q, setQ] = createSignal(0),
      [j, setJ] = createOptimistic(0);
    const answers: (() => void)[] = [],
      cleaned: string[] = [];
    let screen: any = null;
    const dispose = createRoot(dispose => {
      createRenderEffect(
        createMemo(() => (q() ? new Promise<void>(r => answers.push(r)) : undefined)),
        () => {}
      );
      const on = createMemo(() => k() > 0);
      createRenderEffect(
        createMemo(() => {
          if (!on()) return null;
          const o: any = { inner: null };
          onCleanup(() => cleaned.push("outer"));
          createRenderEffect(
            () => {
              const key = j();
              onCleanup(() => cleaned.push("inner " + key));
              return "inner " + key;
            },
            v => void (o.inner = v)
          );
          return o;
        }),
        o => void (screen = o)
      );
      return dispose;
    });
    flush();
    const end = guess(() => setJ(1));
    expect(screen.inner).toBe("inner 1");
    // The removal waits with a request of its own.
    setK(0);
    setQ(1);
    flush();
    expect(screen.inner).toBe("inner 1");
    cleaned.length = 0;
    await end();
    expect(screen.inner).toBe("inner 0");
    expect(cleaned).toEqual(["inner 1"]);
    answers.splice(0).forEach(r => r());
    await tick(flush);
    expect(screen).toBe(null);
    expect(cleaned).toContain("outer");
    dispose();
    flush();
  });

  it("a guess confirmed by the same value ends without preparing its landing forever", async () => {
    const [k0, setK] = createSignal(0),
      [guessK, setGuessK] = createOptimistic<number | null>(null);
    const k = () => guessK() ?? k0();
    const answers: (() => void)[] = [];
    let screen: any = null,
      runs = 0;
    const dispose = createRoot(dispose => {
      createRenderEffect(
        () => {
          if (++runs > 50) throw new Error("the landing never settles");
          const o: any = { key: k(), answer: undefined };
          const inner = createMemo(() => {
            const i: any = {};
            const a = createMemo(() => new Promise<number>(r => answers.push(() => r(1))));
            createRenderEffect(a, v => void (i.answer = v));
            return i;
          });
          createRenderEffect(inner, i => void (o.inner = i));
          return o;
        },
        o => void (screen = o)
      );
      return dispose;
    });
    flush();
    const answer = async () => {
      for (const a of answers.splice(0)) a();
      await tick(flush);
    };
    await answer();
    expect(screen.key).toBe(0);
    const end = guess(() => setGuessK(1));
    setK(1);
    flush();
    await end();
    for (let i = 0; i < 6 && answers.length; i++) await answer();
    expect(answers).toHaveLength(0);
    expect(screen.key).toBe(1);
    expect(screen.inner.answer).toBe(1);
    dispose();
    flush();
  });
});
