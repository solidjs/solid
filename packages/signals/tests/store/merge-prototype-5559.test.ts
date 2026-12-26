/**
 * #5559 — a merge() view over plain objects answered from the sources'
 * inherited members before its own-key table was built and only from their
 * own keys after it (Object.keys, a spread, or the 16th read). Before the
 * table a later source's inherited `Object.prototype.toString` shadowed an
 * earlier source's own `toString`, and inherited members were reported as
 * own descriptors; after it Object.prototype methods read undefined, so
 * String(m) and m.hasOwnProperty threw. Every lookup is the last source that
 * owns the key, else the view's Object.prototype, at every read count; an
 * omit() over a merge answers the same.
 */
import { describe, expect, it } from "vitest";
import { createStore, merge, omit, viewOf } from "../../src/index.js";

const custom = () => "custom";

const expectPlainObject = (m: any) => {
  expect(m.toString).toBe(Object.prototype.toString);
  expect(m.valueOf).toBe(Object.prototype.valueOf);
  expect(m.hasOwnProperty).toBe(Object.prototype.hasOwnProperty);
  expect(m.constructor).toBe(Object);
  expect(String(m)).toBe("[object Object]");
  expect(m.hasOwnProperty("a")).toBe(true);
  expect(m.hasOwnProperty("toString")).toBe(false);
  expect("toString" in m).toBe(true);
  expect("valueOf" in m).toBe(true);
  expect(Object.prototype.hasOwnProperty.call(m, "toString")).toBe(false);
  expect(Object.getOwnPropertyDescriptor(m, "toString")).toBeUndefined();
  expect(Object.getPrototypeOf(m)).toBe(Object.prototype);
  expect(m instanceof Object).toBe(true);
};

