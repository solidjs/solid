import { expect, test } from "vitest";
import { escape, renderToString, ssrElement, ssrHydrationKey } from "@solidjs/web";

test("repeated spread names retain per-element handling and escape each new value", () => {
  const render = (tag: string, props: Record<string, unknown>) =>
    renderToString(() => ssrElement(tag, props, undefined, false));

  render("custom-field", { value: "one", defaultValue: "two", title: "plain" });
  expect(render("textarea", { value: "<&" })).toBe("<textarea>&lt;&amp;</textarea>");
  expect(render("input", { value: "current", defaultValue: "initial" })).toBe(
    '<input value="initial" />'
  );
  expect(render("div", { title: ['"<&'] })).toBe('<div title="&quot;&lt;&amp;"></div>');
  expect(render("div", { title: false })).toBe("<div></div>");
  expect(render("div", { title: "" })).toBe("<div title></div>");
});

test("short and long strings escape quotes only in attributes", () => {
  for (const prefix of ["", "12345678", "123456789", "🪐".repeat(50)]) {
    const text = prefix + '"&<"';
    expect(escape(text)).toBe(prefix + '"&amp;&lt;"');
    expect(escape(text, true)).toBe(prefix + "&quot;&amp;&lt;&quot;");
  }
});

test("hydration counters keep their render prefix across base-36 width changes and long lists", () => {
  for (const renderId of ["first-", "second-"]) {
    const keys: string[] = [];
    renderToString(
      () => {
        for (let i = 0; i <= 4096; i++) keys.push(ssrHydrationKey());
        return "";
      },
      { renderId }
    );
    expect([keys[35], keys[36], keys[1295], keys[1296], keys[4096]]).toEqual(
      ["z", "A10", "Azz", "B100", "B35s"].map(suffix => ` _hk=${renderId}${suffix}`)
    );
  }
});
