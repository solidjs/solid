/**
 * @jsxImportSource @solidjs/web
 */
import { expect, test } from "vitest";
import { renderToString } from "@solidjs/web";

test("hydratable textContent renders zero and keeps a text node for empty values", () => {
  const value = (v: string | number | undefined) => v;
  const html = renderToString(() => (
    <p>
      <span textContent={value(0)} />
      <span textContent={value(NaN)} />
      <span textContent={value("")} />
      <span textContent={value(undefined)} />
      <span textContent={0} />
    </p>
  ));
  expect([...html.matchAll(/<span[^>]*>([^<]*)<\/span>/g)].map(m => m[1])).toEqual([
    "0",
    "NaN",
    " ",
    " ",
    "0"
  ]);
});