describe("#5559 merge views keep Object.prototype members and own precedence", () => {
  it("answers Object.prototype members before and after an enumeration", () => {
    const m: any = merge({ a: 1 }, { b: 2 });
    expect(typeof (viewOf(m) as any).table).toBe("number");
    expectPlainObject(m);
    expect(typeof (viewOf(m) as any).table).toBe("number");
    expect(Object.keys(m)).toEqual(["a", "b"]);
    expect((viewOf(m) as any).table).toBeInstanceOf(Map);
    expect(m.a).toBe(1);
    expect(m.b).toBe(2);
    expectPlainObject(m);
  });

  it("answers Object.prototype members after a spread and after 16 reads", () => {
    const spread: any = merge({ a: 1 }, { b: 2 });
    expect({ ...spread }).toEqual({ a: 1, b: 2 });
    expect((viewOf(spread) as any).table).toBeInstanceOf(Map);
    expectPlainObject(spread);

    const reads: any = merge({ a: 1 }, { b: 2 });
    for (let i = 0; i < 15; i++) expect(reads.a).toBe(1);
    expect(typeof (viewOf(reads) as any).table).toBe("number");
    expectPlainObject(reads);
    expect(reads.a).toBe(1);
    expect((viewOf(reads) as any).table).toBeInstanceOf(Map);
    expectPlainObject(reads);
  });

  it("an earlier source's own toString wins over a later source's inherited one at every read count", () => {
    const before: any = merge({ toString: custom }, { x: 1 });
    expect(before.toString).toBe(custom);
    expect(String(before)).toBe("custom");
    expect("toString" in before).toBe(true);
    expect(Object.getOwnPropertyDescriptor(before, "toString")!.value).toBe(custom);
    expect(typeof (viewOf(before) as any).table).toBe("number");
    expect(Object.keys(before)).toEqual(["toString", "x"]);
    expect(before.toString()).toBe("custom");
    expect(String(before)).toBe("custom");
    expect(before.hasOwnProperty("toString")).toBe(true);

    const reads: any = merge({ toString: custom }, { x: 1 });
    for (let i = 0; i < 16; i++) void reads.x;
    expect((viewOf(reads) as any).table).toBeInstanceOf(Map);
    expect(reads.toString).toBe(custom);
    expect(reads.toString()).toBe("custom");
    expect(String(reads)).toBe("custom");
    expect(reads.hasOwnProperty("toString")).toBe(true);

    const valueOf: any = merge({ valueOf: () => 7 }, { x: 1 });
    expect(Number(valueOf)).toBe(7);
    expect(Object.keys(valueOf)).toEqual(["valueOf", "x"]);
    expect(Number(valueOf)).toBe(7);
    expect(valueOf.valueOf()).toBe(7);
  });

  it("an own undefined key stays present and wins over a later source's inherited member", () => {
    const m: any = merge({ toString: undefined }, { x: 1 });
    expect(m.toString).toBeUndefined();
    expect("toString" in m).toBe(true);
    expect(Object.prototype.hasOwnProperty.call(m, "toString")).toBe(true);
    const desc = Object.getOwnPropertyDescriptor(m, "toString");
    expect(desc).toBeDefined();
    expect(desc!.value).toBeUndefined();
    expect(desc!.get).toBeUndefined();
    expect(m.hasOwnProperty("toString")).toBe(true);
    expect(() => String(m)).toThrow(TypeError);
    expect(Object.keys(m)).toEqual(["toString", "x"]);
    expect(m.toString).toBeUndefined();
    expect("toString" in m).toBe(true);
    expect(m.hasOwnProperty("toString")).toBe(true);
  });

  it("omit(merge(...)) answers the same before and after its table", () => {
    const check = (o: any) => {
      expect(o.a).toBe(1);
      expect(o.b).toBeUndefined();
      expect("b" in o).toBe(false);
      expect(o.c).toBe(3);
      expect(o.toString).toBe(Object.prototype.toString);
      expect(o.hasOwnProperty).toBe(Object.prototype.hasOwnProperty);
      expect(String(o)).toBe("[object Object]");
      expect(o.hasOwnProperty("a")).toBe(true);
      expect(o.hasOwnProperty("toString")).toBe(false);
      expect("toString" in o).toBe(true);
      expect(Object.getOwnPropertyDescriptor(o, "toString")).toBeUndefined();
      expect(Object.getPrototypeOf(o)).toBe(Object.prototype);
    };

    const before: any = omit(merge({ a: 1, b: 2 }, { c: 3 }), "b");
    expect(typeof (viewOf(before) as any).table).toBe("number");
    check(before);
    expect(typeof (viewOf(before) as any).table).toBe("number");

    const byKeys: any = omit(merge({ a: 1, b: 2 }, { c: 3 }), "b");
    expect(Object.keys(byKeys)).toEqual(["a", "c"]);
    expect((viewOf(byKeys) as any).table).toBeInstanceOf(Map);
    check(byKeys);

    const byReads: any = omit(merge({ a: 1, b: 2 }, { c: 3 }), "b");
    for (let i = 0; i < 16; i++) void byReads.a;
    expect((viewOf(byReads) as any).table).toBeInstanceOf(Map);
    check(byReads);
  });

  it("omit(merge(...)) keeps an own toString at every read count", () => {
    const before: any = omit(merge({ toString: custom }, { x: 1 }), "x");
    expect(before.toString).toBe(custom);
    expect(String(before)).toBe("custom");
    expect("toString" in before).toBe(true);
    expect(before.hasOwnProperty("toString")).toBe(true);
    expect(Object.keys(before)).toEqual(["toString"]);
    expect((viewOf(before) as any).table).toBeInstanceOf(Map);
    expect(before.toString).toBe(custom);
    expect(before.toString()).toBe("custom");
    expect(String(before)).toBe("custom");
    expect(before.hasOwnProperty("toString")).toBe(true);
    expect(Object.prototype.hasOwnProperty.call(before, "toString")).toBe(true);
  });

  it("omit(merge(...)) keeps a hidden Object.prototype-named key hidden at every read count", () => {
    const m: any = omit(merge({ a: 1 }, { b: 2 }), "toString");
    expect(m.toString).toBeUndefined();
    expect("toString" in m).toBe(false);
    expect(Object.getOwnPropertyDescriptor(m, "toString")).toBeUndefined();
    expect(Object.keys(m)).toEqual(["a", "b"]);
    expect((viewOf(m) as any).table).toBeInstanceOf(Map);
    expect(m.toString).toBeUndefined();
    expect("toString" in m).toBe(false);
    expect(Object.getOwnPropertyDescriptor(m, "toString")).toBeUndefined();
  });

  it("does not expose custom-prototype members at any read count", () => {
    const proto = { method: () => "m" };
    const source: any = Object.create(proto);
    source.a = 1;
    const m: any = merge(source, { b: 2 });
    expect(m.a).toBe(1);
    expect(m.method).toBeUndefined();
    expect("method" in m).toBe(false);
    expect(Object.getOwnPropertyDescriptor(m, "method")).toBeUndefined();
    expect(m.toString).toBe(Object.prototype.toString);
    expect(Object.keys(m)).toEqual(["a", "b"]);
    expect(m.method).toBeUndefined();
    expect("method" in m).toBe(false);

    const shadow: any = Object.create(proto);
    Object.defineProperty(shadow, "__proto__", {
      value: Object.prototype,
      enumerable: true,
      configurable: true,
      writable: true
    });
    const s: any = merge(shadow, { b: 2 });
    expect(s.method).toBeUndefined();
    expect("method" in s).toBe(false);
    expect(s.__proto__).toBe(Object.prototype);

    class Foo {
      method() {
        return "m";
      }
    }
    const c: any = merge(new Foo(), { b: 2 });
    expect(c.method).toBeUndefined();
    expect("method" in c).toBe(false);
  });

  it("keeps custom-prototype members hidden through omit and with a store source", () => {
    const proto = { method: () => "m" };
    const source: any = Object.assign(Object.create(proto), { a: 1, b: 2 });
    const omitted: any = merge(omit(source, "b"), { c: 3 });
    expect(omitted.a).toBe(1);
    expect(omitted.b).toBeUndefined();
    expect(omitted.method).toBeUndefined();
    expect("method" in omitted).toBe(false);
    expect(omitted.toString).toBe(Object.prototype.toString);
    expect(Object.keys(omitted)).toEqual(["a", "c"]);
    expect(omitted.method).toBeUndefined();
    expect("method" in omitted).toBe(false);

    const [store] = createStore({ s: 1 });
    const withStore: any = merge(source, store);
    expect(withStore.a).toBe(1);
    expect(withStore.s).toBe(1);
    expect(withStore.method).toBeUndefined();
    expect("method" in withStore).toBe(false);
    expect(Object.keys(withStore)).toEqual(["a", "b", "s"]);
    for (let i = 0; i < 16; i++) void withStore.a;
    expect(withStore.method).toBeUndefined();
    expect("method" in withStore).toBe(false);
    expect(withStore.toString).toBe(Object.prototype.toString);

    const own: any = merge(Object.assign(Object.create(proto), { toString: custom }), { x: 1 });
    expect(own.toString).toBe(custom);
    expect(own.method).toBeUndefined();
  });

  it("a plain-classified proxy's synthesized value is not an own key", () => {
    const proxy: any = new Proxy(
      { a: 1 },
      {
        get(target, key, receiver) {
          return key === "fallback" ? "D" : Reflect.get(target, key, receiver);
        }
      }
    );
    const m: any = merge(proxy, { b: 2 });
    expect(m.fallback).toBeUndefined();
    expect("fallback" in m).toBe(false);
    expect(Object.getOwnPropertyDescriptor(m, "fallback")).toBeUndefined();
    expect(Object.keys(m)).toEqual(["a", "b"]);
    expect(m.fallback).toBeUndefined();
    const own: any = merge({ fallback: "own" }, proxy);
    expect(own.fallback).toBe("own");
    expect(own.fallback).toBe("own");
  });

  it("an Object.prototype accessor reads once with the view as receiver", () => {
    let calls = 0;
    Object.defineProperty(Object.prototype, "__viewThis", {
      configurable: true,
      get() {
        calls++;
        return this;
      }
    });
    Object.defineProperty(Object.prototype, "__viewValue", {
      configurable: true,
      get() {
        calls++;
        return this === Object.prototype ? "proto" : "view";
      }
    });
    try {
      const m: any = merge({ a: 1 }, { b: 2 });
      expect(m.__viewThis).toBe(m);
      expect(m.__viewValue).toBe("view");
      expect(calls).toBe(2);
      calls = 0;
      Object.keys(m);
      expect(m.__viewThis).toBe(m);
      expect(m.__viewValue).toBe("view");
      expect(calls).toBe(2);
      const own: any = merge({ __viewThis: "own" }, { b: 2 });
      expect(own.__viewThis).toBe("own");
      expect(own.__viewThis).toBe("own");
      const omitted: any = omit(merge({ a: 1 }, { b: 2 }), "a");
      expect(omitted.__viewThis).toBe(omitted);
    } finally {
      delete (Object.prototype as any).__viewThis;
      delete (Object.prototype as any).__viewValue;
    }
  });
});
