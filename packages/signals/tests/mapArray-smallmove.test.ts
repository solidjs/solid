import { describe, expect, it } from "vitest";
import { createRoot, createSignal, flush, mapArray, onCleanup } from "../src/index.js";

/** A few displaced rows in a longer list. `pair` drives the same source through a plain mapper and
 * one with index signals. Mapped values carry a creation sequence number, so equal order means the
 * same owners ended up at the same positions, duplicates included. */

type Item = { id: number };
type Mapped = { item: Item; seq: number };

function rotateF<T>(a: readonly T[]): T[] {
  return [...a.slice(1), a[0]];
}
function rotateB<T>(a: readonly T[]): T[] {
  return [a[a.length - 1], ...a.slice(0, -1)];
}
/** Move `k` evenly spaced rows to new positions (the jfb displace shape). */
function displace<T>(a: readonly T[], k: number): T[] {
  const next = [...a];
  for (let i = 0; i < k; i++) {
    const from = Math.floor(((i + 1) * next.length) / (k + 2));
    const [row] = next.splice(from, 1);
    next.splice((from + 7) % next.length, 0, row);
  }
  return next;
}
const ids = (m: Mapped[]) => m.map(x => x.item.id);
const seqs = (m: Mapped[]) => m.map(x => x.seq);

/** Drive one source through a plain mapper (`fast`) and one with index signals (`oracle`). */
function pair(initial: Item[]) {
  let seq = 0;
  const disposed: { fast: number[]; oracle: number[] } = { fast: [], oracle: [] };
  const mk =
    (side: "fast" | "oracle") =>
    (item: Item): Mapped => {
      const m = { item, seq: seq++ };
      onCleanup(() => disposed[side].push(m.seq));
      return m;
    };
  const [$fast, setFast] = createSignal(initial);
  const [$oracle, setOracle] = createSignal(initial);
  let fast!: () => Mapped[];
  let oracle!: () => Mapped[];
  const dispose = createRoot(d => {
    fast = mapArray($fast, mk("fast"));
    const o = mk("oracle");
    oracle = mapArray($oracle, (item: Item, _index: () => number) => o(item));
    fast();
    oracle();
    return d;
  });
  const set = (next: Item[]) => {
    setFast(next);
    setOracle(next);
    flush();
  };
  /** After a set: mapped ids equal on both sides (correctness), and the
   * ORDER of owners (seq) equals the oracle's (duplicate pairing). */
  const agree = () => {
    expect(ids(fast())).toEqual(ids(oracle()));
    // Owners created on the two sides interleave in seq; compare RELATIVE order.
    const rank = (m: Mapped[]) => {
      const sorted = [...m].map(x => x.seq).sort((a, b) => a - b);
      return m.map(x => sorted.indexOf(x.seq));
    };
    expect(rank(fast())).toEqual(rank(oracle()));
    expect(disposed.fast.length).toBe(disposed.oracle.length);
  };
  return { set, fast, oracle, agree, disposed, dispose };
}

const items = (n: number): Item[] => Array.from({ length: n }, (_, i) => ({ id: i }));

describe("mapArray small moves", () => {
  it("a rotation in a long list agrees with the index mapper", () => {
    const p = pair(items(200));
    const rotated = rotateF(p.oracle().map(m => m.item));
    p.set(rotated);
    p.agree();
    expect(ids(p.fast())).toEqual(rotated.map(i => i.id));
    p.dispose();
  });

  it("changed windows of 65 and 66 rows agree", () => {
    for (const window of [66, 65]) {
      // Prefix of 100 unchanged rows, then a rotation of exactly `window`
      // rows.
      const src = items(100 + window);
      const p = pair(src);
      const head = src.slice(0, 100);
      const tail = src.slice(100);
      p.set([...head, ...rotateF(tail)]);
      p.agree();
      p.dispose();
    }
  });

  it("blocks of 32 and 33 displaced rows agree", () => {
    for (const k of [32, 33]) {
      const src = items(400);
      const p = pair(src);
      // Move the first k rows to the END as a block: k displaced identities.
      const next = [...src.slice(k), ...src.slice(0, k)];
      p.set(next);
      p.agree();
      expect(ids(p.fast())).toEqual(next.map(i => i.id));
      p.dispose();
    }
  });
});

