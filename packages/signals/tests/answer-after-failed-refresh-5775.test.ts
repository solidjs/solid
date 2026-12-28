import { afterEach, expect, test } from "vitest";
import {
  action,
  createErrorBoundary,
  createMemo,
  createOptimistic,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  refresh
} from "../src/index.js";

// While an action is open, a refresh answers and the next one fails. The answer
// that then settles is what the screen shows, even when it equals what was there
// before the action (F-1, D-41).

let dispose = () => {};
afterEach(() => dispose());

const tick = async () => {
  for (let i = 0; i < 4; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

function server() {
  const waits: Record<string, [(v?: any) => void, (e: unknown) => void][]> = {};
  const settle = (i: 0 | 1) => async (k: string, v?: unknown) => {
    for (const w of waits[k].splice(0)) w[i](v as any);
    await tick();
  };
  return {
    ask: (k: string) =>
      new Promise<any>((yes, no) => {
        (waits[k] ??= []).push([yes, no]);
      }),
    land: settle(0),
    fail: settle(1)
  };
}

for (const form of ["the answer", "a memo of it", "a memo of a memo of it"])
  test(`a reader of ${form} shows the last answer`, async () => {
    const { ask, land, fail } = server();
    let save!: () => void, reload!: () => void, seen: unknown;
    createRoot(d => {
      dispose = d;
      const answer = createMemo<number>(() => ask("answer"));
      const [, setSaves] = createSignal(0);
      let read: () => number = answer;
      if (form !== "the answer") read = createMemo(() => answer() * 1);
      if (form === "a memo of a memo of it") {
        const inner = read;
        read = createMemo(() => inner() * 1);
      }
      createRenderEffect(createErrorBoundary(read, () => "failed") as () => unknown, v => {
        seen = v;
      });
      createRenderEffect(read, () => {});
      reload = () => refresh(answer);
      save = action(function* () {
        setSaves(n => n + 1);
        refresh(answer);
        yield ask("save");
        refresh(answer);
      });
    });
    await tick();
    await land("answer", 4);
    expect(seen).toBe(4);
    save();
    await tick();
    await land("answer", 5);
    reload();
    await tick();
    await fail("answer", new Error("offline"));
    expect(seen).toBe(4);
    await land("save");
    await land("answer", 4);
    expect(seen).toBe(4);
  });

for (const how of ["fails", "throws"])
  test(`without a refresh: a later question that ${how}`, async () => {
    const { ask, land, fail } = server();
    let setId!: (id: number) => void, save!: () => void, seen: unknown;
    createRoot(d => {
      dispose = d;
      const [id, set] = createSignal(0);
      setId = set;
      const answer = createMemo<number>(() => {
        if (id() === 3 && how === "throws") throw new Error("not found");
        return ask("answer");
      });
      createRenderEffect(createErrorBoundary(answer, () => "failed") as () => unknown, v => {
        seen = v;
      });
      save = action(function* () {
        set(1);
        yield ask("save");
        set(4);
      });
    });
    await tick();
    await land("answer", 4);
    save();
    setId(2);
    await tick();
    await land("answer", 5);
    setId(3);
    await tick();
    if (how === "fails") await fail("answer", new Error("offline"));
    await land("save");
    await land("answer", 4);
    expect(seen).toBe(4);
  });

test("a removed row does not come back after the server confirmed the removal", async () => {
  const { ask, land, fail } = server();
  let remove!: () => void, reload!: () => void, seen: unknown;
  createRoot(d => {
    dispose = d;
    const answer = createMemo<number[]>(() => ask("list"));
    const [list, setList] = createOptimistic<number[]>(() => answer());
    reload = () => refresh(answer);
    remove = action(function* () {
      setList(l => l.filter(x => x !== 3));
      yield ask("save");
      refresh(answer);
    });
    const text = createMemo(() => list().join());
    createRenderEffect(createErrorBoundary(text, () => "failed") as () => unknown, v => {
      seen = v;
    });
  });
  await tick();
  await land("list", [3, 4]);
  remove();
  await tick();
  reload();
  await tick();
  await land("list", [3, 4]);
  reload();
  await tick();
  await fail("list", new Error("offline"));
  expect(seen).toBe("4");
  await land("save");
  await land("list", [4]);
  expect(seen).toBe("4");
});
