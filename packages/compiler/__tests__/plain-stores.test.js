// The plain-store pass: `createStore(value)` where the value cannot be a function.

const { transform, transformPlainStores, transformPlainStoresAsync } = require("../index");

const IMPORT = 'import { createStore } from "solid-js";\n';

function plain(code, filename = "input.ts") {
  return transformPlainStores(code, { filename }).code;
}

// Declarations before the call, then the call's first argument.
const PROVEN = [
  ["", "{ a: 1 }"],
  ["", "{ ...unknown }"],
  ["", "[1, 2]"],
  ["", "[...list]"],
  ["", "({ a: 1 })"],
  ["", "{ a: 1 } as State"],
  ["", "[] satisfies State"],
  ["", "([] as State)!"],
  ["", "flag ? { a: 1 } : []"],
  ["", "flag ? null : { a: 1 }"],
  ["", "flag && { a: 1 }"],
  ["", "fn && { a: 1 }"],
  ["", "null ?? { a: 1 }"],
  ["", "undefined || []"],
  ["", "Array.from({ length: 2 }, (_, i) => i)"],
  ["", "Array.of(1, 2)"],
  ["", "Object.fromEntries([['a', 1]])"],
  ["", "Object.assign({}, unknown)"],
  ["", "structuredClone(unknown)"],
  ["", "JSON.parse('{}')"],
  ["", "[1, 2].map(n => ({ n }))"],
  ["", "Array.from(list).filter(Boolean).slice(0, 1)"],
  ["const initial = { a: 1 };", "initial"],
  ["const initial = { a: 1 }; const other = initial as State;", "other"],
  ["const rows = [1, 2];", "rows.map(n => ({ n }))"],
  ["const rows = [1, 2];", "[...rows].reverse()"],
  ["function make() { return { a: 1 }; }", "make()"],
  ["function make() { if (flag) return; return []; }", "make()"],
  ["const make = () => ({ a: 1 });", "make()"],
  ["const make = () => { try { return JSON.parse('{}'); } catch { return {}; } };", "make()"],
  ["const make = function () { return [() => 1]; };", "make()"],
  ["const make = () => { const inner = () => { return fn; }; return { inner }; };", "make()"],
  ["const make = () => { function inner() { return fn; } return { inner }; };", "make()"],
  ["const make = () => [1]; const rows = make();", "rows.map(n => n)"],
  ["", "(() => { return { a: 1 }; })()"]
];

const LEFT = [
  ["", "fn"],
  ["", "() => ({ a: 1 })"],
  ["", "function () {}"],
  ["", "unknown"],
  ["", "(unknown as State)"],
  ["", "holder.value"],
  ["", "holder.make()"],
  ["", "flag ? fn : { a: 1 }"],
  ["", "flag ? { a: 1 } : unknown"],
  ["", "fn || { a: 1 }"],
  ["", "fn ?? []"],
  ["", "[] && fn"],
  ["", "Object.assign(fn, { a: 1 })"],
  ["", "Object.assign(...[fn])"],
  ["", "JSON.parse('1', () => fn)"],
  ["", "JSON.parse(...['1', () => fn])"],
  ["", "[fn].find(Boolean)"],
  ["", "[fn].pop()"],
  ["", "Object.assign([], { map: () => fn }).map()"],
  ["", "list.map(n => n)"],
  ["", "new Holder()"],
  ["", "class {}"],
  ["let initial = { a: 1 }; initial = fn;", "initial"],
  ["let initial = { a: 1 };", "initial"],
  ["const { initial = {} } = { initial: fn };", "initial"],
  ["const [initial] = [fn];", "initial"],
  ["const make = () => fn;", "make()"],
  ["const make = () => () => ({ a: 1 });", "make()"],
  ["const make = () => ({ a: 1 });", "make"],
  ["const make = () => ({ a: 1 }); make();", "make"],
  ["function make() { return { a: 1 }; } make = () => fn;", "make()"],
  ["function make() { if (flag) return {}; return fn; }", "make()"],
  ["function make() { if (flag) { return fn; } return {}; }", "make()"],
  ["async function make() { return {}; }", "make()"],
  ["function* make() { return {}; }", "make()"],
  ["function make(value) { return value; }", "make(fn)"],
  ["function make(n) { return n ? make(n - 1) : {}; }", "make(1)"],
  ["const Array = { from: () => fn };", "Array.from([])"],
  ["const structuredClone = () => fn;", "structuredClone({})"],
  ["const undefined_ = fn;", "undefined_"]
];

