import { describe, expect, test } from "vitest";
import { renderToString, ssrElement } from "@solidjs/web";

const render = (props: Record<string, unknown> | Record<string, unknown>[], children?: string) =>
  renderToString(() => ssrElement("textarea", props, children, false));

describe("ssrElement textarea nullish spread values", () => {
  test.each([undefined, null])("preserves defaultValue for a nullish value (%s)", value => {
    expect(render({ defaultValue: "hello", value })).toBe("<textarea>hello</textarea>");
    expect(render([{ defaultValue: "hello" }, { value }])).toBe("<textarea>hello</textarea>");
  });

  test.each([undefined, null])("preserves child text for a nullish value (%s)", value => {
    expect(render({ value }, "initial child")).toBe("<textarea>initial child</textarea>");
    expect(render({ defaultValue: value }, "initial child")).toBe(
      "<textarea>initial child</textarea>"
    );
  });

  test("still serializes an explicit empty value and preserves the existing source order", () => {
    expect(render({ defaultValue: "hello", value: "" })).toBe("<textarea></textarea>");
    expect(render({ defaultValue: "first", value: "last" })).toBe("<textarea>last</textarea>");
    expect(render({ value: "first", defaultValue: "last" })).toBe("<textarea>last</textarea>");
  });
});
