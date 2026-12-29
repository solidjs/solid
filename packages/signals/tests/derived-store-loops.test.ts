/**
 * A derived store over a store whose objects point back at each other (a tree
 * with parent links): going around the loop comes back to the same object, as
 * in the source (CS-R2, CS-R3).
 */
import {
  createEffect,
  createMemo,
  createOptimisticStore,
  createRoot,
  createSignal,
  createStore,
  deep,
  flush,
  snapshot
} from "../src/index.js";

function tree() {
  const root: any = { v: 1, children: [{ v: 2 }] };
  root.children[0].parent = root;
  return createStore<any>(root);
}

const kinds: [string, (inner: any) => any, (store: any) => any][] = [
  ["returned", inner => createStore(() => inner, {} as any), s => s],
  ["in the initial value", inner => createStore(() => {}, { inner } as any), s => s.inner],
  ["returned, optimistic", inner => createOptimisticStore(() => inner, {} as any), s => s]
];

for (const [name, derive, at] of kinds)
  it(`a loop leads back to the same object: ${name}`, () => {
    const [inner] = tree();
    const [store] = derive(inner);
    flush();
    const root = at(store);
    expect(root.children[0].parent).toBe(root);
    expect(root.children[0]).toBe(root.children[0].parent.children[0]);
    for (const copy of [at(snapshot(store)), at(deep(store))]) {
      expect(copy.children[0].parent).toBe(copy);
      expect(copy.children[0].v).toBe(2);
    }
  });

it("a list that holds itself does too", () => {
  const list: any[] = [{ v: 1 }];
  list.push(list);
  const [inner] = createStore(list);
  for (const make of [createStore, createOptimisticStore] as any[]) {
    const [store] = make(() => inner, []);
    flush();
    expect(store[1]).toBe(store);
    const copy: any = snapshot(store);
    expect(copy[1]).toBe(copy);
    expect((deep(store) as any)[0].v).toBe(1);
  }
});

it("a write through the loop shows on the root and reruns its readers", () => {
  const [inner] = tree();
  const [store, setStore] = createStore(() => inner, {} as any);
  const seen: any[] = [];
  createRoot(() => {
    createEffect(
      () => [store.v, (deep(store) as any).v],
      v => {
        seen.push(v);
      }
    );
  });
  flush();
  setStore((s: any) => {
    s.children[0].parent.v = 9;
  });
  flush();
  expect(store.v).toBe(9);
  expect(seen).toEqual([
    [1, 1],
    [9, 9]
  ]);
  expect((snapshot(store) as any).children[0].parent.v).toBe(9);
  expect(inner.v).toBe(1);
});

it("follows a loop the source makes or removes later", () => {
  const [inner, setInner] = createStore<any>({ v: 1, child: { link: { v: 3 } } });
  const [store, setStore] = createStore(() => inner, {} as any);
  flush();
  expect(store.child.link.v).toBe(3);
  setInner(s => {
    s.child.link = s;
  });
  flush();
  expect(store.child.link).toBe(store);
  setStore((s: any) => {
    s.child.link.v = 9;
  });
  flush();
  expect(store.v).toBe(9);
  setInner(s => {
    s.child.link = { v: 7 };
  });
  flush();
  expect(store.child.link.v).toBe(7);
  expect(store.v).toBe(9);
});

it("a row's link to its list finds the list the user wrote", () => {
  const root: any = { rows: [{ v: 1 }] };
  root.rows[0].siblings = root.rows;
  const [inner] = createStore(root);
  const [store, setStore] = createStore(() => inner, {} as any);
  flush();
  setStore((s: any) => {
    s.rows.push({ v: 2 });
  });
  flush();
  expect(store.rows[0].siblings).toBe(store.rows);
  expect(store.rows[0].siblings.length).toBe(2);
  const copy: any = snapshot(store);
  expect(copy.rows[0].siblings).toBe(copy.rows);
  expect(inner.rows.length).toBe(1);
});

it("a snapshot of a store that is loading again does not wait for it", async () => {
  const [inner] = createStore({ a: { b: 1 } });
  const [id, setId] = createSignal(0);
  let answer!: () => void;
  const [store] = createStore<any>(() => {
    id();
    return new Promise<any>(r => (answer = () => r(inner)));
  }, {});
  flush();
  answer();
  await new Promise(r => setTimeout(r, 0));
  flush();
  expect(store.a.b).toBe(1);
  setId(1);
  flush();
  createRoot(() => {
    const copy = createMemo(() => snapshot(store));
    expect(copy()).toEqual({ a: { b: 1 } });
  });
});
