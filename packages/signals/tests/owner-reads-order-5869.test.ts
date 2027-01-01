// #5869: pull live REACTIVE_CHECK ancestors top-down before running a child below them.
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
