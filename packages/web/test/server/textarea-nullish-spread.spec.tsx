/**
 * @jsxImportSource @solidjs/web
 */
import { describe, expect, test } from "vitest";
import { mergeProps, renderToString, ssrElement } from "@solidjs/web";

const stripKeys = (html: string) => html.replace(/ _hk=[^\s>]+/g, "");
const render = (
  props: Record<string, unknown> | Record<string, unknown>[],
  children?: unknown,
  skip?: (prop: string) => boolean
) => renderToString(() => ssrElement("textarea", props, children, false, skip));

describe("ssrElement textarea defaultValue precedence and nullish spreads (#5563)", () => {
  test.each([undefined, null])("preserves defaultValue for a nullish value (%s)", value => {
    expect(render({ defaultValue: "hello", value })).toBe("<textarea>hello</textarea>");
    expect(render({ value, defaultValue: "hello" })).toBe("<textarea>hello</textarea>");
    expect(render([{ defaultValue: "hello" }, { value }])).toBe("<textarea>hello</textarea>");
    expect(render([{ value }, { defaultValue: "hello" }])).toBe("<textarea>hello</textarea>");
  });

  test.each([undefined, null])("preserves child text for a nullish value (%s)", value => {
    expect(render({ value }, "initial child")).toBe("<textarea>initial child</textarea>");
    expect(render({ value }, () => "initial child")).toBe("<textarea>initial child</textarea>");
    expect(render({ defaultValue: value }, "initial child")).toBe(
      "<textarea>initial child</textarea>"
    );
    expect(render({ defaultValue: value, value: "bound" }, "initial child")).toBe(
      "<textarea>initial child</textarea>"
    );
    const spread = { value } as { value?: string };
    expect(stripKeys(renderToString(() => <textarea {...spread}>initial child</textarea>))).toBe(
      "<textarea>initial child</textarea>"
    );
    const dynamic = () => "dynamic child";
    expect(stripKeys(renderToString(() => <textarea {...spread}>{dynamic()}</textarea>))).toBe(
      "<textarea>dynamic child</textarea>"
    );
  });

  test("gives defaultValue precedence over value regardless of key or source order", () => {
    expect(render({ defaultValue: "def", value: "bound" })).toBe("<textarea>def</textarea>");
    expect(render({ value: "bound", defaultValue: "def" })).toBe("<textarea>def</textarea>");
    expect(render({ defaultValue: "hello", value: "" })).toBe("<textarea>hello</textarea>");
    expect(render({ defaultValue: "", value: "bound" })).toBe("<textarea></textarea>");
    expect(render({ defaultValue: undefined, value: "bound" })).toBe("<textarea></textarea>");
    expect(render({ value: "bound", defaultValue: undefined })).toBe("<textarea></textarea>");
    expect(render({ value: "" }, "initial child")).toBe("<textarea></textarea>");
    expect(render([{ defaultValue: "def" }, { value: "bound" }])).toBe("<textarea>def</textarea>");
    expect(render([{ value: "bound" }, { defaultValue: "def" }])).toBe("<textarea>def</textarea>");
    expect(render(mergeProps({ defaultValue: "def" }, { value: "bound" }))).toBe(
      "<textarea>def</textarea>"
    );
    expect(render(mergeProps({ value: "bound" }, { defaultValue: "def" }))).toBe(
      "<textarea>def</textarea>"
    );
    expect(
      stripKeys(renderToString(() => <textarea {...{ defaultValue: "def", value: "bound" }} />))
    ).toBe("<textarea>def</textarea>");
    expect(
      stripKeys(renderToString(() => <textarea {...{ value: "bound", defaultValue: "def" }} />))
    ).toBe("<textarea>def</textarea>");
  });

  test("reads defaultValue once and never reads shadowed value or children getters", () => {
    for (const order of ["defaultFirst", "valueFirst"] as const) {
      let defaultReads = 0;
      let valueReads = 0;
      let childReads = 0;
      const props =
        order === "defaultFirst"
          ? {
              get children() {
                childReads++;
                return "prop-child";
              },
              get defaultValue() {
                defaultReads++;
                return "def";
              },
              get value() {
                valueReads++;
                return "bound";
              }
            }
          : {
              get value() {
                valueReads++;
                return "bound";
              },
              get defaultValue() {
                defaultReads++;
                return "def";
              },
              get children() {
                childReads++;
                return "prop-child";
              }
            };

      expect(render(props)).toBe("<textarea>def</textarea>");
      expect(defaultReads).toBe(1);
      expect(valueReads).toBe(0);
      expect(childReads).toBe(0);
    }

    let childReads = 0;
    expect(
      render({
        get children() {
          childReads++;
          return "prop-child";
        },
        value: "bound"
      })
    ).toBe("<textarea>bound</textarea>");
    expect(childReads).toBe(0);
  });

  test("respects skip predicates for defaultValue and value", () => {
    expect(
      render(
        { defaultValue: "initial", value: "current" },
        undefined,
        prop => prop === "defaultValue"
      )
    ).toBe("<textarea>current</textarea>");

    const unreadDefault = {
      get defaultValue() {
        throw new Error("A skipped defaultValue must not be read");
      }
    };
    expect(render(unreadDefault, undefined, prop => prop === "value")).toBe(
      "<textarea></textarea>"
    );
  });
});
