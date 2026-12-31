import { describe, expect, test } from "vitest";
import {
  action,
  createMemo,
  createOptimisticStore,
  createRenderEffect,
  createRoot,
  createSignal,
  flush
} from "../src/index.js";

const settle = async () => {
  for (let i = 0; i < 4; i++) {
    await new Promise(r => setTimeout(r));
    flush();
  }
};

type Row = { id: number; title: string };

function setup(through: "effect" | "memo", save: Promise<void>[], pick = (r: Row[]) => r) {
  const answer: Record<string, (rows: Row[]) => void> = {};
  let heading = "",
    list = "";
  const [filter, setFilter] = createSignal("open");
  const [rows, setRows] = createOptimisticStore<Row[]>(
    () => {
      const f = filter();
      return new Promise<Row[]>(r => (answer[f] = r));
    },
    [],
    { key: "id" }
  );
  const rename = action(function* (title: string) {
    setRows(r => {
      r[0].title = title;
    });
    yield save.shift()!;
  });
  const dispose = createRoot(d => {
    const titles = () =>
      pick(rows as Row[])
        .map(r => r.title)
        .join();
    const shown = through === "memo" ? createMemo(titles) : titles;
    createRenderEffect(filter, v => void (heading = v));
    createRenderEffect(shown, v => void (list = v));
    return d;
  });
  flush();
  return { answer, setFilter, rename, dispose, screen: () => `${heading}: ${list}` };
}
const gate = () => {
  let open!: () => void;
  return { until: new Promise<void>(r => (open = r)), open };
};
const OPEN = () => [
  { id: 1, title: "A" },
  { id: 2, title: "B" }
];
const CLOSED = () => [
  { id: 1, title: "A" },
  { id: 3, title: "C" }
];

describe.each(["effect", "memo"] as const)(
  "#5798 a field guess while a held filter's list is asked for, rows read by a render %s",
  through => {
    test("the filter waits with the old rows, the guess shows (D-34, F-1)", async () => {
      const save = gate();
      const s = setup(through, [save.until]);
      s.answer.open(OPEN());
      await settle();
      expect(s.screen()).toBe("open: A,B");

      s.setFilter("closed");
      await settle();
      expect(s.screen()).toBe("open: A,B");

      s.rename("A2");
      await settle();
      expect(s.screen()).toBe("open: A2,B");

      s.answer.closed(CLOSED());
      await settle();
      save.open();
      await settle();
      expect(s.screen()).toBe("closed: A,C");
      s.dispose();
    });

    test("the filter still waits when the save ends first", async () => {
      const save = gate();
      const s = setup(through, [save.until]);
      s.answer.open(OPEN());
      await settle();
      s.setFilter("closed");
      await settle();
      s.rename("A2");
      await settle();
      save.open();
      await settle();
      expect(s.screen()).toBe("open: A2,B");
      s.answer.closed(CLOSED());
      await settle();
      expect(s.screen()).toBe("closed: A,C");
      s.dispose();
    });

    test("a second guess keeps the filter waiting", async () => {
      const saves = [gate(), gate()];
      const s = setup(
        through,
        saves.map(g => g.until)
      );
      s.answer.open(OPEN());
      await settle();
      s.setFilter("closed");
      await settle();
      s.rename("A2");
      await settle();
      s.rename("A3");
      await settle();
      expect(s.screen()).toBe("open: A3,B");
      s.answer.closed(CLOSED());
      await settle();
      saves[0].open();
      saves[1].open();
      await settle();
      expect(s.screen()).toBe("closed: A,C");
      s.dispose();
    });

    test("a reader of only another row waits too", async () => {
      const save = gate();
      const s = setup(through, [save.until], r => r.slice(1));
      s.answer.open(OPEN());
      await settle();
      s.setFilter("closed");
      await settle();
      s.rename("A2");
      await settle();
      expect(s.screen()).toBe("open: B");
      s.answer.closed(CLOSED());
      await settle();
      save.open();
      await settle();
      expect(s.screen()).toBe("closed: C");
      s.dispose();
    });
  }
);
