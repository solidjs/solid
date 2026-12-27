/**
 * #5559 — a merge() view over plain objects answered from the sources'
 * inherited `Object.prototype` members before its own-key table was built and
 * only from their own keys after it (Object.keys, a spread, or the 16th
 * read). Before the table a later source's inherited
 * `Object.prototype.toString` shadowed an earlier source's own `toString`, and
 * was reported as an own descriptor; after it Object.prototype methods read
 * undefined, so String(m) and m.hasOwnProperty threw. No source answers for a
 * member it only inherits from Object.prototype: the view does, after every
 * source, at every read count; an omit() over a merge answers the same.
 */
import { describe, expect, it } from "vitest";
import { $PROXY, createStore, merge, omit, viewOf } from "../../src/index.js";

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

  // The table holds own keys only, so an enumeration still drops the members
  // of any other prototype, as it did before #5559.
  it("a source's own prototype chain still answers until the table is built", () => {
    class Defaults {
      theme() {
        return "dark";
      }
      toString() {
        return "defaults";
      }
    }
    const [store] = createStore({ s: 1 });
    const views: any[] = [
      merge(new Defaults(), { label: "OK" }),
      merge(omit(new Defaults() as any, "x"), { label: "OK" }),
      omit(merge(new Defaults(), { label: "OK" }) as any, "x"),
      merge(new Defaults(), store, { label: "OK" })
    ];
    for (const m of views) {
      expect(m.theme()).toBe("dark");
      expect("theme" in m).toBe(true);
      expect(m.label).toBe("OK");
      expect("missing" in m).toBe(false);
    }
    expect(String(merge(new Defaults(), { x: 1 }))).toBe("defaults");
    expect(String(merge({ toString: custom }, new Defaults()))).toBe("defaults");
    expect(String(merge({ toString: custom }, Object.create(null), new (class {})()))).toBe(
      "custom"
    );
  });

  it("a prototype given to a source after the first read answers get and in alike", () => {
    const source: any = { theme: "owned" };
    const m: any = omit(merge(source, { active: true }) as any, "unused");
    expect(m.active).toBe(true);
    Object.setPrototypeOf(source, { mode: "inherited" });
    expect(m.mode).toBe("inherited");
    expect("mode" in m).toBe(true);
  });

  it("reflects the view's real prototype after preventExtensions and setPrototypeOf", () => {
    const views = [
      () => merge({ a: 1 }, { b: 2 }),
      () => omit({ a: 1, b: 2 }, "b"),
      () => omit(merge({ a: 1 }, { b: 2 }), "b")
    ];
    for (const make of views) {
      const sealed = make();
      const before = Reflect.getPrototypeOf(sealed);
      expect(Reflect.preventExtensions(sealed)).toBe(true);
      expect(Reflect.getPrototypeOf(sealed)).toBe(before);
      const replaced = make();
      const proto = {};
      expect(Reflect.setPrototypeOf(replaced, proto)).toBe(true);
      expect(Reflect.getPrototypeOf(replaced)).toBe(proto);
    }
  });

  it("asks a foreign proxy after a function source once per read", () => {
    let asked = 0;
    const foreign: any = new Proxy(
      {},
      {
        has(_, key) {
          if (key === "a") asked++;
          return key === $PROXY;
        }
      }
    );
    const m: any = merge(() => ({ a: 1 }), foreign);
    expect(m.a).toBe(1);
    expect(asked).toBe(1);
  });

  // Not an Object.prototype name, so #5559 leaves it alone: the first reads
  // take a value before they ask `in`, the table holds own keys only.
  it("a get-only proxy's computed value still answers until the table is built", () => {
    let calls = 0;
    const computed: any = new Proxy(
      {},
      {
        get(target, key, receiver) {
          if (key !== "label") return Reflect.get(target, key, receiver);
          calls++;
          return "localized";
        }
      }
    );
    const m: any = merge({ label: "default" }, computed);
    expect(m.label).toBe("localized");
    expect(calls).toBe(1);
    expect(m.toString).toBe(Object.prototype.toString);
    expect(m.label).toBe("localized");
    expect(Object.keys(m)).toEqual(["label"]);
    expect(m.label).toBe("default");
    expect("label" in m).toBe(true);
    expect(calls).toBe(2);
  });

  it("a settled omit(merge(...)) asks its predicate only for an Object.prototype name", () => {
    const asked: PropertyKey[] = [];
    const settle = [
      (o: any) => void Object.keys(o),
      (o: any) => {
        for (let i = 0; i < 16; i++) void o.length;
      }
    ];
    for (const build of settle) {
      const o: any = omit(
        merge({ 0: "row", length: 1 }, { $internal: true }) as any,
        ((key: string) => {
          asked.push(key);
          return key.startsWith("$");
        }) as any
      );
      build(o);
      expect((viewOf(o) as any).table).toBeInstanceOf(Map);
      asked.length = 0;
      expect(o[Symbol.iterator]).toBeUndefined();
      expect(Symbol.iterator in o).toBe(false);
      expect(Array.from(o)).toEqual(["row"]);
      expect(o.missing).toBeUndefined();
      expect("missing" in o).toBe(false);
      expect(o.$internal).toBeUndefined();
      expect("$internal" in o).toBe(false);
      expect(asked).toEqual([]);
      expect(o.toString).toBe(Object.prototype.toString);
      expect("toString" in o).toBe(true);
      expect(asked).toEqual(["toString", "toString"]);
    }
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