describe("transformPlainStores", () => {
  describe("what is proven", () => {
    it.each(PROVEN)("%s createStore(%s)", (setup, argument) => {
      const out = plain(`${IMPORT}${setup}\nexport const s = createStore(${argument});\n`);
      expect(out).toContain("export const s = _$createPlainStore(");
      expect(out).not.toMatch(/\bcreateStore\(/);
    });
  });

  describe("what is left alone", () => {
    it.each(LEFT)("%s createStore(%s)", (setup, argument) => {
      const code = `${IMPORT}${setup}\nexport const s = createStore(${argument});\n`;
      expect(plain(code)).toBe(code);
    });

    it.each([
      ["a spread first argument", "createStore(...args);"],
      ["no argument", "createStore();"],
      ["an optional call", "createStore?.({});"],
      ["the function as a value", "export const make = createStore; use(createStore);"],
      ["a re-export", 'export { createStore } from "solid-js";'],
      ["a parameter of that name", "function f(createStore) { return createStore({}); }"],
      ["another object's method", "api.createStore({});"]
    ])("%s", (_, body) => {
      const code = `${IMPORT}${body}\n`;
      expect(plain(code)).toBe(code);
    });

    it.each([
      ["another library's createStore", 'import { createStore } from "redux";\ncreateStore({});\n'],
      [
        "Solid 1's store entry",
        'import { createStore } from "solid-js/store";\ncreateStore({});\n'
      ],
      [
        "a local createStore",
        'import "solid-js";\nconst createStore = v => v;\ncreateStore({});\n'
      ],
      [
        "the other store functions",
        'import { createOptimisticStore, createProjection } from "solid-js";\n' +
          "createOptimisticStore({});\ncreateProjection(() => {}, {});\n"
      ]
    ])("%s", (_, code) => {
      expect(plain(code)).toBe(code);
    });
  });

  // The pass must never call a function a value, so ask the engine too.
  it("never rewrites a call whose argument is a function when it runs", () => {
    const strip = code =>
      code
        .replace(/^import .*\n/gm, "")
        .replace("export const s =", "return")
        .replace(/ as State| satisfies State|\)!/g, m => (m === ")!" ? ")" : ""));
    const run = (setup, argument, flag) => {
      const out = plain(`${IMPORT}${setup}\nexport const s = createStore(${argument});\n`);
      const fn = () => {};
      const scope = {
        flag,
        fn,
        unknown: { u: 1 },
        list: [1, 2],
        holder: { value: 1, make: () => fn },
        Holder: class {},
        createStore: value => ["left", typeof value],
        _$createPlainStore: value => ["plain", typeof value]
      };
      return new Function(...Object.keys(scope), strip(out))(...Object.values(scope));
    };
    let ran = 0;
    for (const [setup, argument] of [...PROVEN, ...LEFT])
      for (const flag of [true, false]) {
        let result;
        try {
          result = run(setup, argument, flag);
        } catch (error) {
          // `make = …` over a function declaration is legal; nothing else throws.
          throw new Error(`${setup} createStore(${argument}): ${error.message}`);
        }
        ran++;
        if (result[0] === "plain") expect(result[1]).not.toBe("function");
      }
    expect(ran).toBe(2 * (PROVEN.length + LEFT.length));
  });

  describe("the rewrite", () => {
    it("adds the name to the import the call used and keeps the other arguments", () => {
      expect(
        plain(
          'import "./first";\nimport { createSignal, createStore } from "solid-js";\n' +
            "const [s, set] = createStore<State>({ a: 1 }, { shallow: true });\n"
        )
      ).toBe(
        'import "./first";\n' +
          'import { createSignal, createStore, createPlainStore as _$createPlainStore } from "solid-js";\n' +
          "const [s, set] = _$createPlainStore<State>({ a: 1 }, { shallow: true });\n"
      );
    });

    it("leaves the calls it cannot prove beside those it can", () => {
      const out = plain(
        `${IMPORT}const make = () => ({ a: 1 });\ncreateStore(make());\ncreateStore(make);\ncreateStore(make, {});\n`
      );
      expect(out).toContain("_$createPlainStore(make());");
      expect(out).toContain("\ncreateStore(make);");
      expect(out).toContain("\ncreateStore(make, {});");
    });

    it("follows an alias and a namespace", () => {
      const out = plain(
        'import { createStore as store } from "@solidjs/signals";\nimport * as Solid from "solid-js";\n' +
          "store([]);\nSolid.createStore([]);\nSolid.createStore(() => []);\n"
      );
      expect(out).toBe(
        'import { createStore as store, createPlainStore as _$createPlainStore } from "@solidjs/signals";\n' +
          'import * as Solid from "solid-js";\n' +
          "_$createPlainStore([]);\nSolid.createPlainStore([]);\nSolid.createStore(() => []);\n"
      );
    });

    it("gives each import declaration its own name, in source order", () => {
      const code =
        'import { createStore as a } from "@solidjs/signals";\nimport { createStore as b } from "solid-js";\n' +
        "b({});\na({});\n";
      const out = plain(code);
      expect(out).toContain('createPlainStore as _$createPlainStore } from "@solidjs/signals"');
      expect(out).toContain('createPlainStore as _$createPlainStore1 } from "solid-js"');
      expect(out).toContain("_$createPlainStore1({});\n_$createPlainStore({});");
      for (let i = 0; i < 20; i++) expect(plain(code)).toBe(out);
    });

    it("avoids a name the module already has", () => {
      const out = plain(`${IMPORT}const _$createPlainStore = 1;\ncreateStore({});\n`);
      expect(out).toContain("createPlainStore as _$createPlainStore1");
      expect(out).toContain("\n_$createPlainStore1({});");
    });

    it("finds nothing more to do on its own output", () => {
      const out = plain(`${IMPORT}createStore({});\n`);
      expect(plain(out)).toBe(out);
    });

    it("reaches calls nested in components, classes and other calls", () => {
      const out = plain(
        `${IMPORT}function App() { const [s] = createStore({}); return <p>{s.a}</p>; }\n` +
          "class Model { state = createStore([]); }\nuse(createStore({ inner: createStore([]) }));\n",
        "input.tsx"
      );
      expect(out.match(/_\$createPlainStore\(/g)).toHaveLength(4);
      expect(out).toContain("<p>{s.a}</p>");
    });

    it("keeps the comments bundlers read", () => {
      const out = plain(
        `${IMPORT}createStore({});\nimport(/* @vite-ignore */ url);\nexport const x = /* @__PURE__ */ make();\n`
      );
      expect(out).toContain("/* @vite-ignore */");
      expect(out).toContain("/* @__PURE__ */ make()");
    });

    it.each(["dom", "ssr"])("feeds the %s JSX transform", generate => {
      const out = transform(
        plain(`${IMPORT}export const App = () => <p>{createStore({ a: 1 })[0].a}</p>;\n`, "a.tsx"),
        { filename: "a.tsx", generate }
      ).code;
      expect(out).toContain("createPlainStore as _$createPlainStore");
      expect(out).toContain("_$createPlainStore({ a: 1 })[0].a");
    });
  });

  describe("the API", () => {
    const CODE = `${IMPORT}createStore({});\n`;

    it("validates its arguments", () => {
      expect(() => transformPlainStores(null)).toThrow(/expects source code as a string/);
      expect(() => transformPlainStores(CODE, [])).toThrow(
        /transformPlainStores\(\) expects options to be an object/
      );
      expect(() => transformPlainStores(CODE, { root: "/" })).toThrow(/unknown option `root`/);
      expect(() => transformPlainStores(CODE, { filename: 1 })).toThrow(
        /`filename` option must be a string/
      );
      expect(() => transformPlainStores(CODE, { sourceMap: "yes" })).toThrow(
        /`sourceMap` option must be boolean/
      );
    });

    it("needs no filename and reports syntax errors", () => {
      expect(transformPlainStores(CODE).code).toContain("_$createPlainStore({})");
      expect(() => transformPlainStores(`${IMPORT}const = ;`)).toThrow();
    });

    it("maps a rewritten call back to its source, and only when asked", () => {
      expect(transformPlainStores(CODE, { filename: "src/a.ts" }).map).toBeNull();
      const { map } = transformPlainStores(CODE, { filename: "src/a.ts", sourceMap: true });
      expect(JSON.parse(map).sources).toContain("src/a.ts");
      const untouched = `${IMPORT}createStore(fn);\n`;
      expect(transformPlainStores(untouched, { filename: "src/a.ts", sourceMap: true })).toEqual({
        code: untouched,
        map: null
      });
    });

    it("transformPlainStoresAsync matches the sync output", async () => {
      expect(await transformPlainStoresAsync(CODE, { filename: "a.ts" })).toEqual(
        transformPlainStores(CODE, { filename: "a.ts" })
      );
      await expect(transformPlainStoresAsync(null)).rejects.toThrow(/source code as a string/);
    });
  });
});
