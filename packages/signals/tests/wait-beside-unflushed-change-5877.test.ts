import { afterEach, expect, it } from "vitest";
import {
  action,
  createErrorBoundary,
  createMemo,
  createOptimistic,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  refresh,
  resolve,
  until
} from "../src/index.js";

const tick = async () => {
  for (let i = 0; i < 8; i++) await Promise.resolve();
  flush();
};

const waits = {
  resolve: (x: () => unknown) => resolve(x),
  until: (x: () => unknown, options?: object) => until(x, options)
};
const names = ["resolve", "until"] as const;

let dispose: () => void;
afterEach(() => dispose());

/** An async memo on screen, answered once. `land` answers what is out. */
async function setup() {
  const asked: number[] = [];
  let gates: Array<{ id: number; land: (v: number) => void; fail: (e: unknown) => void }> = [];
  let x!: () => number;
  let id!: () => number;
  let setId!: (v: number) => void;
  dispose = createRoot(d => {
    [id, setId] = createSignal(1);
    x = createMemo(() => {
      const v = id();
      asked.push(v);
      return new Promise<number>((land, fail) => gates.push({ id: v, land, fail }));
    });
    createRenderEffect(
      createErrorBoundary(x, () => "error"),
      () => {}
    );
    return d;
  });
  const land = async (round: number) => {
    for (const g of gates.splice(0)) g.land(g.id * 10 + round);
    await tick();
  };
  flush();
  await land(0);
  expect(asked.splice(0)).toEqual([1]);
  return { asked, gates, id, x, setId, land };
}

const places = {
  "inside an action": (body: () => Promise<unknown>) =>
    void action(function* () {
      yield body().catch(() => {});
    })(),
  "outside an action": (body: () => Promise<unknown>) => void body().catch(() => {})
};

// #5880: the wait reads after the flush that carries the write (F-10).
for (const [place, run] of Object.entries(places))
  for (const name of names) {
    it(`a write then ${name} asks only the new question, ${place}`, async () => {
      const { asked, x, setId, land } = await setup();
      let got: unknown = "waiting";
      run(() => {
        setId(2);
        return waits[name](x).then(v => (got = v));
      });
      await tick();
      expect([asked, got]).toEqual([[2], "waiting"]);
      await land(1);
      expect([asked, got]).toEqual([[2], 21]);
    });

    it(`a write taken back before ${name} asks nothing, ${place}`, async () => {
      const { asked, x, setId } = await setup();
      let got: unknown = "waiting";
      run(() => {
        setId(2);
        setId(1);
        return waits[name](x).then(v => (got = v));
      });
      await tick();
      expect([asked, got]).toEqual([[], 10]);
    });
  }

for (const name of names) {
  // #5877: the re-ask is the action's hold's, and so is the wait (D-31).
  it(`refresh then ${name} in one action gives the new answer`, async () => {
    const { asked, x, land } = await setup();
    let got: unknown = "waiting";
    action(function* () {
      refresh(x as any);
      got = yield waits[name](x);
    })();
    await tick();
    expect(got).toBe("waiting");
    await land(1);
    expect([asked, got]).toEqual([[1], 11]);
  });

  it(`refresh then ${name} in one action throws the new error`, async () => {
    const { gates, x } = await setup();
    let got: unknown = "waiting";
    action(function* () {
      refresh(x as any);
      try {
        yield waits[name](x);
      } catch (e) {
        got = e;
      }
    })();
    await tick();
    gates.shift()!.fail("no");
    await tick();
    expect(got).toBe("no");
  });

  it(`a write then ${name} of the signal itself in one action gives the written value`, async () => {
    const { id, setId } = await setup();
    let got: unknown;
    action(function* () {
      setId(2);
      got = yield waits[name](id);
    })();
    await tick();
    expect(got).toBe(2);
  });

  it(`${name} whose owner is disposed before the flush never runs`, async () => {
    const { x, setId } = await setup();
    let reads = 0;
    setId(2);
    createRoot(d => {
      waits[name](() => (reads++, x()));
      d();
    });
    await tick();
    expect(reads).toBe(0);
  });
}

it("with nothing held, resolve after a refresh gives the value on screen and until the new one", async () => {
  const { x, land } = await setup();
  const got: unknown[] = [];
  refresh(x as any);
  resolve(x).then(v => got.push(["resolve", v]));
  until(x).then(v => got.push(["until", v]));
  await tick();
  expect(got).toEqual([["resolve", 10]]);
  await land(1);
  expect(got).toEqual([
    ["resolve", 10],
    ["until", 11]
  ]);
});

it("a guess then resolve in one action gives the guess (D-31)", async () => {
  let setName!: (v: string) => void;
  let name!: () => string;
  let got: unknown;
  dispose = createRoot(d => {
    [name, setName] = createOptimistic("saved");
    createRenderEffect(name, () => {});
    return d;
  });
  flush();
  action(function* () {
    setName("guessed");
    got = yield resolve(name);
  })();
  await tick();
  expect(got).toBe("guessed");
});

it("an abort between the write and its flush rejects until", async () => {
  const { x, setId } = await setup();
  const abort = new AbortController();
  let got: unknown;
  setId(2);
  until(x, { signal: abort.signal }).catch(e => (got = e));
  abort.abort("stop");
  await tick();
  expect(got).toBe("stop");
});
