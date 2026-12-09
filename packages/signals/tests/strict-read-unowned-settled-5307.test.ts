import { describe, expect, it } from "vitest";
import { createMemo, createRoot, flush, untrack } from "../src/index.js";

const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

const strict = <T>(fn: () => T) => untrack(fn, "<Page>");

function unownedAsync() {
  let runs = 0;
  const a = createMemo(async () => {
    runs++;
    await wait(5);
    return 2;
  });
  return { a, runs: () => runs };
}

describe("#5307 strict read of a settled unowned async memo", () => {
  it("a first load still throws the dev error", async () => {
    const { a } = unownedAsync();
    expect(() => strict(() => a())).toThrow("[PENDING_ASYNC_UNTRACKED_READ]");
    await wait(20);
    flush();
  });

  it("after settling, each strict read that wakes the memo returns the committed value", async () => {
    const { a, runs } = unownedAsync();
    await wait(20);
    flush();
    expect(strict(() => a())).toBe(2);
    await wait(20);
    flush();
    expect(strict(() => a())).toBe(2);
    expect(runs()).toBe(3);
    await wait(20);
    flush();
  });

  it("a nested plain untrack and a createRoot body read the committed value too", async () => {
    const { a } = unownedAsync();
    await wait(20);
    flush();
    expect(strict(() => untrack(() => a()))).toBe(2);
    await wait(20);
    flush();
    expect(createRoot(() => strict(() => a()))).toBe(2);
    await wait(20);
    flush();
  });

  it("a strict read while the woken flight is still in flight throws, as for an owned refetch", async () => {
    const { a } = unownedAsync();
    await wait(20);
    flush();
    expect(strict(() => a())).toBe(2);
    expect(() => strict(() => a())).toThrow("[PENDING_ASYNC_UNTRACKED_READ]");
    await wait(20);
    flush();
  });

  it("the untrack(fn, false) opt-out still returns the value", async () => {
    const { a } = unownedAsync();
    await wait(20);
    flush();
    expect(strict(() => untrack(() => a(), false))).toBe(2);
    await wait(20);
    flush();
  });

  it("control: an owned lazy memo stays awake after settling and reads its value", async () => {
    let runs = 0;
    let a!: () => number;
    createRoot(() => {
      a = createMemo(
        async () => {
          runs++;
          await wait(5);
          return 2;
        },
        undefined,
        { lazy: true }
      );
    });
    expect(() => strict(() => a())).toThrow("[PENDING_ASYNC_UNTRACKED_READ]");
    await wait(20);
    flush();
    expect(strict(() => a())).toBe(2);
    expect(runs).toBe(1);
    await wait(20);
    flush();
  });

  it("control: an owned memo is not woken and reads its value", async () => {
    let runs = 0;
    let a!: () => number;
    createRoot(() => {
      a = createMemo(async () => {
        runs++;
        await wait(5);
        return 2;
      });
    });
    await wait(20);
    flush();
    expect(strict(() => a())).toBe(2);
    expect(runs).toBe(1);
  });
});
