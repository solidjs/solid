import { expect, it } from "vitest";
import {
  action,
  createErrorBoundary,
  createLoadingBoundary,
  createOptimistic,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  isPending
} from "../src/index.js";

const net = () => {
  const open: { key: string; res: (v: unknown) => void; rej: (e: Error) => void }[] = [];
  const tick = async () => {
    for (let i = 0; i < 4; i++) {
      await new Promise(r => setTimeout(r, 0));
      flush();
    }
  };
  return {
    open,
    tick,
    ask: (key: string) => new Promise<any>((res, rej) => open.push({ key, res, rej })),
    land: async (key: string, v: unknown) => {
      const i = open.findIndex(f => f.key === key);
      if (i === -1) throw new Error(`no open request for ${key}`);
      const [f] = open.splice(i, 1);
      v instanceof Error ? f.rej(v) : f.res(v);
      await tick();
    }
  };
};

it("a chained guess settles when a write reaches both guesses", async () => {
  const { open, tick, ask, land } = net();
  let setS!: (v: number) => void, save!: () => void, shown: unknown;
  createRoot(() => {
    const [s, ss] = createSignal(0);
    const [a, setA] = createOptimistic<any>(() => ask("a:" + s()));
    const [b, setB] = createOptimistic<any>(() => ask("b:" + s() + ":" + a()));
    setS = ss;
    save = action(function* () {
      setB(520);
      setA(521);
      yield ask("save");
    });
    const view = createLoadingBoundary(
      () => createRenderEffect(b, v => void (shown = v)),
      () => "loading"
    );
    createRenderEffect(view, () => {});
  });
  flush();
  await tick();
  await land("a:0", 2);
  await land("b:0:2", 1);
  save();
  flush();
  await tick();
  expect(shown).toBe(520);
  setS(1);
  flush();
  expect(shown).toBe(520);
  while (open.length) await land(open[0].key, open[0].key);
  expect(shown).toBe("b:1:a:1");
});

it("a guess on a held input and one on its held answer settle together", async () => {
  const { open, tick, ask, land } = net();
  let setS!: (v: number) => void, save!: () => void, shown: unknown, pending: unknown;
  createRoot(() => {
    const [s, ss] = createSignal(0);
    const [q, setQ] = createOptimistic(() => s());
    const [a, setA] = createOptimistic<any>(() => ask("a:" + q()));
    setS = ss;
    save = action(function* () {
      setQ(530);
      setA(531);
      yield ask("save");
    });
    const view = createLoadingBoundary(
      () => {
        createRenderEffect(
          () => isPending(a),
          v => void (pending = v)
        );
        createRenderEffect(a, v => void (shown = v));
      },
      () => "loading"
    );
    createRenderEffect(view, () => {});
  });
  flush();
  await tick();
  await land("a:0", 11);
  setS(4);
  flush();
  await tick();
  save();
  flush();
  expect([pending, shown]).toEqual([true, 531]);
  while (open.length) await land(open[0].key, open[0].key);
  expect([pending, shown]).toEqual([false, "a:4"]);
});

it("the later of two overlapping saves gives its guesses back", async () => {
  const { open, tick, ask, land } = net();
  let save!: (a: number, b: number, id: number) => void, shown: unknown;
  createRoot(() => {
    const [a, setA] = createOptimistic<any>(() => ask("a"));
    const [b, setB] = createOptimistic<any>(() => ask("b:" + a()));
    save = action(function* (x: number, y: number, id: number) {
      setA(x);
      setB(y);
      yield ask("save:" + id);
    });
    const view = createLoadingBoundary(
      () => createRenderEffect(b, v => void (shown = v)),
      () => "loading"
    );
    createRenderEffect(view, () => {});
  });
  flush();
  await tick();
  await land("a", 2);
  await land("b:2", 3);
  save(510, 511, 1);
  flush();
  await tick();
  await land("b:510", 4);
  save(530, 531, 2);
  flush();
  await tick();
  expect(shown).toBe(531);
  await land("save:1", 1);
  await land("b:2", 5);
  await land("save:2", 1);
  while (open.length) await land(open[0].key, open[0].key);
  expect(shown).toBe("b:2");
});

it("an error from a guessed input's request clears after the next save", async () => {
  const { open, tick, ask, land } = net();
  let save!: (q: number, a: number, id: number) => void, screen: unknown, text: unknown;
  createRoot(() => {
    const [q, setQ] = createOptimistic(0);
    const [a, setA] = createOptimistic<any>(() => ask("a:" + q()));
    save = action(function* (x: number, y: number, id: number) {
      setQ(x);
      setA(y);
      yield ask("save:" + id);
    });
    const view = createErrorBoundary(
      () =>
        createLoadingBoundary(
          () => {
            createRenderEffect(a, v => void (text = v));
            return "content";
          },
          () => "loading"
        ),
      () => "failed"
    );
    createRenderEffect(view, v => void (screen = v));
  });
  flush();
  await tick();
  await land("a:0", 11);
  save(510, 511, 1);
  flush();
  await tick();
  await land("a:510", new Error("boom"));
  expect(screen).toBe("failed");
  await land("save:1", 1);
  save(520, 521, 2);
  flush();
  await tick();
  await land("a:0", 12);
  await land("save:2", 1);
  while (open.length) await land(open[0].key, open[0].key);
  expect([screen, text]).toEqual(["content", "a:0"]);
});

it("a chained guess stays up when its re-run answers without the other guess", async () => {
  const { open, tick, ask, land } = net();
  let setS!: (v: number) => void, save!: () => void, shown: unknown;
  createRoot(() => {
    const [s, ss] = createSignal(0);
    const [a, setA] = createOptimistic<any>(() => ask("a:" + s()));
    const [b, setB] = createOptimistic<any>(() => (s() ? ask("b:" + s() + ":" + a()) : 1));
    setS = ss;
    save = action(function* () {
      setB(520);
      setA(521);
      yield ask("save");
    });
    const view = createLoadingBoundary(
      () => createRenderEffect(b, v => void (shown = v)),
      () => "loading"
    );
    createRenderEffect(view, () => {});
  });
  flush();
  await tick();
  await land("a:0", 2);
  save();
  flush();
  await tick();
  expect(shown).toBe(520);
  setS(1);
  flush();
  expect(shown).toBe(520);
  await land("a:1", "a:1");
  expect(shown).toBe(520);
  while (open.length) await land(open[0].key, open[0].key);
  expect(shown).toBe("b:1:a:1");
});
