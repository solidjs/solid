import { afterEach, describe, expect, test } from "vitest";
import {
  action,
  createMemo,
  createOptimisticStore,
  createRenderEffect,
  createRoot,
  createStore,
  flush
} from "../src/index.js";

afterEach(() => flush());

const tick = async () => {
  for (let i = 0; i < 6; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

/** Two actions guess fields of one nested object; each then replaces it. */
function setup(readIssue: "direct" | "through a memo") {
  const waits: Record<string, () => void> = {};
  const seen: Record<string, unknown> = {};
  let runs = 0;
  let edit!: (id: string, patch: object) => Promise<unknown>;
  // Stops the test instead of hanging it.
  const count = <T>(v: T): T => {
    if (++runs > 200) throw new Error("the render effects never settle");
    return v;
  };
  const dispose = createRoot(d => {
    const [truth, setTruth] = createStore({ issue: { title: "Old", body: "b", tag: "t" } });
    const [view, setView] = createOptimisticStore(() => truth, {} as any);
    const memo = createMemo(() => view.issue);
    const issue = readIssue === "direct" ? () => view.issue : memo;
    for (const field of ["title", "body", "tag"])
      createRenderEffect(
        () => count(issue()?.[field]),
        v => {
          seen[field] = v;
        }
      );
    edit = action(function* (id: string, patch: object) {
      setView((s: any) => {
        Object.assign(s.issue, patch);
      });
      yield new Promise<void>(r => (waits[id] = r));
      setTruth(s => {
        s.issue = { ...s.issue, ...patch };
      });
    });
    return d;
  });
  return { seen, waits, edit, dispose, runs: () => runs };
}

describe("overlapping guesses over a chained store's nested object (#5574)", () => {
  for (const read of ["direct", "through a memo"] as const) {
    test(`the same field, read ${read}: its readers settle`, async () => {
      const t = setup(read);
      await tick();
      void t.edit("A", { title: "A" });
      await tick();
      void t.edit("B", { title: "B" });
      await tick();
      expect(t.seen).toEqual({ title: "B", body: "b", tag: "t" });

      // A's answer is held beneath B's guess: one reader sees the screen's
      // object, another the held one.
      t.waits.A();
      await tick();
      expect(t.seen).toEqual({ title: "B", body: "b", tag: "t" });
      t.waits.B();
      await tick();
      expect(t.seen).toEqual({ title: "B", body: "b", tag: "t" });
      expect(t.runs()).toBeLessThan(30);
      t.dispose();
    });

    test(`the whole object then one field, read ${read}`, async () => {
      const t = setup(read);
      await tick();
      void t.edit("A", { title: "A", body: "bA", tag: "tA" });
      await tick();
      void t.edit("B", { title: "B" });
      await tick();
      t.waits.A();
      await tick();
      expect(t.seen).toEqual({ title: "B", body: "bA", tag: "tA" });
      t.waits.B();
      await tick();
      expect(t.seen).toEqual({ title: "B", body: "bA", tag: "tA" });
      expect(t.runs()).toBeLessThan(30);
      t.dispose();
    });
  }
});
