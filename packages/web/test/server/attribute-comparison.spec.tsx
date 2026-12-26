/**
 * @jsxImportSource @solidjs/web
 */
import { expect, test } from "vitest";
import { renderToString } from "@solidjs/web";

const read = <T,>(value: T) => value;
const user = { id: 1 };

test.each([
  ["in", true, () => <p hidden={"name" in read({ name: "required" })} />],
  ["instanceof", true, () => <p hidden={read(new Error("no")) instanceof Error} />],
  ["=== on two objects", false, () => <p hidden={read(user) === read({ id: 2 })} />],
  ["!== on two objects", true, () => <p hidden={read(user) !== read({ id: 2 })} />],
  ["!== on equal text", false, () => <p hidden={read("Q&A") !== "Q&A"} />],
  ["< on dates", true, () => <p hidden={read(new Date(2026, 0, 4)) < new Date(2026, 0, 9)} />]
])("a comparison in an attribute reads its operands unescaped: %s", (_, hidden, view) => {
  expect(renderToString(view).includes(" hidden")).toBe(hidden);
});

test("a concatenation escapes its operands", () => {
  const html = renderToString(() => (
    <p title={read('"<') + (read(5) - read(2)) + read("&")}>{read("<i>") + read("&")}</p>
  ));
  expect(html).toContain('title="&quot;&lt;3&amp;"');
  expect(html).toContain("&lt;i>&amp;");
});
