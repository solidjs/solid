import { describe, expect, it } from "vitest";
import { createRenderEffect, createRoot, createStore, flush, reconcile } from "../../src/index.js";

function mounted<T extends object>(init: T, read: (s: T) => unknown) {
  let store!: T;
  let set!: (fn: (s: T) => void) => void;
  const seen: unknown[] = [];
  createRoot(() => {
    [store, set] = createStore(init) as any;
    createRenderEffect(
      () => read(store),
      v => void seen.push(v)
    );
  });
  flush();
  return { store, set, seen };
}

describe("reconcile reads the old row's own keys only", () => {
  it("adds a key the old row only inherits, even with the inherited value", () => {
    const { store, set } = mounted({ row: { id: 1, a: 1 } as any }, s => s.row.a);
    set(s => reconcile({ id: 1, a: 1, toString: Object.prototype.toString }, "id")(s.row));
    flush();
    expect(Object.keys(store.row)).toEqual(["id", "a", "toString"]);
    expect(Object.prototype.hasOwnProperty.call(store.row, "toString")).toBe(true);
  });

  it("compares a reordered row's keys by name, not by position", () => {
    const { store, set, seen } = mounted({ row: { id: 1, a: 1, b: 2 } }, s => [s.row.a, s.row.b]);
    set(s => reconcile({ id: 1, b: 2, a: 1 }, "id")(s.row));
    flush();
    expect(seen).toEqual([[1, 2]]);
    set(s => reconcile({ id: 1, b: 3, a: 1 }, "id")(s.row));
    flush();
    expect(seen).toEqual([
      [1, 2],
      [1, 3]
    ]);
    expect(store.row.b).toBe(3);
  });

  it("keeps fresh clones of unchanged rows silent", () => {
    const rows = () => [
      { id: 1, label: "a", tags: [{ t: "x" }] },
      { id: 2, label: "b", tags: [{ t: "y" }] }
    ];
    let runs = 0;
    const { store, set } = mounted({ rows: rows() }, s => {
      runs++;
      return s.rows.map(r => r.label + r.tags[0].t).join();
    });
    set(s => reconcile(rows(), "id")(s.rows));
    flush();
    expect(runs).toBe(1);
    const next = rows();
    next[1].tags[0].t = "z";
    set(s => reconcile(next, "id")(s.rows));
    flush();
    expect(runs).toBe(2);
    expect(store.rows[1].tags[0].t).toBe("z");
  });
});
