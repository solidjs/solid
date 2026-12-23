/**
 * #5575: a view of another store shows its rows through that store's. While a
 * guess on the list stands, a source row an accepted write replaced is still
 * the view's row of that key: it shows the write, not the value before it
 * (F-6, D-33).
 */
import { afterEach, describe, expect, test } from "vitest";
import {
  action,
  createOptimisticStore,
  createRenderEffect,
  createRoot,
  createStore,
  flush,
  mapArray
} from "../src/index.js";

type Row = { id: number; who: string };
const tick = async () => {
  for (let i = 0; i < 6; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

let dispose: (() => void) | undefined;
afterEach(() => {
  dispose?.();
  dispose = undefined;
});

function setup(write: (rows: Row[]) => Row[], guess: (rows: Row[]) => Row[] | void, id = 1) {
  const waits: Record<string, () => void> = {};
  const ask = (k: string) => new Promise<void>(r => (waits[k] = r));
  const seen = { read: "", rows: "" };
  let assign!: () => unknown;
  let other!: () => unknown;
  createRoot(d => {
    dispose = d;
    const [truth, setTruth] = createStore<Row[]>([
      { id: 1, who: "-" },
      { id: 2, who: "-" }
    ]);
    const [view, setView] = createOptimisticStore<Row[]>(() => truth, [], { key: "id" });
    createRenderEffect(
      () => view.map(x => `${x.id}:${x.who}`).join(" "),
      v => void (seen.read = v)
    );
    const rows = mapArray(
      () => view,
      x => () => `${x.id}:${x.who}`
    );
    createRenderEffect(
      () =>
        rows()
          .map(r => r())
          .join(" "),
      v => void (seen.rows = v)
    );
    assign = action(function* () {
      setView(d => {
        d.find(x => x.id === id)!.who = "ann";
      });
      yield ask("assign");
      setTruth(write);
    });
    other = action(function* () {
      setView(guess);
      yield ask("other");
    });
  });
  return { assign, other, settle: (k: string) => (waits[k](), tick()), seen };
}

const both = (s: string) => ({ read: s, rows: s });
const named = (rows: Row[]) => rows.map(x => (x.id === 1 ? { ...x, who: "ann" } : x));

describe("#5575: a source row replaced under another action's list guess", () => {
  test("shows the accepted write beside a removal guess", async () => {
    const s = setup(named, rows => rows.filter(x => x.id !== 2));
    await tick();
    s.assign();
    await tick();
    s.other();
    await tick();
    expect(s.seen).toEqual(both("1:ann"));
    await s.settle("assign");
    expect(s.seen).toEqual(both("1:ann"));
    await s.settle("other");
    expect(s.seen).toEqual(both("1:ann 2:-"));
  });

  test("shows it beside an added row, with the value the server chose", async () => {
    const s = setup(
      rows => rows.map(x => ({ ...x, who: x.id === 1 ? "Ann" : x.who })),
      rows => void rows.push({ id: 3, who: "new" })
    );
    await tick();
    s.assign();
    await tick();
    s.other();
    await tick();
    expect(s.seen).toEqual(both("1:ann 2:- 3:new"));
    await s.settle("assign");
    expect(s.seen).toEqual(both("1:Ann 2:- 3:new"));
    await s.settle("other");
    expect(s.seen).toEqual(both("1:Ann 2:-"));
  });

  test("finds the row by key when the write also moved it", async () => {
    const s = setup(
      rows => [{ ...rows[1] }, { ...rows[0], who: "ann" }],
      rows => void rows.push({ id: 3, who: "new" })
    );
    await tick();
    s.assign();
    await tick();
    s.other();
    await tick();
    await s.settle("assign");
    expect(s.seen).toEqual(both("1:ann 2:- 3:new"));
    await s.settle("other");
    expect(s.seen).toEqual(both("2:- 1:ann"));
  });

  test("finds the row when the source list shrank past where it was", async () => {
    const s = setup(
      rows => [{ ...rows[1], who: "ann" }],
      rows => void rows.push({ id: 3, who: "new" }),
      2
    );
    await tick();
    s.assign();
    await tick();
    s.other();
    await tick();
    expect(s.seen).toEqual(both("1:- 2:ann 3:new"));
    await s.settle("assign");
    expect(s.seen).toEqual(both("1:- 2:ann 3:new"));
    await s.settle("other");
    expect(s.seen).toEqual(both("2:ann"));
  });

  test("a row the write dropped keeps what it showed until the guess ends", async () => {
    const s = setup(
      rows => [{ ...rows[0], who: "ann" }],
      rows => void rows.push({ id: 3, who: "new" })
    );
    await tick();
    s.assign();
    await tick();
    s.other();
    await tick();
    await s.settle("assign");
    expect(s.seen).toEqual(both("1:ann 2:- 3:new"));
    await s.settle("other");
    expect(s.seen).toEqual(both("1:ann"));
  });
});
