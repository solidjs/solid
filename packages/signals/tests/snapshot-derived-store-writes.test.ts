/**
 * snapshot() and deep() return what a read shows when a derived store reads
 * another store: a write made through the derived store lands on its own view
 * of that store (CS-R3, CS-R4), and the copy must take it from there.
 */
import { createEffect, createRoot, createStore, deep, flush, snapshot } from "../src/index.js";

const plain = (v: any) => JSON.parse(JSON.stringify(v));

/** A snapshot is taken before the read it is compared with: a read may set up
 * views that a snapshot alone would miss. */
function expectSame(store: any, expected: any) {
  expect(plain(snapshot(store))).toEqual(expected);
  expect(plain(store)).toEqual(expected);
  expect(plain(deep(store))).toEqual(expected);
}

it("takes a write to a store held in the initial value", () => {
  const [inner] = createStore({ name: "a", nested: { n: 1 } });
  const [store, setStore] = createStore(() => {}, { user: inner } as any);
  flush();
  setStore((s: any) => {
    s.user.name = "b";
    s.user.nested.n = 2;
  });
  flush();
  expectSame(store, { user: { name: "b", nested: { n: 2 } } });
  // The write is the derived store's own.
  expect(plain(snapshot(inner))).toEqual({ name: "a", nested: { n: 1 } });
});

it("takes writes to stores held in a list, and to one held twice", () => {
  const [a] = createStore({ n: 1 });
  const [b] = createStore({ n: 2 });
  const [store, setStore] = createStore(() => {}, { list: [a, b], first: a } as any);
  flush();
  setStore((s: any) => {
    s.list[0].n = 10;
  });
  flush();
  expectSame(store, { list: [{ n: 10 }, { n: 2 }], first: { n: 10 } });
  const snap: any = snapshot(store);
  expect(snap.first).toBe(snap.list[0]);
});

it("takes list writes in a store the derive returns", () => {
  const [inner] = createStore({ list: [{ n: 1 }, { n: 2 }] });
  const [store, setStore] = createStore(() => inner, {} as any);
  flush();
  setStore((s: any) => {
    s.list.push({ n: 3 });
    s.list[0].n = 10;
  });
  flush();
  expectSame(store, { list: [{ n: 10 }, { n: 2 }, { n: 3 }] });
  expect(plain(snapshot(inner))).toEqual({ list: [{ n: 1 }, { n: 2 }] });
});

it("takes writes through a derived store of a derived store", () => {
  const [inner] = createStore({ row: { n: 1 }, list: [{ n: 1 }] });
  const [mid, setMid] = createStore(() => {}, { inner } as any);
  flush();
  const [store, setStore] = createStore(() => mid, {} as any);
  flush();
  setMid((s: any) => {
    s.inner.row.n = 2;
  });
  setStore((s: any) => {
    s.inner.list[0].n = 3;
  });
  flush();
  expectSame(store, { inner: { row: { n: 2 }, list: [{ n: 3 }] } });
  expectSame(mid, { inner: { row: { n: 2 }, list: [{ n: 1 }] } });
});

it("keeps one store's two views apart where only one was written", () => {
  const [inner] = createStore({ list: [{ n: 1 }] });
  const [mid] = createStore(() => {}, { a: inner, b: inner } as any);
  flush();
  const [store, setStore] = createStore(() => mid, {} as any);
  flush();
  setStore((s: any) => {
    s.a.list[0].n = 2;
  });
  flush();
  const read = plain(store);
  expect(plain(snapshot(store))).toEqual(read);
  expect(read.a).toEqual({ list: [{ n: 2 }] });
  expect(plain(deep(store))).toEqual(read);
});

it("a written row keeps its write when the source list is reordered", () => {
  const [inner, setInner] = createStore([{ n: 1 }, { n: 2 }, { n: 3 }]);
  const [store, setStore] = createStore(() => inner, [] as any);
  flush();
  setStore((s: any) => {
    s[0].n = 10;
  });
  flush();
  setInner(s => {
    s.reverse();
  });
  flush();
  store[0].n; // only the row now in the written one's place is read again
  expectSame(store, [{ n: 3 }, { n: 2 }, { n: 10 }]);
});

it("does not depend on a read when the source replaces an object", () => {
  const [inner, setInner] = createStore({ a: { b: 1 } });
  const [store, setStore] = createStore(() => inner, {} as any);
  flush();
  setStore((s: any) => {
    s.a.b = 2;
  });
  flush();
  setInner(s => {
    s.a = { b: 3 };
  });
  flush();
  const before = plain(snapshot(store));
  expect(before).toEqual(plain(store));
  expect(plain(snapshot(store))).toEqual(before);
});

it("shares the source's object where nothing was read or written", () => {
  const [inner] = createStore({ n: 1, other: { m: 1 } });
  const [store, setStore] = createStore(() => {}, { inner, count: 0 } as any);
  flush();
  setStore((s: any) => {
    s.count = 1;
  });
  flush();
  expect((snapshot(store) as any).inner).toBe(snapshot(inner));
});

it("deep() runs its effect again for a write to a held store", () => {
  const [inner] = createStore({ list: [{ n: 1 }] });
  const [store, setStore] = createStore(() => {}, { inner } as any);
  const seen: any[] = [];
  createRoot(() => {
    createEffect(
      () => deep(store),
      v => {
        seen.push(plain(v));
      }
    );
  });
  flush();
  setStore((s: any) => {
    s.inner.list[0].n = 2;
  });
  flush();
  expect(seen).toEqual([{ inner: { list: [{ n: 1 }] } }, { inner: { list: [{ n: 2 }] } }]);
});