describe("mapArray small moves — semantics", () => {
  it("rotate forward / backward: mapped owners move with their items, nothing re-created", () => {
    const p = pair(items(300));
    const created = () => p.fast().length + p.disposed.fast.length;
    const c0 = created();
    for (const op of [rotateF, rotateB, rotateF, rotateF]) {
      p.set(op(p.oracle().map(m => m.item)));
      p.agree();
    }
    expect(created()).toBe(c0);
    expect(p.disposed.fast).toEqual([]);
    p.dispose();
  });

  it("scattered displacements k = 3..8 agree with the index mapper", () => {
    const p = pair(items(500));
    for (let k = 3; k <= 8; k++) {
      p.set(
        displace(
          p.oracle().map(m => m.item),
          k
        )
      );
      p.agree();
    }
    p.dispose();
  });

  it("swapping two far rows (jfb swap rows) agrees", () => {
    const p = pair(items(1000));
    const src = p.oracle().map(m => m.item);
    const next = [...src];
    [next[1], next[998]] = [next[998], next[1]];
    p.set(next);
    p.agree();
    p.dispose();
  });

  it("shrink: displaced rows that leave are disposed, the same ones the index mapper disposes", () => {
    const p = pair(items(300));
    const src = p.oracle().map(m => m.item);
    // Drop 5 rows from the middle and rotate the rest by one: a non-growing move with leavers.
    const kept = src.filter((_, i) => i < 100 || i >= 105);
    p.set(rotateF(kept));
    p.agree();
    expect(p.disposed.fast.length).toBe(5);
    p.dispose();
  });

  it("a rotation that also grows the list agrees", () => {
    const p = pair(items(200));
    const src = p.oracle().map(m => m.item);
    p.set([...rotateF(src), { id: 9999 }]);
    p.agree();
    p.dispose();
  });

  it("replacement inside the window: fresh row created, old disposed", () => {
    const p = pair(items(200));
    const src = p.oracle().map(m => m.item);
    const next = [...src];
    next[100] = { id: 424242 };
    p.set(next);
    p.agree();
    expect(p.disposed.fast.length).toBe(1);
    p.dispose();
  });

  it("full replace disposes every row", () => {
    const p = pair(items(1000));
    p.set(items(1000)); // all new objects
    p.agree();
    expect(p.disposed.fast.length).toBe(1000);
    p.dispose();
  });
});

describe("mapArray small moves — duplicate identities", () => {
  it("a displaced identity that also occurs in an aligned run agrees", () => {
    // In a long list: old [A,B,A,C] → new [B,A,C,A].
    const A = { id: 1 },
      B = { id: 2 },
      C = { id: 3 };
    const filler = items(100).map(i => ({ id: 1000 + i.id }));
    const src = [A, B, A, C, ...filler];
    const p = pair(src);
    p.set([B, A, C, A, ...rotateF(filler)]);
    p.agree();
    p.dispose();
  });

  it("a displaced identity that also occurs in the common prefix agrees", () => {
    const A = { id: 1 };
    const head = items(100).map(i => ({ id: 1000 + i.id }));
    const tail = items(100).map(i => ({ id: 2000 + i.id }));
    const p = pair([A, ...head, A, ...tail]);
    p.set([A, ...head, ...tail, A]);
    p.agree();
    p.dispose();
  });

  it("a displaced undefined beside a hole pairs as the index mapper does", () => {
    const filler = items(100).map(i => ({ id: 1000 + i.id }));
    // eslint-disable-next-line no-sparse-arrays
    const [list, setList] = createSignal<any[]>([undefined, 1, , 2, ...filler]);
    let f = 0,
      o = 0;
    let fast!: () => number[];
    let oracle!: () => number[];
    const dispose = createRoot(d => {
      fast = mapArray(list, () => f++);
      oracle = mapArray(list, (_item: any, _index: () => number) => o++);
      fast();
      oracle();
      return d;
    });
    setList([1, undefined, 2, undefined, ...rotateF(filler)]);
    flush();
    expect(fast().slice(0, 4)).toEqual(oracle().slice(0, 4));
    dispose();
  });

  it("duplicates only among DISPLACED rows agree", () => {
    const A = { id: 1 };
    const filler = items(200).map(i => ({ id: 1000 + i.id }));
    // Two A's at the front move together to the back.
    const src = [A, A, ...filler];
    const p = pair(src);
    p.set([...filler, A, A]);
    p.agree();
    p.dispose();
  });

  it("duplicate removal disposes the same occurrence the index mapper does", () => {
    const A = { id: 1 };
    const filler = items(200).map(i => ({ id: 1000 + i.id }));
    const src = [A, ...filler.slice(0, 100), A, ...filler.slice(100)];
    const p = pair(src);
    // Drop the second A and rotate the tail: a shrink involving a duplicate.
    p.set([A, ...filler.slice(0, 100), ...rotateF(filler.slice(100))]);
    p.agree();
    expect(p.disposed.fast.length).toBe(1);
    p.dispose();
  });

  it("random duplicate-heavy reorders: 200 rounds agree with the index mapper", () => {
    let s = 12345;
    const rnd = (n: number) => (s = (s * 1103515245 + 12345) >>> 0) % n;
    const base = items(120); // 120 identities, some used twice → duplicates everywhere
    const p = pair([...base, ...base.slice(0, 30)]);
    for (let round = 0; round < 200; round++) {
      const cur = p.oracle().map(m => m.item);
      const next = [...cur];
      const moves = 1 + rnd(6);
      for (let m = 0; m < moves; m++) {
        const from = rnd(next.length);
        const [row] = next.splice(from, 1);
        next.splice(rnd(next.length), 0, row);
      }
      if (rnd(4) === 0) next.splice(rnd(next.length), 1); // occasional shrink
      p.set(next);
      p.agree();
    }
    p.dispose();
  });
});
