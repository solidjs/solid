// #5869: a condition that its reader creates (what an inline `<Show>` compiles to)
// removes the content created after it, so it runs before that content: the
// content never reads the value the condition just ruled out. It held only when
// the two happened to sit at the right heights. Cases by @MindOfqc (#5874) and
// @krishna-bairagi (#5873).
import { afterEach, expect, test } from "vitest";
import {
  createMemo,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  resetErrorHalt
} from "../src/index.js";

afterEach(resetErrorHalt);
const fx = (fn: () => any, cb: (v: any) => void = () => {}) => createRenderEffect(fn, cb);
const mount = (fn: () => void) => {
  const d = createRoot(r => (fn(), r));
  return (flush(), d);
};
const show = (c: () => unknown, b: () => unknown) =>
  fx(createMemo(() => (createMemo(() => !!c())() ? b() : undefined)));
const step = (fn: () => void) => (fn(), flush());

test("#5869 sibling waits for owner reading its condition (plain + deeper source)", () => {
  for (const deep of [false, true]) {
    const seen: string[] = [];
    const [user, setUser] = createSignal<{ name: string } | null>(null);
    let bodyRuns = 0;
    const dispose = mount(() => {
      const status = createMemo(() => (user() ? "in" : "out"));
      const cur = deep ? createMemo(createMemo(user)) : createMemo(user);
      show(
        cur,
        () => (
          bodyRuns++,
          fx(
            () => `${cur()!.name}:${status()}`,
            t => void seen.push(t)
          )
        )
      );
    });
    expect(seen).toEqual([]);
    step(() => setUser({ name: "Ada" }));
    const runs = bodyRuns;
    step(() => setUser({ name: "Grace" }));
    expect([seen, bodyRuns]).toEqual([["Ada:in", "Grace:in"], runs]);
    expect(() => step(() => setUser(null))).not.toThrow();
    expect(seen).toEqual(["Ada:in", "Grace:in"]);
    step(() => setUser({ name: "Linus" }));
    expect(seen).toEqual(["Ada:in", "Grace:in", "Linus:in"]);
    dispose();
  }
});

test("#5869 nested inner condition (B1) and top-down pull (B2)", () => {
  const [user, setUser] = createSignal<{ sub: { label: string } } | null>({ sub: { label: "hi" } });
  const [tab, setTab] = createSignal("a");
  let ext: object | null = {};
  const log: string[] = [];
  const dispose = mount(() => {
    const c2 = createMemo(createMemo(user));
    const t2 = createMemo(createMemo(tab));
    show(c2, () => {
      show(
        () => user()!.sub,
        () =>
          fx(
            () => user()!.sub.label,
            v => void log.push(`sub:${v}`)
          )
      );
      const inner = createMemo(
        () => (fx(() => (log.push("leaf"), t2())), createMemo(t2)(), ext ? 1 : log.push("stale"))
      );
      fx(inner);
    });
  });
  log.length = 0;
  ext = null;
  expect(() => step(() => (setTab("b"), setUser(null)))).not.toThrow();
  expect(log).toEqual([]);
  dispose();
});

test("#5869 child already recomputed by ancestor dep runs once (B3)", () => {
  const [a, setA] = createSignal(1);
  const [b, setB] = createSignal(1);
  let elRuns = 0;
  const dispose = mount(() => {
    let ref: (() => number) | undefined;
    show(
      () => (a() > 1 && ref ? ref() > 0 : a() > 0),
      () => ((ref = createMemo(() => (elRuns++, b()))), fx(ref))
    );
  });
  for (const run of [() => (setA(2), setB(2)), () => setB(3)]) {
    elRuns = 0;
    step(run);
    expect(elRuns).toBe(1);
  }
  dispose();
});

test("#5869 a condition raised later lifts the content created after it", () => {
  const [user, setUser] = createSignal<string | null>("Ada");
  const [far, setFar] = createSignal(false);
  const reads: (string | null)[] = [];
  const dispose = mount(() => {
    const deep = createMemo(createMemo(createMemo(user)));
    show(
      () => (far() ? deep() : user()),
      () => fx(() => reads.push(user()))
    );
  });
  step(() => setFar(true));
  step(() => setUser(null));
  expect(reads).toEqual(["Ada"]);
  dispose();
});

test.each([false, true])(
  "#5869: the condition closes before the binding runs (nested = %s)",
  nested => {
    const [user, setUser] = createSignal<string | null>("Ada");
    const reads: (string | null)[] = [];
    const dispose = createRoot(d => {
      const status = createMemo(() => !!user());
      const current = createMemo(nested ? createMemo(user) : user);
      const branch = createMemo(() => {
        const open = createMemo(() => !!current());
        if (!open()) return false;
        const bind = () => {
          createRenderEffect(
            () => {
              reads.push(current());
              return status();
            },
            () => {}
          );
        };
        if (nested) createMemo(bind);
        else bind();
        return true;
      });
      createRenderEffect(branch, () => {});
      return d;
    });
    try {
      flush();
      setUser("Grace");
      flush();
      setUser(null);
      flush();
      setUser("Ada");
      flush();
      expect(reads).toEqual(["Ada", "Grace", "Ada"]);
    } finally {
      dispose();
    }
  }
);

test.each([false, true])(
  "#5869: an outer condition closes before a second condition (nested = %s)",
  nested => {
    const [user, setUser] = createSignal<string | null>("Ada");
    const reads: (string | null)[] = [];
    const dispose = createRoot(d => {
      const current = createMemo(createMemo(user));
      const branch = createMemo(() => {
        if (!createMemo(() => !!current())()) return false;
        const second = () =>
          createMemo(() => {
            reads.push(current());
            return current() === "Ada";
          })();
        if (!nested) return second();
        createRenderEffect(createMemo(second), () => {});
        return true;
      });
      createRenderEffect(branch, () => {});
      return d;
    });
    try {
      flush();
      setUser(null);
      flush();
      expect(reads).toEqual(["Ada"]);
    } finally {
      dispose();
    }
  }
);

test("#5869: a flush inside the owner can update its condition without re-entering the owner", () => {
  const [count, setCount] = createSignal(0, { ownedWrite: true });
  const reads: number[] = [];
  const dispose = createRoot(d => {
    createMemo(createMemo(count));
    setCount(1);
    flush();
    createMemo(() => {
      const open = createMemo(() => {
        reads.push(count());
        return count() > 0;
      });
      open();
      setCount(2);
      flush();
    });
    return d;
  });
  dispose();
  expect(reads).toEqual([1, 2]);
});
