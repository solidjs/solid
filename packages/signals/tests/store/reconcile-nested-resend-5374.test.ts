/**
 * #5374 — re-sending a previously adopted raw object whose descendant was
 * written (via an intervening reconcile or setter write) must reconcile back
 * to the raw instead of identity-skipping the unchanged parent slot.
 */
import { describe, expect, it } from "vitest";
import {
  createEffect,
  createProjection,
  createRoot,
  createSignal,
  createStore,
  flush,
  reconcile,
  snapshot
} from "../../src/index.js";

describe("#5374 reconcile re-sending previously adopted nested objects", () => {
  it("createProjection updates when returning an object with nested data it showed before", () => {
    const A = { a: { n: 1 } };
    const B = { a: { n: 2 } };
    const seen: number[] = [];

    const dispose = createRoot(d => {
      const [source, setSource] = createSignal(A, { ownedWrite: true });
      const store = createProjection(() => ({ value: source() }), {} as { value: typeof A });

      createEffect(
        () => store.value.a.n,
        v => {
          seen.push(v);
        }
      );

      flush();
      expect(store.value.a.n).toBe(1);

      setSource(B);
      flush();
      expect(store.value.a.n).toBe(2);

      setSource(A);
      flush();
      expect(store.value.a.n).toBe(1);

      setSource(B);
      flush();
      expect(store.value.a.n).toBe(2);

      setSource(A);
      flush();
      expect(store.value.a.n).toBe(1);

      return d;
    });

    expect(seen).toEqual([1, 2, 1, 2, 1]);
    dispose();
  });

  it("createProjection works without an effect (untracked reads only)", () => {
    const A = { a: { n: 1 } };
    const B = { a: { n: 2 } };

    const dispose = createRoot(d => {
      const [source, setSource] = createSignal(A, { ownedWrite: true });
      const store = createProjection(() => ({ value: source() }), {} as { value: typeof A });

      flush();
      expect(store.value.a.n).toBe(1);
      setSource(B);
      flush();
      expect(store.value.a.n).toBe(2);
      setSource(A);
      flush();
      expect(store.value.a.n).toBe(1);
      return d;
    });
    dispose();
  });

  it("restores deeply nested objects (3+ levels) and nested arrays", () => {
    const A = { a: { b: { c: { n: 1 } } }, items: [{ a: { n: 10 } }] };
    const B = { a: { b: { c: { n: 2 } } }, items: [{ a: { n: 20 } }] };

    const dispose = createRoot(d => {
      const [source, setSource] = createSignal(A, { ownedWrite: true });
      const store = createProjection(() => ({ value: source() }), {} as { value: typeof A });

      flush();
      expect(store.value.a.b.c.n).toBe(1);
      expect(store.value.items[0].a.n).toBe(10);

      setSource(B);
      flush();
      expect(store.value.a.b.c.n).toBe(2);
      expect(store.value.items[0].a.n).toBe(20);

      setSource(A);
      flush();
      expect(store.value.a.b.c.n).toBe(1);
      expect(store.value.items[0].a.n).toBe(10);
      return d;
    });
    dispose();
  });

  it("restores an adopted raw after an intervening undefined or different-keyed value", () => {
    const A = { id: 1, a: { n: 1 } };
    const B = { id: 1, a: { n: 2 } };
    const C = { id: 2, a: { n: 3 } };

    const dispose = createRoot(d => {
      const [source, setSource] = createSignal<typeof A | undefined>(A, { ownedWrite: true });
      const store = createProjection(
        () => ({ value: source() }),
        {} as { value: typeof A | undefined }
      );

      flush();
      expect(store.value?.a.n).toBe(1);

      setSource(B);
      flush();
      expect(store.value?.a.n).toBe(2);

      // Loading / cleared slot in between (e.g. query key switching through loading state)
      setSource(undefined);
      flush();
      expect(store.value).toBeUndefined();

      setSource(A);
      flush();
      expect(store.value?.a.n).toBe(1);

      // Different-keyed entity in between
      setSource(B);
      flush();
      expect(store.value?.a.n).toBe(2);

      setSource(C);
      flush();
      expect(store.value?.a.n).toBe(3);

      setSource(A);
      flush();
      expect(store.value?.a.n).toBe(1);

      return d;
    });
    dispose();
  });

  it("plain createStore + reconcile(data) restores deeply mutated descendants", () => {
    const data = { wrap: { a: { n: 1 } }, list: [{ a: { n: 10 } }] };
    const [s, setS] = createStore(data);

    // Untracked read + nested write (parent targets have no direct writes)
    expect(s.wrap.a.n).toBe(1);
    expect(s.list[0].a.n).toBe(10);

    setS(d => {
      d.wrap.a.n = 99;
      d.list[0].a.n = 999;
    });
    flush();
    expect(s.wrap.a.n).toBe(99);
    expect(s.list[0].a.n).toBe(999);

    setS(reconcile(data));
    // Before flush, committed snapshot must still reflect committed values
    expect(snapshot(s).wrap.a.n).toBe(99);
    expect(snapshot(s).list[0].a.n).toBe(999);

    flush();
    expect(s.wrap.a.n).toBe(1);
    expect(s.list[0].a.n).toBe(10);
  });

  it("restores a child whose target was first reached through another parent", () => {
    const shared = { n: 1 };
    const A = { a: shared };
    const B = { a: { n: 2 } };

    const dispose = createRoot(d => {
      const [source, setSource] = createSignal<typeof A>(A, { ownedWrite: true });
      const [showOther, setShowOther] = createSignal(true, { ownedWrite: true });
      const store = createProjection(
        () => ({ other: showOther() ? shared : null, value: source() }),
        {} as { other: typeof shared | null; value: typeof A }
      );

      flush();
      // Read through `other` FIRST so `shared`'s target has `u === root`, not `target(A)`.
      expect(store.other?.n).toBe(1);
      expect(store.value.a.n).toBe(1);

      setShowOther(false);
      setSource(B);
      flush();
      expect(store.value.a.n).toBe(2);

      setSource(A);
      flush();
      expect(store.value.a.n).toBe(1);

      return d;
    });
    dispose();
  });

  it("handles cyclic raw objects on re-send without infinite recursion", () => {
    const node: any = { a: { n: 1 }, self: null };
    node.self = node;
    const [s, setS] = createStore({ root: node });

    expect(s.root.self.a.n).toBe(1);
    setS(d => {
      d.root.a.n = 42;
    });
    flush();
    expect(s.root.a.n).toBe(42);

    setS(reconcile({ root: node }));
    flush();
    expect(s.root.a.n).toBe(1);
    expect(s.root.self.a.n).toBe(1);
  });
});
