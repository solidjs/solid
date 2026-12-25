/**
 * Rule test (INTERNALS-STORE-STATE.md RUL-12 / recon-snap R37 gap) — a shared
 * object reachable through two paths of the same store is ONE logical node:
 * a write through path A must be visible through path B on reads, snapshot,
 * and subscriptions. Under CoW this is the multi-parent (DAG) privatization
 * case: path-copying walks one ancestor chain, so correctness requires
 * per-object registration resolution during traversal, not blind raw-pointer
 * following.
 */
import { describe, expect, it } from "vitest";
import {
  createEffect,
  createRoot,
  createStore,
  flush,
  markRaw,
  snapshot
} from "../../src/index.js";

describe("shared child reachable via two parents", () => {
  it("write through path A is visible through path B: reads, snapshot, subscription", () => {
    const shared = { count: 1 };
    const [s, setS] = createStore({ a: { child: shared }, b: { child: shared } });
    const seen: number[] = [];
    createRoot(() => {
      createEffect(
        () => s.b.child.count,
        v => {
          seen.push(v);
        }
      );
    });
    flush();
    expect(seen).toEqual([1]);

    // Same logical node through both paths.
    expect(s.a.child).toBe(s.b.child);

    setS(d => {
      d.a.child.count = 2;
    });
    flush();

    // Path-B read, subscription, and snapshot all see the path-A write.
    expect(s.b.child.count).toBe(2);
    expect(seen).toEqual([1, 2]);
    expect(snapshot(s.b).child.count).toBe(2);
    expect(snapshot(s).b.child.count).toBe(2);

    // Snapshot coherence: the shared child is one object in the copy too.
    const snap = snapshot(s);
    expect(snap.a.child).toBe(snap.b.child);

    // Source object was never mutated.
    expect(shared.count).toBe(1);
  });

  it("cycle through two paths stays coherent after a write (reads)", () => {
    const node: any = { name: "n", self: null };
    node.self = node;
    const [s, setS] = createStore({ root: node });
    expect(s.root.self).toBe(s.root);

    setS(d => {
      d.root.name = "renamed";
    });
    flush();

    expect(s.root.self.name).toBe("renamed");
    const snap = snapshot(s.root);
    expect(snap.name).toBe("renamed");
    expect(snap.self.name).toBe("renamed");
    expect(node.name).toBe("n");
  });

  // FINDING-3 (docs/rules-mining/FINDINGS.md): failed on the legacy store — the
  // copy routine registered copies AFTER descending, breaking cycle identity
  // for written cyclic objects. FIXED by the rewrite's snapshot walk (owned
  // copies register before descent); flipped to plain `it` 2026-08-18.
  it("snapshot preserves cycle identity on a written cyclic object", () => {
    const node: any = { name: "n", self: null };
    node.self = node;
    const [s, setS] = createStore({ root: node });

    setS(d => {
      d.root.name = "renamed";
    });
    flush();

    const snap = snapshot(s.root);
    expect(snap.self).toBe(snap);
  });
  it("snapshot preserves a child's back-reference through an unwritten parent", () => {
    type Parent = { child: { count: number; parent?: Parent }; untouched: { label: string } };
    const raw: Parent = { child: { count: 1 }, untouched: { label: "unchanged" } };
    raw.child.parent = raw;
    const [s, setS] = createStore(raw);

    expect(snapshot(s)).toBe(raw);
    setS(d => {
      d.child.count = 2;
    });
    flush();

    const snap = snapshot(s);
    expect(snap.child.count).toBe(2);
    expect(snap.child.parent).toBe(snap);
    expect(snap.child.parent!.child.count).toBe(2);
    expect(snap.untouched).toBe(raw.untouched);
    expect(raw.child.count).toBe(1);
    expect(raw.child.parent).toBe(raw);
  });

  it("snapshot keeps an earlier unchanged branch of a copied cycle coherent", () => {
    type Parent = { back: { parent?: Parent }; changed: { count: number } };
    const raw: Parent = { back: {}, changed: { count: 1 } };
    raw.back.parent = raw;
    const [s, setS] = createStore(raw);
    // Register the back-reference before writing the later child.
    expect(s.back.parent).toBe(s);
    expect(snapshot(s)).toBe(raw);
    setS(d => {
      d.changed.count = 2;
    });
    flush();

    const snap = snapshot(s);
    expect(snap.back.parent).toBe(snap);
    expect(snap.back).not.toBe(raw.back);
    expect(snap.changed.count).toBe(2);
    expect(raw.back.parent).toBe(raw);
  });
  it("snapshot preserves cycles through an unwritten array", () => {
    type Row = { count: number; rows?: Row[] };
    const raw: Row[] = [{ count: 1 }];
    raw[0].rows = raw;
    const [s, setS] = createStore(raw);
    expect(snapshot(s)).toBe(raw);
    setS(d => {
      d[0].count = 2;
    });
    flush();

    const snap = snapshot(s);
    expect(snap).toHaveLength(1);
    expect(snap[0].rows).toBe(snap);
    expect(snap[0].count).toBe(2);
    expect(raw[0].count).toBe(1);
  });

  it("snapshot preserves a non-enumerable back-reference on an unwritten object", () => {
    type Parent = { readonly child: { count: number; parent?: Parent } };
    const raw: Parent = { child: { count: 1 } };
    Object.defineProperty(raw, "child", { enumerable: false });
    raw.child.parent = raw;
    const [s, setS] = createStore(raw);
    expect(snapshot(s)).toBe(raw);
    setS(d => {
      d.child.count = 2;
    });
    flush();

    const snap = snapshot(s);
    expect(snap.child.parent).toBe(snap);
    expect(snap.child.count).toBe(2);
    expect(Object.getOwnPropertyDescriptor(snap, "child")!.enumerable).toBe(false);
    expect(raw.child.count).toBe(1);
  });

  it("snapshot copies a doubly linked list whose head was written", () => {
    type Item = { id: number; next: Item | null; prev: Item | null };
    const items: Item[] = [0, 1, 2, 3, 4].map(id => ({ id, next: null, prev: null }));
    items.forEach((item, i) => {
      item.next = items[i + 1] ?? null;
      item.prev = items[i - 1] ?? null;
    });
    const [s, setS] = createStore(items[0]);
    for (let item: Item | null = s; item; item = item.next);
    expect(snapshot(s)).toBe(items[0]);
    setS(d => {
      d.id = 10;
    });
    flush();

    const ids: number[] = [];
    for (let item: Item | null = snapshot(s); item; item = item.next) {
      ids.push(item.id);
      if (item.next) expect(item.next.prev).toBe(item);
    }
    expect(ids).toEqual([10, 1, 2, 3, 4]);
  });

  describe("inside an object never read through the store", () => {
    it("snapshot sees a write to a child shared with it", () => {
      const shared = { count: 1 };
      const raw = { a: { child: shared }, b: { child: shared }, c: { count: 1 } };
      const [s, setS] = createStore(raw);
      setS(d => {
        d.a.child.count = 2;
      });
      flush();

      const snap = snapshot(s);
      expect(snap.b.child.count).toBe(2);
      expect(snap.b.child).toBe(snap.a.child);
      expect(snap.c).toBe(raw.c);
      expect(raw.b.child.count).toBe(1);
    });

    it("snapshot points a sibling's back-reference at the copy", () => {
      type Row = { count: number; list?: { rows: Row[] }; meta: { tag: string } };
      const raw: { rows: Row[] } = { rows: [1, 2].map(count => ({ count, meta: { tag: "t" } })) };
      raw.rows.forEach(row => (row.list = raw));
      const [s, setS] = createStore(raw);
      setS(d => {
        d.rows[0].count = 10;
      });
      flush();

      const snap = snapshot(s);
      expect(snap.rows[1].list).toBe(snap);
      expect(snap.rows[1].count).toBe(2);
      expect(snap.rows[1].meta).toBe(raw.rows[1].meta);
      expect(raw.rows[1].list).toBe(raw);
    });

    it("snapshot unwraps a store it holds", () => {
      const [inner, setInner] = createStore({ count: 1 });
      const [s] = createStore({ a: { inner } });
      setInner(d => {
        d.count = 2;
      });
      flush();

      const snap = snapshot(s);
      expect(snap.a.inner).not.toBe(inner);
      expect(snap.a.inner).toEqual({ count: 2 });
    });

    it("snapshot copies frozen objects and accessors, and runs no getter", () => {
      const shared = { count: 1 };
      let runs = 0;
      const holder = Object.freeze({
        list: Object.freeze([shared]),
        get total() {
          runs++;
          return 5;
        }
      });
      const [s, setS] = createStore({ shared, holder });
      setS(d => {
        d.shared.count = 2;
      });
      flush();

      const snap = snapshot(s);
      expect(snap.holder.list).toEqual([{ count: 2 }]);
      expect(snap.holder.list[0]).toBe(snap.shared);
      expect(runs).toBe(0);
      expect(snap.holder.total).toBe(5);
    });

    it("snapshot leaves a markRaw value and what it holds alone", () => {
      const shared = { count: 1 };
      const raw = markRaw({ shared });
      const [s, setS] = createStore({ shared, raw });
      setS(d => {
        d.shared.count = 2;
      });
      flush();

      const snap = snapshot(s);
      expect(snap.shared.count).toBe(2);
      expect(snap.raw).toBe(raw);
      expect(snap.raw.shared).toBe(shared);
    });
  });
});
