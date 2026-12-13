const { transform } = require("../index");
const fs = require("fs");
const path = require("path");

const babelDomFixtures = path.resolve(__dirname, "../../babel-plugin/test/__dom_fixtures__");
const coveragePragmasDir = path.resolve(
  __dirname,
  "../../babel-plugin/test/__shared_fixtures__/coveragePragmas"
);
const coveragePragmas = require(path.join(coveragePragmasDir, "expected"));

function readFixture(name) {
  return fs.readFileSync(path.join(babelDomFixtures, name, "code.js"), "utf8");
}

describe("@solidjs/compiler transform", () => {
  it("lowers a simple native JSX element to a DOM template call", () => {
    const result = transform('const view = <div id="main">Hello</div>;', {
      filename: "input.jsx",
      moduleName: "r-dom"
    });

    expect(result.code).toContain('import { template as _$template } from "r-dom";');
    expect(result.code).toContain("const view = _tmpl$();");
    expect(result.code).toContain("/* @__PURE__ */ _$template");
    expect(result.code).toContain("_$template(`<div id=main>Hello`)");
  });

  it("defaults moduleName to @solidjs/web and builtIns to the Solid control-flow set", () => {
    const result = transform("const view = <For each={list}>{item => item}</For>;", {
      filename: "input.jsx"
    });

    expect(result.code).toContain('from "@solidjs/web"');
    expect(result.code).toContain("For as _$For");
  });

  it("can preserve last closing tags when configured", () => {
    const result = transform('const view = <div id="main">Hello</div>;', {
      filename: "input.jsx",
      moduleName: "r-dom",
      omitLastClosingTag: false
    });

    expect(result.code).toContain("_$template(`<div id=main>Hello</div>`)");
  });

  it("lowers dynamic text children through insert", () => {
    const result = transform("const view = <div>Hello {name}</div>;", {
      filename: "input.jsx",
      moduleName: "r-dom"
    });

    expect(result.code).toContain('import { insert as _$insert } from "r-dom";');
    expect(result.code).toContain("_$insert(_el$, name, null);");
  });

  it("memoizes dynamic conditional DOM child predicates by default", () => {
    const result = transform("const view = <div>{state.dynamic ? good() : bad}</div>;", {
      filename: "input.jsx",
      moduleName: "r-dom"
    });

    expect(result.code).toContain('import { memo as _$memo } from "r-dom";');
    expect(result.code).toContain("var _c$ = _$memo");
    expect(result.code).toContain("return !!state.dynamic;");
    expect(result.code).toContain("return _c$() ? good() : bad;");
    expect(result.code).toContain("_$insert(_el$, (() =>");
  });

  it("wraps dynamic DOM child expressions without memoized predicates", () => {
    const optional = transform('const view = <div>{state?.dynamic ? "a" : "b"}</div>;', {
      filename: "input.jsx",
      moduleName: "r-dom"
    });
    expect(optional.code).toContain('return state?.dynamic ? "a" : "b";');
    expect(optional.code).toContain("_$insert(_el$, () =>");

    const nested = transform("const view = <div>{state.dynamic ?? <Comp />}</div>;", {
      filename: "input.jsx",
      moduleName: "r-dom"
    });
    expect(nested.code).toContain('import { createComponent as _$createComponent } from "r-dom";');
    expect(nested.code).toContain("return state.dynamic ?? _$createComponent(Comp, {});");
  });

  it("lowers a simple component to createComponent", () => {
    const result = transform('<Child name="Jake" />;', {
      filename: "input.jsx",
      moduleName: "r-dom"
    });

    expect(result.code).toContain('import { createComponent as _$createComponent } from "r-dom";');
    expect(result.code).toContain('_$createComponent(Child, { name: "Jake" });');
  });

  it.each(["dom", "ssr", "universal"])(
    "carries authored coverage pragmas onto %s component children getters",
    generate => {
      const result = transform(fs.readFileSync(path.join(coveragePragmasDir, "code.js"), "utf8"), {
        filename: "coveragePragmas.jsx",
        moduleName: "r-dom",
        // `<Show>` stands in for any component here: keep it a component.
        lowerShow: false,
        generate
      });

      expect(coveragePragmas.pragmasByExport(result.code)).toEqual(
        coveragePragmas.expectedFor(generate)
      );
    }
  );

  it("memoizes dynamic conditional component props by default", () => {
    const result = transform("const view = <Comp render={state.dynamic ? good() : bad} />;", {
      filename: "input.jsx",
      moduleName: "r-dom"
    });

    expect(result.code).toContain('import { memo as _$memo } from "r-dom";');
    expect(result.code).toContain("get render()");
    expect(result.code).toContain("_$memo(() =>");
    expect(result.code).toContain("return !!state.dynamic;");
    expect(result.code).toContain("() ? good() : bad");
  });

  it("memoizes dynamic fragment expressions by default", () => {
    const result = transform("const view = <>{state.dynamic}</>;", {
      filename: "input.jsx",
      moduleName: "r-dom"
    });

    expect(result.code).toContain('import { memo as _$memo } from "r-dom";');
    expect(result.code).toContain("const view = _$memo");
    expect(result.code).toContain("return state.dynamic;");
  });

  it("memoizes dynamic entries inside component child arrays", () => {
    const result = transform("const view = <Comp><div />{state.dynamic}</Comp>;", {
      filename: "input.jsx",
      moduleName: "r-dom"
    });

    expect(result.code).toContain('import { memo as _$memo } from "r-dom";');
    expect(result.code).toContain("get children()");
    expect(result.code).toContain("_$memo(() =>");
    expect(result.code).toContain("return state.dynamic;");
  });

  it("pre-evaluates component call refs for applyRef fallback", () => {
    const result = transform("const view = <Child ref={factory()} />;", {
      filename: "input.jsx",
      moduleName: "r-dom"
    });

    expect(result.code).toContain('import { applyRef as _$applyRef } from "r-dom";');
    expect(result.code).toContain("var _ref$ = factory();");
    expect(result.code).toContain("ref(r$)");
    expect(result.code).toContain("_$applyRef(_ref$, r$)");
  });

  it("drops optional component refs without emitting applyRef", () => {
    const result = transform("const view = <Child ref={binding?.[key]} />;", {
      filename: "input.jsx",
      moduleName: "r-dom"
    });

    expect(result.code).not.toContain("_$applyRef");
    expect(result.code).toContain("_$createComponent(Child, {})");
  });

  it("keeps component refs written behind TypeScript casts", () => {
    const source = `
      const setRef = el => {};
      const a = <Comp ref={[setRef, props.ref] as any} role="x" />;
      const b = <Comp ref={setRef as any} />;
      const c = <Comp ref={props.ref!} />;
      const d = <Comp ref={props.ref satisfies any} />;
      const e = <Comp ref={factory() as any} />;
      `;

    for (const generate of ["dom", "ssr", "universal"]) {
      const { code } = transform(source, {
        filename: "cast-refs.tsx",
        moduleName: "r-dom",
        generate
      });

      expect(code).toContain("ref: [setRef, props.ref],");
      expect(code).toContain("{ ref: setRef }");
      expect(code).toContain("props.ref = r$");
      expect(code.match(/var _ref\$\d* = props\.ref;/g)).toHaveLength(2);
      expect(code).toMatch(/var _ref\$\d* = factory\(\);/);
      expect(code).not.toContain(" as any");
      expect(code).not.toContain("satisfies");
      expect(code).not.toContain("props.ref!");
    }

    const elements = `
      let myRef;
      const a = <view ref={myRef as any} />;
      const b = <view ref={props.ref!} />;
      `;

    for (const generate of ["dom", "universal"]) {
      const { code } = transform(elements, {
        filename: "cast-refs.tsx",
        moduleName: "r-dom",
        generate
      });

      expect(code).toMatch(/var _ref\$\d* = myRef;/);
      expect(code).toMatch(/var _ref\$\d* = props\.ref;/);
      expect(code).toContain(": myRef = _el$;");
      expect(code).toContain(": props.ref = _el$2;");
      expect(code).not.toContain(" as any");
      expect(code).not.toContain("props.ref!");
    }
  });

  it("covers the static subset of the Babel simpleElements fixture", () => {
    const result = transform(
      'const template = <div id="main"><style>{"div { color: red; }"}</style><h1>Welcome</h1><label for={"entry"}>Edit:</label><input id="entry" type="text" /></div>;',
      {
        filename: "simpleElements.jsx",
        moduleName: "r-dom"
      }
    );

    expect(result.code).toContain("<style>div { color: red; }</style>");
    expect(result.code).toContain("<h1>Welcome</h1>");
    expect(result.code).toContain("<label for=entry>Edit:</label>");
    expect(result.code).toContain("<input id=entry type=text>");
  });

  it("covers basic textInterpolation dynamic text cases", () => {
    const result = transform("const trailingExpr = <span>Hello {name}</span>;", {
      filename: "textInterpolation.jsx",
      moduleName: "r-dom"
    });

    expect(result.code).toContain("_$template(`<span>Hello `)");
    expect(result.code).toContain("_$insert(_el$, name, null);");
  });

  it("serializes the current static DOM attribute subset", () => {
    const result = transform("<input disabled value={'saved'} maxLength={12} />;", {
      filename: "static-attributes.jsx",
      moduleName: "r-dom"
    });

    expect(result.code).toContain("<input disabled value=saved maxLength=12>");
    expect(result.code).not.toContain("</input>");
  });

  it("assigns static select values through the DOM property", () => {
    const result = transform(
      `
        const stringAttribute = <select value="2"><option value="2">Two</option></select>;
        const stringExpression = <select value={"2"}><option value="2">Two</option></select>;
        const numberExpression = <select value={2}><option value="2">Two</option></select>;
        const multipleString = <select multiple value="2"><option value="2">Two</option></select>;
        const multipleArray = <select multiple value={["1", "2"]}><option value="2">Two</option></select>;
        const dynamicChildren = <select value="2">{options()}</select>;
      `,
      {
        filename: "static-select-value.jsx",
        moduleName: "r-dom"
      }
    );

    expect(result.code).not.toMatch(/_\$template\(`<select value=/);
    expect(result.code).not.toMatch(/queueMicrotask/);
    expect(result.code.match(/_\$setProperty\(/g)).toHaveLength(6);
    expect(result.code).toMatch(/_\$setProperty\([^)]*"value", \["1", "2"\]\)/);
    expect(result.code.indexOf("_$setProperty")).toBeLessThan(result.code.indexOf("_$insert("));
  });

  it("compiles the supported simpleElements fixture subset from Babel sources", () => {
    const source = readFixture("simpleElements");
    const subset = source.slice(
      source.indexOf("const template2"),
      source.indexOf("const template3")
    );
    const result = transform(subset, {
      filename: "simpleElements.jsx",
      moduleName: "r-dom"
    });

    expect(result.code).toContain("<span><a></a></span><span>");
  });

  it("compiles the supported textInterpolation fixture subset from Babel sources", () => {
    const source = readFixture("textInterpolation");
    const subset = source
      .split("\n")
      .filter(line => line.startsWith("const trailingExpr"))
      .join("\n");
    const result = transform(subset, {
      filename: "textInterpolation.jsx",
      moduleName: "r-dom"
    });

    expect(result.code).toContain("<span>Hello ");
    expect(result.code).toContain("_$insert(_el$, name, null);");
  });

  it("returns a source map when requested", () => {
    const result = transform("const view = <div>Hello</div>;", {
      filename: "source-map.jsx",
      moduleName: "r-dom",
      sourceMap: true
    });

    expect(result.map).toEqual(expect.any(String));
    expect(JSON.parse(result.map).sources).toContain("source-map.jsx");
  });

  it("accepts Solid-compatible Babel option defaults that do not change output", () => {
    const result = transform("const view = <div>Hello</div>;", {
      filename: "input.jsx",
      moduleName: "r-dom",
      delegateEvents: true,
      delegatedEvents: [],
      requireImportSource: false,
      wrapConditionals: true,
      contextToCustomElements: true,
      staticMarker: "@static",
      effectWrapper: "effect",
      memoWrapper: "memo",
      validate: true,
      inlineStyles: true
    });

    expect(result.code).toContain("_$template(`<div>Hello`)");
  });

  it("supports requireImportSource gating", () => {
    const matching = transform("/** @jsxImportSource r-dom */\nconst view = <div />;", {
      filename: "input.jsx",
      moduleName: "r-dom",
      requireImportSource: "r-dom"
    });
    expect(matching.code).toContain("_$template(`<div>`)");

    const mismatched = "/** @jsxImportSource other */\nconst view = <div />;";
    expect(
      transform(mismatched, {
        filename: "input.jsx",
        moduleName: "r-dom",
        requireImportSource: "r-dom"
      }).code
    ).toBe(mismatched);

    const absent = "const view = <div />;";
    expect(
      transform(absent, {
        filename: "input.jsx",
        moduleName: "r-dom",
        requireImportSource: "r-dom"
      }).code
    ).toBe(absent);
  });

  it("supports custom static markers for component props", () => {
    const result = transform(
      "const view = <Comp value={/*@once*/ state.value} other={state.other} />;",
      {
        filename: "input.jsx",
        moduleName: "r-dom",
        staticMarker: "@once"
      }
    );

    expect(result.code).toContain("value: /*@once*/ state.value");
    expect(result.code).toContain("get other()");
  });

  it("only treats a comment that is exactly the custom static marker as the marker", () => {
    const result = transform(
      "const view = <Comp value={/* runs more than once */ state.value} />;",
      {
        filename: "input.jsx",
        moduleName: "r-dom",
        staticMarker: "once"
      }
    );

    expect(result.code).toContain("get value()");
  });

  it("accepts validate false as an output-preserving option", () => {
    const result = transform("<button onClick={() => click()} />", {
      filename: "input.jsx",
      moduleName: "r-dom",
      hydratable: true,
      validate: false
    });

    expect(result.code).toContain("_$runHydrationEvents();");
    expect(result.code).toContain('_$delegateEvents(["click"]);');
  });

  it("supports opting out of delegated DOM events", () => {
    const result = transform("<button onClick={() => increment()} />", {
      filename: "input.jsx",
      moduleName: "r-dom",
      delegateEvents: false
    });

    expect(result.code).not.toContain("_$delegateEvents");
    expect(result.code).not.toContain("_$$click");
    expect(result.code).toContain('_el$.addEventListener("click",');
  });

  it("supports adding custom delegated DOM events", () => {
    const result = transform("<button onChange={() => changed()} />", {
      filename: "input.jsx",
      moduleName: "r-dom",
      delegatedEvents: ["change"]
    });

    expect(result.code).toContain('import { delegateEvents as _$delegateEvents } from "r-dom";');
    expect(result.code).toContain("_el$._$$change =");
    expect(result.code).toContain('_$delegateEvents(["change"]);');
  });

  it("supports preserving static attribute quotes", () => {
    const result = transform('<input id="entry" type="text" />', {
      filename: "input.jsx",
      moduleName: "r-dom",
      omitQuotes: false
    });

    expect(result.code).toContain('_$template(`<input id="entry"type="text">`)');
  });

  it("supports preserving spacing between quoted static attributes", () => {
    const result = transform('<input id="entry" type="text" />', {
      filename: "input.jsx",
      moduleName: "r-dom",
      omitQuotes: false,
      omitAttributeSpacing: false
    });

    expect(result.code).toContain('_$template(`<input id="entry" type="text">`)');
  });

  it("supports disabling inline style template serialization", () => {
    const result = transform('<div style="color: red" />', {
      filename: "input.jsx",
      moduleName: "r-dom",
      inlineStyles: false
    });

    expect(result.code).toContain('import { style as _$style } from "r-dom";');
    expect(result.code).toContain('import { effect as _$effect } from "r-dom";');
    expect(result.code).toContain("_$template(`<div>`)");
    // Babel converts JSX string styles to template literals before wrapping.
    expect(result.code).toContain("return `color: red`;");
    expect(result.code).toContain("_$style(_el$, _v$, _$p);");
  });

  it("supports disabling the effect wrapper for dynamic DOM setters", () => {
    const result = transform("<div title={state.title} class={state.className} />", {
      filename: "input.jsx",
      moduleName: "r-dom",
      effectWrapper: false
    });

    expect(result.code).not.toContain("_$effect");
    expect(result.code).toContain('_$setAttribute(_el$, "title", state.title);');
    expect(result.code).toContain("_$className(_el$, state.className);");
  });

  it("supports custom effect and memo wrapper import names", () => {
    const result = transform("<div title={state.title}>{state.cond ? good() : bad}</div>", {
      filename: "input.jsx",
      moduleName: "r-dom",
      effectWrapper: "createRenderEffect",
      memoWrapper: "createMemo"
    });

    expect(result.code).toContain(
      'import { createRenderEffect as _$createRenderEffect } from "r-dom";'
    );
    expect(result.code).toContain('import { createMemo as _$createMemo } from "r-dom";');
    expect(result.code).toContain("_$createRenderEffect(() =>");
    expect(result.code).toContain("_$createMemo(() =>");
    expect(result.code).not.toContain("_$effect");
    expect(result.code).not.toContain("_$memo(");
  });

  it("supports wrapperless condition and memo options as a pair", () => {
    const conditional = transform("<div>{state.dynamic ? good() : bad}</div>", {
      filename: "input.jsx",
      moduleName: "r-dom",
      wrapConditionals: false,
      memoWrapper: false
    });
    expect(conditional.code).not.toContain("_$memo");
    expect(conditional.code).toContain("return state.dynamic ? good() : bad;");
    expect(conditional.code).toContain("_$insert(_el$, () =>");

    const fragment = transform("const view = <>{state.dynamic}</>;", {
      filename: "input.jsx",
      moduleName: "r-dom",
      wrapConditionals: false,
      memoWrapper: false
    });
    expect(fragment.code).toContain("const view = () =>");
    expect(fragment.code).toContain("return state.dynamic;");
    expect(fragment.code).not.toContain("_$memo");
  });

  it("supports unpaired wrapperless condition and memo options", () => {
    // `wrapConditionals: false` alone matches Babel (memo still wraps
    // fragment children).
    const conditional = transform("<div>{state.dynamic ? good() : bad}</div>", {
      filename: "input.jsx",
      moduleName: "r-dom",
      wrapConditionals: false
    });
    expect(conditional.code).toContain("return state.dynamic ? good() : bad;");

    // `memoWrapper: false` alone compiles memo-less in both compilers —
    // conditions keep their hoisted thunk without the memo wrap.
    const fragment = transform("const v = <>{state.dynamic ? good() : bad}</>;", {
      filename: "input.jsx",
      moduleName: "r-dom",
      memoWrapper: false
    });
    expect(fragment.code).not.toContain("_$memo");
  });

  it("skips files without the requireImportSource pragma, verbatim", () => {
    const source = "const view = <div>{x()}</div>;";
    const result = transform(source, {
      filename: "input.jsx",
      moduleName: "r-dom",
      requireImportSource: "my-lib"
    });

    expect(result.code).toBe(source);
    expect(result.map).toBeNull();
  });

  it("transforms files carrying the requireImportSource pragma", () => {
    const source = "/* @jsxImportSource my-lib */\nconst view = <div>{x()}</div>;";
    const result = transform(source, {
      filename: "input.jsx",
      moduleName: "r-dom",
      requireImportSource: "my-lib"
    });

    expect(result.code).toContain("_$template");

    // A different source in the pragma doesn't match.
    const other = transform(source, {
      filename: "input.jsx",
      moduleName: "r-dom",
      requireImportSource: "other-lib"
    });
    expect(other.code).toBe(source);
  });

  it("captures owner context for custom elements by default (Solid/Babel parity)", () => {
    const result = transform("const view = <my-element />;", {
      filename: "input.jsx",
      moduleName: "r-dom"
    });

    expect(result.code).toContain('import { getOwner as _$getOwner } from "r-dom";');
    expect(result.code).toContain("_$template(`<my-element>`, 1)");
    expect(result.code).toContain("_el$._$owner = _$getOwner();");
  });

  it("skips custom element owner context when opted out", () => {
    const result = transform("const view = <my-element />;", {
      filename: "input.jsx",
      moduleName: "r-dom",
      contextToCustomElements: false
    });

    expect(result.code).not.toContain("_$getOwner");
    expect(result.code).not.toContain("_$owner");
    expect(result.code).toContain("_$template(`<my-element>`, 1)");
  });

  it("rejects unknown options before native option conversion", () => {
    expect(() =>
      transform("const view = <div />;", {
        filename: "input.jsx",
        moduleName: "r-dom",
        notARealOption: true
      })
    ).toThrow(/unknown option `notARealOption`/);
  });

  it("sourceNames takes a boolean or a per-kind object, and rejects anything else", () => {
    const code = "const view = <div class={cls()}><Home /></div>;";
    const opts = { filename: "input.jsx", moduleName: "r-dom" };
    const label = '_$createComponent(Home, {}, "Home")';
    const binding = '{ name: "div.class" }';

    // `true` turns the `locations` kind on too: the label gains its
    // `file:line:col`, the options literal a `loc` after `name`.
    const every = transform(code, { ...opts, sourceNames: true }).code;
    expect(every).toContain('_$createComponent(Home, {}, "Home", "input.jsx:1:33")');
    expect(every).toContain('name: "div.class",\n\tloc: "input.jsx:1:19"');
    const components = transform(code, { ...opts, sourceNames: { components: true } }).code;
    expect(components).toContain(label);
    expect(components).not.toContain(binding);
    const bindings = transform(code, { ...opts, sourceNames: { bindings: true } }).code;
    expect(bindings).not.toContain('"Home"');
    expect(bindings).toContain(binding);
    for (const off of [false, {}, { components: false, bindings: false }]) {
      const plain = transform(code, { ...opts, sourceNames: off }).code;
      expect(plain).not.toContain('"Home"');
      expect(plain).not.toContain("name:");
    }

    expect(() => transform(code, { ...opts, sourceNames: "components" })).toThrow(
      /`sourceNames` option must be boolean or an object/
    );
    expect(() => transform(code, { ...opts, sourceNames: { owners: true } })).toThrow(
      /unknown `sourceNames` kind `owners`/
    );
    expect(() => transform(code, { ...opts, sourceNames: { components: 1 } })).toThrow(
      /`sourceNames.components` must be boolean/
    );
    expect(() => transform(code, { ...opts, sourceNames: { bindings: "yes" } })).toThrow(
      /`sourceNames.bindings` must be boolean/
    );
    expect(() => transform(code, { ...opts, componentNames: true })).toThrow(
      /unknown option `componentNames`/
    );
  });

  // Same source and expectations as babel-plugin/test/dom-source-names.spec.js
  // "sourceNames defaults".
  it("sourceNames follows dev when unset; production output is byte-identical", () => {
    const code = "const view = <div class={cls()}><Home /></div>;";
    const opts = { filename: "input.jsx", moduleName: "r-dom" };
    const label = '_$createComponent(Home, {}, "Home")';
    const binding = 'name: "div.class"';

    // Every kind follows `dev`, `locations` included: the dev label carries
    // its `file:line:col`, the options literal a `loc` after `name`.
    const dev = transform(code, { ...opts, dev: true }).code;
    expect(dev).toContain('_$createComponent(Home, {}, "Home", "input.jsx:1:33")');
    expect(dev).toContain(binding);
    expect(dev).toContain('loc: "input.jsx:1:19"');

    const prod = transform(code, { ...opts, dev: false }).code;
    expect(prod).not.toContain('"Home"');
    expect(prod).not.toContain("name:");
    expect(prod).toBe(transform(code, opts).code);
    expect(prod).toBe(transform(code, { ...opts, dev: false, sourceNames: false }).code);
    expect(prod).toBe(transform(code, { ...opts, dev: false, sourceNames: {} }).code);

    const off = transform(code, { ...opts, dev: true, sourceNames: false }).code;
    expect(off).not.toContain('"Home"');
    expect(off).not.toContain("name:");
    const picked = transform(code, { ...opts, dev: true, sourceNames: { components: false } }).code;
    expect(picked).not.toContain('"Home"');
    expect(picked).toContain(binding);
    const prodPicked = transform(code, { ...opts, sourceNames: { components: true } }).code;
    expect(prodPicked).toContain(label);
    expect(prodPicked).not.toContain(binding);
  });

  it("rejects unsupported dynamic renderer config instead of ignoring it", () => {
    expect(() =>
      transform("const view = <div />;", {
        filename: "input.jsx",
        moduleName: "r-custom",
        generate: "dynamic",
        renderers: [{ name: "universal", elements: ["div"], moduleName: "r-custom" }]
      })
    ).toThrow(/only support the `dom` renderer override/);

    expect(() =>
      transform("const view = <div />;", {
        filename: "input.jsx",
        moduleName: "r-custom",
        generate: "dynamic",
        renderers: [{ name: "dom", elements: ["div"], moduleName: "r-dom", extra: true }]
      })
    ).toThrow(/unknown renderer option `extra`/);
  });

  it("SSR escapes at element holes only; component children (sole, mixed, fragments) are values", () => {
    // Mirrors babel-plugin/test/defaults.spec.js: values flow to the hole
    // that inserts them; that hole's `_$escape` covers strings, array items
    // and what a function yields. Escaping the value too double-escapes.
    const ssr = src =>
      transform(src, { filename: "input.jsx", moduleName: "r-server", generate: "ssr" }).code;

    const sole = ssr("const view = <Comp>{state.dynamic}</Comp>;");
    expect(sole).toContain("return state.dynamic;");
    expect(sole).not.toContain("_$escape(");

    const mixed = ssr("const view = <Comp><div />{state.dynamic}</Comp>;");
    expect(mixed).toMatch(/_\$memo\(\(\) => \{\s*return state\.dynamic;\s*\}\)/);
    expect(mixed).not.toContain("_$escape(");

    const fragment = ssr("const view = <>{state.dynamic}<div /></>;");
    expect(fragment).toMatch(/_\$memo\(\(\) => \{\s*return state\.dynamic;\s*\}\)/);
    expect(fragment).not.toContain("_$escape(");

    const element = ssr("const view = <div>{state.dynamic}</div>;");
    expect(element).toContain("_$escape(state.dynamic)");

    // A single-expression fragment at a hole is a memo, not an escape-immune
    // node: the hole keeps its wrap (the runtime defers into the memo).
    const fragmentHole = ssr("const view = <div>{c ? <>{state.dynamic}</> : null}</div>;");
    expect(fragmentHole).toMatch(
      /_\$escape\(_\$memo\(\(\) => \{\s*return state\.dynamic;\s*\}\)\)/
    );

    // A single native element in a fragment is an `_$ssr` node — immune.
    const elementFragmentHole = ssr("const view = <div>{c ? <><span /></> : null}</div>;");
    expect(elementFragmentHole).toMatch(/c \? _\$ssr\(_tmpl\$2\) : _\$escape\(null\)/);
  });

  it("lowers static native JSX in SSR mode", () => {
    const result = transform('const view = <div id="main"><h1>Hello</h1></div>;', {
      filename: "input.jsx",
      moduleName: "r-server",
      generate: "ssr"
    });

    expect(result.code).toContain('import { ssr as _$ssr } from "r-server";');
    // Templates hoist to module scope like Babel's SSR output.
    expect(result.code).toContain('var _tmpl$ = "<div id=\\"main\\"><h1>Hello</h1></div>";');
    expect(result.code).toContain("const view = _$ssr(_tmpl$);");
  });

  it("scope-wraps deferred hydratable SSR child slots and keeps siblings eager", () => {
    const result = transform(
      `
      function OrderedParent(props) {
        return <section>{props.children}<OrderedSibling /></section>;
      }
      function OrderedSibling() {
        return <span>sibling</span>;
      }
      const view = <OrderedParent><span>child</span></OrderedParent>;
      `,
      {
        filename: "ordered.jsx",
        moduleName: "r-server",
        generate: "ssr",
        hydratable: true
      }
    );

    expect(result.code).toContain("return _$ssr(_tmpl$, _v$, _v$2, _v$3);");
    // StaticMemberExpression holes take an isStatic ternary so a plain
    // children value skips the scope (#5398); the getter path still scopes.
    expect(result.code).toContain('_$isStatic(props, "children")');
    expect(result.code).toContain("_$scope(() => {");
    expect(result.code).toContain("return _$escape(props.children);");
    // ...while component siblings stay eager (no orderedInsert thunking).
    expect(result.code).toContain("_$escape(OrderedSibling({}));");
  });

  it("scope-wraps bare function children in hydratable mode (both generates)", () => {
    // A function child never classifies as `dynamic` (the literal reads
    // nothing at template time), but at runtime it is a deferred hole exactly
    // like a call-shaped value — without a scope its owner ids drift across
    // async retry passes (#3068 follow-up).
    const source = `
      const a = <main>{() => <App />}</main>;
      const b = <main>{(() => <App />) as any}</main>;
      const c = <main children={() => <App />} />;
      `;

    const ssr = transform(source, {
      filename: "fn-children.tsx",
      moduleName: "r-server",
      generate: "ssr",
      hydratable: true
    });
    expect(ssr.code).toContain("_$scope(() => _$escape(App({})))");
    expect(ssr.code).toContain("_$scope(_$escape((() => App({})) as any))");
    expect(ssr.code.match(/_\$scope\(/g)).toHaveLength(3);

    const dom = transform(source, {
      filename: "fn-children.tsx",
      moduleName: "r-dom",
      generate: "dom",
      hydratable: true
    });
    expect(dom.code).toContain("_$insert(_el$, _$scope(() => _$createComponent(App, {})));");
    expect(dom.code.match(/_\$scope\(/g)).toHaveLength(3);

    // Non-hydratable output stays scope-free.
    const csr = transform(source, {
      filename: "fn-children.tsx",
      moduleName: "r-dom",
      generate: "dom"
    });
    expect(csr.code).not.toContain("_$scope(");
  });

  it("scope-wraps property-read holes in hydratable mode (both generates)", () => {
    // A property read can be a getter that builds JSX at read time, so it
    // takes a hole scope like `props.children` always did (#3567); only
    // provably-primitive holes stay unscoped.
    const source = `
      const a = <main>{props.header}{props.children}</main>;
      const b = <main>{p.slots.header}{p.slots[name]}</main>;
      const c = <main>{p.renderItem?.("x")}{rows() || "none"}</main>;
      const d = <main>{cond() ? [<b />, " text"] : null}</main>;
      const e = <main>{props.title + "!"}{-props.count()}{\`n=\${props.n}\`}{props.a === props.b}</main>;
      const f = <main>{(track(), props.header)}{cond() ? renderHead : null}</main>;
      `;

    const flat = code => code.replace(/\s+/g, " ");
    const ssr = flat(
      transform(source, {
        filename: "prop-holes.jsx",
        moduleName: "r-server",
        generate: "ssr",
        hydratable: true
      }).code
    );
    // Only `{props.children}` (Identifier + `children`) uses the isStatic
    // ternary (#5398). Other Identifier members, nested members, calls, and
    // compound expressions still always scope so live updates stay tracked.
    expect(ssr).toContain('_$isStatic(props, "children")');
    expect(ssr).not.toContain('_$isStatic(props, "header")');
    expect(ssr).not.toContain('_$isStatic(p.slots, "header")');
    expect(ssr).toContain("_$scope(() => { return _$escape(props.header); })");
    expect(ssr).toContain("_$scope(() => { return _$escape(props.children); })");
    expect(ssr).toContain("_$scope(() => { return _$escape(p.slots.header); })");
    expect(ssr).toContain("_$scope(() => { return _$escape(p.slots[name]); })");
    expect(ssr).toContain('_$scope(() => { return _$escape(p.renderItem?.("x")); })');
    expect(ssr).toContain('_$scope(() => { return _$escape(rows() || "none"); })');
    expect(ssr).toContain("_$scope(() => { return _$escape((track(), props.header)); })");
    expect(ssr.match(/_\$scope\(/g)).toHaveLength(9);

    const dom = flat(
      transform(source, {
        filename: "prop-holes.jsx",
        moduleName: "r-dom",
        generate: "dom",
        hydratable: true
      }).code
    );
    expect(dom).toContain('_$isStatic(props, "children")');
    expect(dom).not.toContain('_$isStatic(props, "header")');
    expect(dom).not.toContain('_$isStatic(p.slots, "header")');
    expect(dom).toContain("_$scope(() => { return props.header; })");
    expect(dom).toContain("_$scope(() => { return props.children; })");
    expect(dom).toContain("_$scope(() => { return p.slots.header; })");
    expect(dom).toContain("_$scope(() => { return p.slots[name]; })");
    expect(dom).toContain('_$scope(() => { return p.renderItem?.("x"); })');
    expect(dom).toContain('_$scope(() => { return rows() || "none"; })');
    expect(dom).toContain("_$scope(() => { return track(), props.header; })");
    expect(dom.match(/_\$scope\(/g)).toHaveLength(9);

    // Holes that can only yield a primitive stay unscoped on both sides.
    expect(ssr).toContain('_v$13 = () => { return _$escape(props.title) + "!"; }');
    expect(ssr).toContain("_v$14 = () => { return -props.count(); }");
    expect(dom).toContain('_$insert(_el$23, () => { return props.title + "!"; }');
    expect(dom).toContain("_$insert(_el$23, () => { return -props.count(); }");
    expect(dom).toContain("_$insert(_el$23, () => { return \`n=\${props.n}\`; }");
    expect(dom).toContain("_$insert(_el$23, () => { return props.a === props.b; }");

    // `#x in obj` is a boolean; oxc parses it as its own node kind.
    const privateIn = flat(
      transform("class A { #b; m() { return <main>{#b in this.p}{this.count()}</main>; } }", {
        filename: "private-in.jsx",
        moduleName: "r-dom",
        generate: "dom",
        hydratable: true
      }).code
    );
    expect(privateIn).toContain("_$insert(_el$, () => { return #b in _self$.p; }");
    expect(privateIn).toContain("_$scope(() => { return _self$.count(); })");
    expect(privateIn.match(/_\$scope\(/g)).toHaveLength(1);
  });

  it("lowers dynamic children in SSR mode through escape", () => {
    const result = transform("const view = <div>Hello {name}</div>;", {
      filename: "input.jsx",
      moduleName: "r-server",
      generate: "ssr"
    });

    expect(result.code).toContain('import { escape as _$escape } from "r-server";');
    expect(result.code).toContain('import { ssr as _$ssr } from "r-server";');
    expect(result.code).toContain('var _tmpl$ = ["<div>Hello ", "</div>"];');
    expect(result.code).toContain("_$ssr(_tmpl$, _v$)");
    expect(result.code).toContain("_$escape(name)");
  });

  it("escapes quotes in template-literal quasis used as SSR style values", () => {
    const result = transform(
      'const view = <div style={{ "background-image": `url("${src}")` }} />;',
      {
        filename: "input.jsx",
        moduleName: "r-server",
        generate: "ssr"
      }
    );

    expect(result.code).toContain("ssrStyleProperty");
    expect(result.code).toContain("url(&quot;");
    expect(result.code).not.toContain('url("${');
  });

  it("lowers DOM spread attributes through spread with a sources array", () => {
    const result = transform('<div id="main" {...props} title={title()} />', {
      filename: "input.jsx",
      moduleName: "r-dom"
    });

    // Several sources go as an array, never through mergeProps(): no merge
    // proxy, and no memo that would consume a hydration id.
    expect(result.code).toContain('import { spread as _$spread } from "r-dom";');
    expect(result.code).not.toContain("mergeProps");
    expect(result.code).toMatch(/_\$spread\(_el\$\d*, \[\s*\{/);
    expect(result.code).toContain('id: "main"');
    expect(result.code).toContain("get title()");
    expect(result.code).toMatch(/\},\s*props,\s*\{\s*get title\(\)/);
    expect(result.code).toMatch(/\}\s*\], false\)/);
  });

  it("passes a DOM spread argument with its own static marker through unwrapped", () => {
    const result = transform("<div {.../* @static */ props()} />", {
      filename: "input.jsx",
      moduleName: "r-dom"
    });

    expect(result.code).toMatch(
      /_\$spread\(\s*_el\$\d*,\s*(?:\/\* @static \*\/\s*)?props\(\),\s*false\s*\)/
    );
  });

  it("lowers plain dynamic DOM attributes through effect and setAttribute", () => {
    const result = transform("<div title={title()} />", {
      filename: "input.jsx",
      moduleName: "r-dom"
    });

    expect(result.code).toContain('import { effect as _$effect } from "r-dom";');
    expect(result.code).toContain('import { setAttribute as _$setAttribute } from "r-dom";');
    expect(result.code).toContain("_$template(`<div>`)");
    expect(result.code).toContain("_$effect(() => title(),");
    expect(result.code).toContain('_$setAttribute(_el$, "title", _v$);');
  });

  it("lowers delegated inline event handlers and registers delegated events", () => {
    const result = transform("<button onClick={() => increment()} />", {
      filename: "input.jsx",
      moduleName: "r-dom"
    });

    expect(result.code).toContain('import { delegateEvents as _$delegateEvents } from "r-dom";');
    expect(result.code).toContain("_el$._$$click =");
    expect(result.code).toContain("increment();");
    expect(result.code).toContain('_$delegateEvents(["click"]);');
  });

  it("registers delegated events for member expression handlers", () => {
    const result = transform("<button onClick={counter.increment} />", {
      filename: "input.jsx",
      moduleName: "r-dom"
    });

    expect(result.code).toContain('import { addEvent as _$addEvent } from "r-dom";');
    expect(result.code).toContain('import { delegateEvents as _$delegateEvents } from "r-dom";');
    expect(result.code).toContain('_$addEvent(_el$, "click", counter.increment, true);');
    expect(result.code).toContain('_$delegateEvents(["click"]);');
  });

  it("replays queued hydration events for hydratable delegated handlers", () => {
    const result = transform("<button onClick={() => click()} />", {
      filename: "input.jsx",
      moduleName: "r-dom",
      hydratable: true
    });

    expect(result.code).toContain(
      'import { runHydrationEvents as _$runHydrationEvents } from "r-dom";'
    );
    expect(result.code).toContain("_$runHydrationEvents();");
    expect(result.code).toContain('_$delegateEvents(["click"]);');
  });

  it("lowers native inline event handlers with addEventListener", () => {
    const result = transform("<button onChange={() => changed()} />", {
      filename: "input.jsx",
      moduleName: "r-dom"
    });

    expect(result.code).toContain('_el$.addEventListener("change",');
    expect(result.code).toContain("changed()");
    expect(result.code).not.toContain("_$delegateEvents");
  });

  it("rejects the removed `on:` namespace with a migration hint (#4187)", () => {
    // Only `on` + an uppercase letter is an event handler; the 1.x `on:`
    // namespace is a compile error instead of a silent literal attribute.
    expect(() =>
      transform("<button on:click={() => increment()} />", {
        filename: "input.jsx",
        moduleName: "r-dom"
      })
    ).toThrow(
      "`on:click` on <button> uses the `on:` namespace, which was removed in Solid 2.0. Use a camelCase handler such as `onClick={handler}`"
    );
  });

  it("lowers lowercase on* expressions as attributes, not events", () => {
    const result = transform(
      "<button onclick={handler} onmouseover={state.code} onClick={click} />",
      { filename: "input.jsx", moduleName: "r-dom" }
    );

    expect(result.code).toContain('_$setAttribute(_el$, "onclick", handler);');
    expect(result.code).toContain('_$setAttribute(_el$, "onmouseover", _v$);');
    expect(result.code).toContain('_$addEvent(_el$, "click", click, true);');
    expect(result.code).toContain('_$delegateEvents(["click"]);');
  });

  it("renders lowercase on* expressions as SSR attributes", () => {
    const result = transform("<button onclick={code} onClick={clickHandler} />", {
      filename: "input.jsx",
      moduleName: "r-server",
      generate: "ssr"
    });

    expect(result.code).toContain('_$ssrAttribute("onclick", _$escape(code, true))');
    expect(result.code).not.toContain("clickHandler");
  });

  it("lowers known namespaced DOM attributes through setAttributeNS", () => {
    const result = transform("<a xlink:href={url} />", {
      filename: "input.jsx",
      moduleName: "r-dom"
    });

    expect(result.code).toContain('import { setAttributeNS as _$setAttributeNS } from "r-dom";');
    expect(result.code).toContain(
      '_$setAttributeNS(_el$, "http://www.w3.org/1999/xlink", "xlink:href", url);'
    );
  });

  it("lowers unknown namespaced DOM attributes through setAttribute", () => {
    const result = transform("<div foo:bar={value()} />", {
      filename: "input.jsx",
      moduleName: "r-dom"
    });

    expect(result.code).toContain('_$setAttribute(_el$, "foo:bar", _v$);');
  });

  it("lowers prop:* DOM attributes as property assignments", () => {
    const result = transform('<div prop:htmlFor={thing} prop:number={123} prop:title="Hi" />', {
      filename: "input.jsx",
      moduleName: "r-dom"
    });

    expect(result.code).toContain("_el$.htmlFor = thing;");
    expect(result.code).toContain("_el$.number = 123;");
    expect(result.code).toContain('_el$.title = "Hi";');
    expect(result.code).not.toContain("prop:htmlFor");
  });

  it("lowers DOM refs with runtime ref helper or assignment fallback", () => {
    const functionRef = transform("<div ref={el => register(el)} />", {
      filename: "input.jsx",
      moduleName: "r-dom"
    });
    expect(functionRef.code).toContain('import { ref as _$ref } from "r-dom";');
    expect(functionRef.code).toContain("_$ref(() => {");
    expect(functionRef.code).toContain("return (el) => register(el);");

    const identifierRef = transform("<div ref={target} />", {
      filename: "input.jsx",
      moduleName: "r-dom"
    });
    expect(identifierRef.code).toContain("var _ref$ = target;");
    expect(identifierRef.code).toContain('typeof _ref$ === "function" || Array.isArray(_ref$)');
    expect(identifierRef.code).toContain("target = _el$");
  });

  it("lowers computed-member DOM refs with assignment fallback", () => {
    const result = transform("<div ref={foo[key]} />", {
      filename: "input.jsx",
      moduleName: "r-dom"
    });

    expect(result.code).toContain("var _ref$ = foo[key];");
    expect(result.code).toContain("foo[key] = _el$");
  });

  it("lowers call-expression DOM refs without assignment fallback", () => {
    const result = transform("<div ref={refFactory()} />", {
      filename: "input.jsx",
      moduleName: "r-dom"
    });

    expect(result.code).toContain("var _ref$ = refFactory();");
    expect(result.code).toContain("&& _$ref(() => {");
    expect(result.code).toContain("return _ref$;");
  });

  it("lowers child-property dynamic DOM attributes through effects", () => {
    const result = transform("<div textContent={label()} />", {
      filename: "input.jsx",
      moduleName: "r-dom"
    });

    // Dynamic textContent writes to a dedicated placeholder text node's
    // `data` (Babel parity), not the element's textContent.
    expect(result.code).toContain('import { effect as _$effect } from "r-dom";');
    expect(result.code).toContain("_$template(`<div> `)");
    expect(result.code).toContain("var _el$2 = _el$.firstChild;");
    expect(result.code).toContain("_el$2.data = _v$;");
  });

  it("lowers dynamic style attributes through the style helper", () => {
    const result = transform("<div style={someStyle()} />", {
      filename: "input.jsx",
      moduleName: "r-dom"
    });

    expect(result.code).toContain('import { style as _$style } from "r-dom";');
    expect(result.code).toContain("_$style(_el$, _v$, _$p);");
  });

  it("lowers dynamic style object entries through setStyleProperty", () => {
    const result = transform(
      '<div style={{ background: "red", color: "green", border: signal() }} />',
      {
        filename: "input.jsx",
        moduleName: "r-dom"
      }
    );

    expect(result.code).toContain(
      'import { setStyleProperty as _$setStyleProperty } from "r-dom";'
    );
    expect(result.code).toContain("style=background:red;color:green");
    expect(result.code).toContain("_$effect(");
    expect(result.code).toContain('_$setStyleProperty(_el$, "border", _v$);');
  });

  it("lowers non-reactive style object entries without effects", () => {
    const result = transform(
      '<div style={{ background: "red", color: "green", border: somevalue }} />',
      {
        filename: "input.jsx",
        moduleName: "r-dom"
      }
    );

    expect(result.code).toContain('_$setStyleProperty(_el$, "border", somevalue);');
    expect(result.code).not.toContain("_$effect(");
  });

  it("folds static class arrays into the template", () => {
    const result = transform(
      '<button class={["static", { hi: "k" }]} type="button">Write</button>',
      {
        filename: "input.jsx",
        moduleName: "r-dom"
      }
    );

    expect(result.code).toContain('class="static hi"');
    expect(result.code).toContain("type=button");
    expect(result.code).not.toContain("_$className");
    expect(result.code).not.toContain("classList.toggle");
  });

  it("lowers dynamic class array object entries as classList toggles", () => {
    const result = transform('<div class={["todo", { active: isActive() }]} />', {
      filename: "input.jsx",
      moduleName: "r-dom"
    });

    expect(result.code).toContain("class=todo");
    expect(result.code).toContain("_$effect(");
    expect(result.code).toContain('_el$.classList.toggle("active", _v$);');
  });

  it("falls back to className helper for arbitrary class array entries", () => {
    const result = transform('<div class={["todo", props.active]} />', {
      filename: "input.jsx",
      moduleName: "r-dom"
    });

    expect(result.code).toContain('import { className as _$className } from "r-dom";');
    expect(result.code).toContain("_$className(_el$, _v$, _$p);");
  });

  it("lowers static child-property DOM attributes as assignments", () => {
    const result = transform('<div innerHTML="<span />" />', {
      filename: "input.jsx",
      moduleName: "r-dom"
    });

    expect(result.code).toContain('_el$.innerHTML = "<span />";');
  });

  it("rejects DOM state dynamic attributes using shared constants", () => {
    const result = transform('<input type="checkbox" checked={visible()} />', {
      filename: "input.jsx",
      moduleName: "r-dom"
    });

    expect(result.code).toContain("_el$.checked = _v$;");
  });

  it("lowers text-only fragments in the current milestone", () => {
    const result = transform("<>Hello</>", {
      filename: "input.jsx",
      moduleName: "r-dom"
    });

    expect(result.code).toContain('("Hello");');
  });

  it.each(["dom", "ssr", "universal"])(
    "lowers 12 nested component scopes without re-walking each body (%s)",
    generate => {
      let jsx = "<span>{x}</span>";
      for (let i = 0; i < 12; i++) jsx = `<Box a={${i}}>${jsx}</Box>`;

      const start = process.hrtime.bigint();
      const result = transform(`const C = x => (${jsx});`, {
        filename: "input.jsx",
        moduleName: "r-dom",
        generate
      });
      const elapsedMs = Number(process.hrtime.bigint() - start) / 1e6;

      expect(result.code).toContain("Box");
      expect(elapsedMs).toBeLessThan(100);
    }
  );
});
