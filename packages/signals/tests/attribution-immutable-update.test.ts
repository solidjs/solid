/**
 * IMMUTABLE_UPDATE_IN_STORE: a store setter that replaces a container with a
 * fresh one whose leaves are mostly the same values (the spread-copy habit)
 * is reported once per path; genuinely new data, draft mutation, and
 * reconcile() are not.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { attribution } from "../src/attribution.js";
import {
  createEffect,
  createRoot,
  createStore,
  flush,
  markRaw,
  OBSERVE,
  reconcile,
  snapshot
} from "../src/index.js";
import type { DiagnosticEvent } from "../src/core/dev.js";

afterEach(() => {
  attribution.disable();
  flush();
  vi.restoreAllMocks();
});

function arm() {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  attribution.enable({ log: false });
  const hits: DiagnosticEvent[] = [];
  OBSERVE!.diagnostics.subscribe(e => {
    if (e.code === "IMMUTABLE_UPDATE_IN_STORE") hits.push(e);
  });
  return hits;
}

interface State {
  user: { id: number; name: string; email: string; role: string };
  items: { id: number }[];
}
const initial = (): State => ({
  user: { id: 1, name: "a", email: "a@x", role: "admin" },
  items: [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }]
});

describe("IMMUTABLE_UPDATE_IN_STORE", () => {
  it("reports a spread-copy object replacement once per path", () => {
    const hits = arm();
    const [state, setState] = createStore<State>(initial());
    setState(s => {
      s.user = { ...s.user, name: "b" };
    });
    flush();
    expect(state.user.name).toBe("b");
    expect(hits).toHaveLength(1);
    const [entry] = hits;
    expect(entry.severity).toBe("warn");
    expect(entry.kind).toBe("perf");
    expect(entry.message).toContain(
      '"store.user" was replaced with a fresh object whose leaves are mostly the same values ' +
        "(3 of 4 unchanged, 1 changed)"
    );
    expect(entry.message).toContain("`store.user.<key> = …`");
    expect(entry.message).toContain("reconcile(data, key)(store.user)");
    expect(entry.data).toEqual({
      path: "store.user",
      shape: "object",
      total: 4,
      unchanged: 3,
      changed: 1
    });
    setState(s => {
      s.user = { ...s.user, name: "c" };
    });
    flush();
    expect(hits).toHaveLength(1);
    expect(console.warn).toHaveBeenCalledTimes(1);
  });

  it("reports array push / filter copies", () => {
    const hits = arm();
    const [, setState] = createStore<State>(initial());
    setState(s => {
      s.items = [...s.items, { id: 5 }];
    });
    flush();
    expect(hits).toHaveLength(1);
    expect(hits[0].message).toContain('"store.items" was replaced with a fresh array');
    expect(hits[0].message).toContain("4 of 5 unchanged");
    expect(hits[0].message).toContain("push/splice/index assignment");
    expect(hits[0].data).toEqual({
      path: "store.items",
      shape: "array",
      total: 5,
      unchanged: 4,
      changed: 1
    });
  });

  it("does not report draft mutation", () => {
    const hits = arm();
    const [state, setState] = createStore<State>(initial());
    setState(s => {
      s.user.name = "b";
      s.items.push({ id: 5 });
      s.items.splice(0, 1);
    });
    flush();
    expect(state.user.name).toBe("b");
    expect(state.items.length).toBe(4);
    expect(hits).toEqual([]);
  });

  it("does not report an existing item shifted into a spliced-out index (#4262)", () => {
    const hits = arm();
    const [state, setState] = createStore({
      items: [
        { id: "a", product: "p1", name: "Pancakes", variant: "meat", quantity: 2 },
        { id: "b", product: "p1", name: "Pancakes", variant: "cheese", quantity: 2 },
        { id: "c", product: "p1", name: "Pancakes", variant: "plain", quantity: 2 }
      ]
    });
    setState(s => {
      s.items.splice(0, 1);
    });
    flush();
    expect(state.items.map(i => i.id)).toEqual(["b", "c"]);
    setState(s => {
      const [first, second] = [s.items[0], s.items[1]];
      s.items[0] = second;
      s.items[1] = first;
    });
    flush();
    expect(state.items.map(i => i.id)).toEqual(["c", "b"]);
    expect(hits).toEqual([]);
  });

  it("still reports a spread copy assigned to an array index", () => {
    const hits = arm();
    const [, setState] = createStore({
      items: [
        { id: "a", product: "p1", name: "Pancakes", variant: "meat", quantity: 2 },
        { id: "b", product: "p1", name: "Pancakes", variant: "cheese", quantity: 2 }
      ]
    });
    setState(s => {
      s.items[0] = { ...s.items[1], id: "a" };
    });
    flush();
    expect(hits).toHaveLength(1);
    expect(hits[0].message).toContain('"store.items.0" was replaced with a fresh object');
  });

  it("does not report genuinely new data (nothing carried over)", () => {
    const hits = arm();
    const [, setState] = createStore<State>(initial());
    setState(s => {
      s.user = { id: 2, name: "z", email: "z@x", role: "user" };
      s.items = [{ id: 7 }, { id: 8 }, { id: 9 }, { id: 10 }];
    });
    flush();
    expect(hits).toEqual([]);
  });

  it("does not report reconcile()", () => {
    const hits = arm();
    const [state, setState] = createStore<State>(initial());
    setState(s => {
      reconcile({ ...s.user, name: "b" }, "id")(s.user);
    });
    flush();
    expect(state.user.name).toBe("b");
    expect(hits).toEqual([]);
  });

  it("names nested paths", () => {
    const hits = arm();
    const [, setState] = createStore({ a: { b: { x: 1, y: 2, z: 3 } } });
    setState(s => {
      s.a.b = { ...s.a.b, x: 9 };
    });
    flush();
    expect(hits).toHaveLength(1);
    expect(hits[0].data!.path).toBe("store.a.b");
  });

  it("does not report replacing a value in a shallow store (#4686)", () => {
    const hits = arm();
    const [, setStore] = createStore([{ a: 1, b: 2, c: 3 }], { shallow: true });
    setStore(s => {
      s[0] = { a: 1, b: 2, c: 4 };
    });
    flush();
    expect(hits).toEqual([]);
  });

  it("does not report replacing a markRaw leaf (#4686)", () => {
    const hits = arm();
    const leaf = markRaw({ a: 1, b: 2, c: 3 });
    const [, setStore] = createStore({ item: leaf });
    setStore(s => {
      s.item = { a: 1, b: 2, c: 4 };
    });
    flush();
    expect(hits).toEqual([]);
  });

  it("does not report nested unkeyed objects merged by keyed reconcile() (#5353)", () => {
    const hits = arm();
    const services = (p95: number) => [
      { id: "api", p95: { value: p95, unit: "ms" }, errors: { value: 1, unit: "%" } },
      { id: "db", p95: { value: 5, unit: "ms" }, errors: { value: 2, unit: "%" } }
    ];

    const [store, setStore] = createStore({ services: services(1) });
    const dispose = createRoot(d => {
      createEffect(
        () => store.services[0].errors,
        () => {}
      );
      return d;
    });
    try {
      flush();
      setStore(draft => void reconcile({ services: services(2) }, "id")(draft));
      flush();
      expect(store.services[0].p95.value).toBe(2);
      expect(hits).toEqual([]);

      // Direct setter form (`setStore(reconcile(...))`) stays silent as well.
      setStore(reconcile({ services: services(3) }, "id"));
      flush();
      expect(store.services[0].p95.value).toBe(3);
      expect(hits).toEqual([]);
    } finally {
      dispose();
    }
  });

  it("does not report reconcile() when a nested unkeyed leaf is tracked (#5353)", () => {
    const hits = arm();
    const services = (p95: number) => [
      { id: "api", p95: { value: p95, unit: "ms" }, errors: { value: 1, unit: "%" } },
      { id: "db", p95: { value: 5, unit: "ms" }, errors: { value: 2, unit: "%" } }
    ];

    const [store, setStore] = createStore({ services: services(1) });
    const beforeErrors = snapshot(store).services[0].errors;
    let errorsRuns = 0;
    let unitRuns = 0;
    const dispose = createRoot(d => {
      createEffect(
        () => store.services[0].errors,
        () => {
          errorsRuns++;
        }
      );
      createEffect(
        () => store.services[0].errors.unit,
        () => {
          unitRuns++;
        }
      );
      return d;
    });
    try {
      flush();
      expect(errorsRuns).toBe(1);
      expect(unitRuns).toBe(1);

      setStore(draft => void reconcile({ services: services(2) }, "id")(draft));
      flush();

      expect(store.services[0].p95.value).toBe(2);
      expect(snapshot(store).services[0].errors).toBe(beforeErrors);
      expect(errorsRuns).toBe(1);
      expect(unitRuns).toBe(1);
      expect(hits).toEqual([]);
    } finally {
      dispose();
    }
  });

  it("does not report sub-draft reconcile() or positional reconcile(data, null) (#5353)", () => {
    const hits = arm();
    const services = (p95: number) => [
      { id: "api", p95: { value: p95, unit: "ms" }, errors: { value: 1, unit: "%" } },
      { id: "db", p95: { value: 5, unit: "ms" }, errors: { value: 2, unit: "%" } }
    ];

    const [store, setStore] = createStore({ services: services(1) });
    const dispose = createRoot(d => {
      createEffect(
        () => store.services[0].errors,
        () => {}
      );
      return d;
    });
    try {
      flush();
      // Sub-draft keyed reconcile
      setStore(draft => void reconcile(services(2), "id")(draft.services));
      flush();
      expect(store.services[0].p95.value).toBe(2);
      expect(hits).toEqual([]);

      // Positional reconcile (`key = null`)
      setStore(draft => void reconcile({ services: services(3) }, null)(draft));
      flush();
      expect(store.services[0].p95.value).toBe(3);
      expect(hits).toEqual([]);
    } finally {
      dispose();
    }
  });

  it("still reports manual spread-copy writes alongside reconcile() in the same setter (#5353)", () => {
    const hits = arm();
    const services = (p95: number) => [
      { id: "api", p95: { value: p95, unit: "ms" }, errors: { value: 1, unit: "%" } }
    ];

    const [store, setStore] = createStore({
      services: services(1),
      other: { a: 1, b: 2, c: 3 },
      another: { x: 1, y: 2, z: 3 }
    });
    const dispose = createRoot(d => {
      createEffect(
        () => store.services[0].errors,
        () => {}
      );
      return d;
    });
    try {
      flush();
      // reconcile first, manual spread-copy second
      setStore(draft => {
        reconcile(services(2), "id")(draft.services);
        draft.other = { ...draft.other, a: 9 };
      });
      flush();
      expect(store.services[0].p95.value).toBe(2);
      expect(store.other.a).toBe(9);
      expect(hits).toHaveLength(1);
      expect(hits[0].data!.path).toBe("store.other");

      // manual spread-copy first, reconcile second
      setStore(draft => {
        draft.another = { ...draft.another, x: 9 };
        reconcile(services(3), "id")(draft.services);
      });
      flush();
      expect(store.services[0].p95.value).toBe(3);
      expect(store.another.x).toBe(9);
      expect(hits).toHaveLength(2);
      expect(hits[1].data!.path).toBe("store.another");
    } finally {
      dispose();
    }
  });

  it("recovers reporting if reconcile() throws (#5353)", () => {
    const hits = arm();
    const [state, setState] = createStore<State>(initial());

    // Identity mismatch throw inside reconcile
    expect(() =>
      setState(draft => {
        reconcile({ ...draft.user, id: 999 }, "id")(draft.user);
      })
    ).toThrow("Cannot reconcile states with different identity");

    // Throwing custom keyFn inside reconcile
    expect(() =>
      setState(draft => {
        reconcile([{ id: 1 }], () => {
          throw new Error("boom");
        })(draft.items);
      })
    ).toThrow("boom");

    // Subsequent manual spread-copy replacement must still be reported
    setState(draft => {
      draft.user = { ...draft.user, name: "b" };
    });
    flush();
    expect(state.user.name).toBe("b");
    expect(hits).toHaveLength(1);
    expect(hits[0].data!.path).toBe("store.user");
  });
});
