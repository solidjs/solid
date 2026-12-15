/**
 * @jsxImportSource @solidjs/web
 *
 * Embedded renders (`onHead`: the host owns the document) deliver the
 * resolved `useHead` title as a literal `<title>` tag, so the served HTML
 * carries the real title for crawlers and link previews. It used to be a
 * retitle script, leaving no `<title>` in the bytes when the host routed its
 * title through `useHead` too.
 */
import { describe, expect, test } from "vitest";
import { renderToStream, renderToString, useHead } from "@solidjs/web";

function Page() {
  useHead({ tag: "title", props: { children: "Fallback" } });
  return <Inner />;
}

function Inner() {
  useHead({ tag: "title", props: { children: "Route & <title>" } });
  return <p>page</p>;
}

const TITLE = `<title data-dh="title">Route &amp; &lt;title></title>`;

describe("onHead title (embedded render)", () => {
  test("renderToString hands onHead the winning title as a literal tag", () => {
    let head = "";
    const html = renderToString(() => <Page />, { onHead: h => (head = h) });
    expect(head).toContain(TITLE);
    expect(head).not.toContain("<script");
    expect(html).not.toContain("<title");
  });

  test("renderToStream hands onHead the same tag before the shell", async () => {
    let head = "";
    const chunks: string[] = [];
    await new Promise<void>(resolve =>
      renderToStream(() => <Page />, { onHead: h => (head = h) }).pipe({
        write(c: string) {
          expect(head).toContain(TITLE);
          chunks.push(c);
        },
        end: resolve
      })
    );
    expect(head).toContain(TITLE);
    expect(head).not.toContain("<script");
    expect(chunks.join("")).toContain("page");
  });

  test("noScripts gets the same tag", () => {
    let head = "";
    renderToString(() => <Page />, { onHead: h => (head = h), noScripts: true });
    expect(head).toContain(TITLE);
  });

  test("no title registered: no tag", () => {
    let head = "";
    renderToString(() => <p>page</p>, { onHead: h => (head = h) });
    expect(head).not.toContain("<title");
  });
});
