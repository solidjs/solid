import { describe, expect, it } from "vitest";
import { createRoot, createSignal, flush, mapArray, onCleanup } from "../src/index.js";
import { diffLists } from "../src/list-diff.js";

function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One to four edits: remove a run, insert a run, move a run, reverse a run, swap two. */
function edit(list: readonly number[], rand: () => number, fresh: () => number): number[] {
  const next = [...list];
  const at = (n: number) => Math.floor(rand() * n);
  for (let edits = 1 + at(4); edits--; ) {
    const from = at(next.length + 1);
    const count = 1 + at(rand() < 0.3 ? next.length + 1 : 3);
    const kind = at(5);
    if (kind === 0) next.splice(from, count);
    else if (kind === 1) next.splice(from, 0, ...Array.from({ length: count }, fresh));
    else if (kind === 2) next.splice(at(next.length + 1), 0, ...next.splice(from, count));
    else if (kind === 3) next.splice(from, 0, ...next.splice(from, count).reverse());
    else if (next.length) {
      const a = at(next.length);
      const b = at(next.length);
      [next[a], next[b]] = [next[b], next[a]];
    }
  }
  return next;
}

/** What `left` and `fresh` skip must pair up in order, item by item. */
function check(old: readonly any[], list: readonly any[], key?: (item: any) => any) {
  const left: number[] = [];
  const fresh: number[] = [];
  const shifts = new Map<number, number>();
  diffLists(old, list, left, fresh, (i, j) => void shifts.set(i, j), key);
  const kept = [...old.keys()].filter(i => !left.includes(i));
  const filled = [...list.keys()].filter(j => !fresh.includes(j));
  expect(left).toEqual([...new Set(left)].sort((a, b) => a - b));
  expect(fresh).toEqual([...new Set(fresh)].sort((a, b) => a - b));
  const id = key || ((item: any) => item);
  expect(kept.map(i => id(old[i]))).toEqual(filled.map(j => id(list[j])));
  expect([...shifts].sort((a, b) => a[0] - b[0])).toEqual(
    kept.map((i, n) => [i, filled[n]]).filter(([i, j]) => i !== j)
  );
  return { left, fresh };
}

describe("diffLists", () => {
  it("pairs what it keeps in order for random edits, unique and duplicate", () => {
    const rand = random(1);
    for (let round = 0; round < 300; round++) {
      let id = 0;
      const values = round % 3 ? Infinity : 5;
      const fresh = () => (values === 5 ? Math.floor(rand() * 5) : id++);
      let list = Array.from({ length: Math.floor(rand() * 60) }, fresh);
      for (let step = 0; step < 6; step++) {
        const next = edit(list, rand, fresh);
        check(list, next);
        list = next;
      }
    }
  });

  it("matches the ends by key when identities differ", () => {
    const rows = (...ids: number[]) => ids.map(id => ({ id }));
    const key = (item: any) => item.id;
    expect(check(rows(1, 2, 3), rows(1, 2, 3), key)).toEqual({ left: [], fresh: [] });
    expect(check(rows(1, 2, 3, 4), rows(1, 3, 4), key)).toEqual({ left: [1], fresh: [] });
    expect(check(rows(1, 4), rows(1, 2, 3, 4), key)).toEqual({ left: [], fresh: [1, 2] });
  });

  it("keeps undefined items and holes apart from the ends of the lists", () => {
    check([undefined, 1, undefined], [1, undefined]);
    check([1], [undefined, undefined, 1, undefined]);
    check([, 1, , 2], [2, , 1]);
  });

  it("keeps the overlap of a list that slides, however far", () => {
    const n = Array.from({ length: 2000 }, (_, i) => i);
    for (const by of [1, 255, 256, 500, 900]) {
      const { left, fresh } = check(n.slice(0, 1000), n.slice(by, by + 1000));
      expect([by, left.length, fresh.length]).toEqual([by, by, by]);
    }
  });

  it("moves only the rows that moved", () => {
    const n = Array.from({ length: 1000 }, (_, i) => i);
    const swapped = [...n];
    [swapped[1], swapped[998]] = [swapped[998], swapped[1]];
    expect(check(n, swapped)).toEqual({ left: [1, 998], fresh: [1, 998] });
    expect(check(n, [...n.slice(1), 0])).toEqual({ left: [0], fresh: [999] });
    expect(check(n, [999, ...n.slice(0, -1)])).toEqual({ left: [999], fresh: [0] });
    expect(
      check(n, [...n.slice(0, 100), ...n.slice(200), ...n.slice(100, 200)]).fresh
    ).toHaveLength(100);
  });
});

describe("mapArray against a model", () => {
  for (const mode of ["identity", "key", "index"] as const)
    it(`keeps, creates and disposes the right rows (${mode})`, () => {
      const rand = random(7);
      for (let round = 0; round < 60; round++) {
        let id = 0;
        const fresh = () => id++;
        let list = Array.from({ length: Math.floor(rand() * 80) }, fresh);
        const wrap = (ids: number[]) => (mode === "key" ? ids.map(id => ({ id })) : ids) as any[];
        const disposed: number[] = [];
        const row = (item: any, index?: () => number) => {
          const own = mode === "key" ? item().id : item;
          onCleanup(() => disposed.push(own));
          return { own, index };
        };
        const [items, setItems] = createSignal(wrap(list));
        const [rows, dispose] = createRoot(
          (dispose): [() => { own: number; index?: () => number }[], () => void] => {
            const mapped: any =
              mode === "key"
                ? mapArray(items, (item: any) => row(item), { keyed: (item: any) => item.id })
                : mode === "index"
                  ? mapArray(items, (item: any, index: any) => row(item, index))
                  : mapArray(items, (item: any) => row(item));
            mapped();
            return [mapped, dispose];
          }
        );
        let previous = new Map(rows().map(r => [r.own, r]));
        for (let step = 0; step < 6; step++) {
          const next = edit(list, rand, fresh);
          setItems(wrap(next));
          flush();
          const now = rows();
          expect(now.map(r => r.own)).toEqual(next);
          for (const r of now) if (previous.has(r.own)) expect(r).toBe(previous.get(r.own));
          if (mode === "index") expect(now.map(r => r.index!())).toEqual([...next.keys()]);
          const gone = list.filter(id => !next.includes(id));
          expect(disposed.splice(0).sort((a, b) => a - b)).toEqual(gone.sort((a, b) => a - b));
          previous = new Map(now.map(r => [r.own, r]));
          list = next;
        }
        dispose();
      }
    });
});
