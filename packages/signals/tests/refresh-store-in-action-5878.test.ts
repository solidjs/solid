import { expect, it } from "vitest";
import {
  action,
  createRenderEffect,
  createRoot,
  createStore,
  flush,
  latest,
  refresh,
  resolve,
  untrack
} from "../src/index.js";

const tick = async () => {
  for (let i = 0; i < 8; i++) await Promise.resolve();
  flush();
};

// #5878: what a refresh in an action lands is staged until the action commits.
it("after `yield refresh(store)` in an action, a plain read sees the screen and `latest` the landing", async () => {
  const gates: Array<(v: any[]) => void> = [];
  let rows!: any[];
  const dispose = createRoot(d => {
    [rows] = createStore<any[]>(() => new Promise<any[]>(r => gates.push(r)), [], { key: "id" });
    createRenderEffect(
      () => rows.map(r => r.title).join(),
      () => {}
    );
    return d;
  });
  flush();
  gates.shift()!([{ id: 1, title: "old" }]);
  await tick();

  let read: string[] = [];
  const done = action(function* (): any {
    yield refresh(rows as any);
    read = [
      untrack(() => rows[0].title),
      latest(() => rows[0].title),
      yield resolve(() => rows[0].title)
    ];
  })();
  await tick();
  gates.shift()!([{ id: 1, title: "new" }]);
  await tick();
  await done;
  await tick();
  expect(read).toEqual(["old", "new", "new"]);
  expect(untrack(() => rows[0].title)).toBe("new");
  dispose();
});
