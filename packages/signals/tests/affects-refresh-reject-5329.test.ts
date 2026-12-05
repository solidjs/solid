import { expect, test } from "vitest";
import {
  action,
  affects,
  createMemo,
  createRenderEffect,
  createRoot,
  flush,
  isPending,
  refresh
} from "../src/index.js";

const wait = (ms = 0) => new Promise(r => setTimeout(r, ms));

// #5329: a declared reload (`affects` + `refresh`) whose re-ask rejects must
// end pending. The mark's release re-ran the refresh waiter, whose re-read of
// the just-errored node retried it: a third, never-answered fetch.
test("a rejected declared reload does not strand isPending (#5329)", async () => {
  let runs = 0,
    fail!: (e: any) => void;
  const shown: boolean[] = [];
  let user!: () => string;
  createRoot(() => {
    user = createMemo(() =>
      ++runs === 1 ? Promise.resolve("v1") : new Promise<string>((_, reject) => (fail = reject))
    );
    createRenderEffect(
      () => isPending(user),
      v => void shown.push(v)
    );
  });
  flush();
  await wait();
  flush();
  const reload = action(function* () {
    affects(user);
    const done = refresh(user);
    done.catch(() => {});
  });
  await reload();
  await wait();
  flush();
  expect(isPending(user)).toBe(true);
  fail(new Error("reload failed"));
  await wait(20);
  flush();
  expect(runs).toBe(2);
  expect(isPending(user)).toBe(false);
  expect(shown[0]).toBe(false);
  expect(shown).toContain(true);
  expect(shown[shown.length - 1]).toBe(false);
  expect(() => user()).toThrow("reload failed");
});
