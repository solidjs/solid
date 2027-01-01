import { expect, test } from "vitest";
import {
  action,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  mapArray,
  onCleanup
} from "../src/index.js";

const wait = () => new Promise(r => setTimeout(r, 5));

test("For row survives held removal undone", async () => {
  const [ids, setIds] = createSignal([1, 2]);
  let created = 0;
  let finish: () => void = () => {};
  const log: string[] = [];
  createRoot(() => {
    const rows = mapArray(ids, id => {
      const row = `row ${id} (instance ${++created})`;
      onCleanup(() => log.push("disposed: " + row));
      return row;
    });
    createRenderEffect(
      () => rows().join(", "),
      text => {
        log.push("screen: " + text);
      }
    );
  });
  flush();

  const remove = action(function* () {
    setIds([1]);
    yield new Promise<void>(r => {
      finish = r;
    });
  });
  remove();
  flush();
  await wait();

  setIds([1, 2]);
  flush();
  await wait();

  finish();
  await wait();
  console.log(log.join("\n"));
  expect(log).toContain("screen: row 1 (instance 1), row 2 (instance 2)");
  expect(log[log.length - 1]).toBe("screen: row 1 (instance 1), row 2 (instance 2)");
  expect(log.filter(l => l.startsWith("disposed"))).toEqual([]);
});
