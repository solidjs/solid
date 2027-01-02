/**
 * @jsxImportSource @solidjs/web
 *
 * Whether the app renders the document is decided by how the output starts:
 * `<head>` markup inside the page's content is content.
 */
import { describe, expect, test } from "vitest";
import { renderToStream, renderToString, ssr, useHead } from "@solidjs/web";

const DATA = `{"doc":"<head></head>"}`;
const CHARSET = `<meta charset="utf-8" data-dh="charset">`;
const TITLE = `<title data-dh="title">My title</title>`;

function Content() {
  useHead({ tag: "meta", props: { charset: "utf-8" } });
  useHead({ tag: "title", props: { children: "My title" } });
  return <script type="application/json" innerHTML={DATA} />;
}

type Options = { onHead?: (head: string) => void };

const renderers: [string, (code: () => any, options: Options) => Promise<string>][] = [
  ["renderToString", async (code, options) => renderToString(code, options)],
  [
    "renderToStream",
    (code, options) =>
      new Promise(resolve => {
        let html = "";
        renderToStream(code, options).pipe({
          write(chunk: string) {
            html += chunk;
          },
          end: () => resolve(html)
        });
      })
  ]
];

describe.each(renderers)("%s: <head> markup in the content", (_, render) => {
  test("onHead gets the head tags, and the content is unchanged", async () => {
    const heads: string[] = [];
    const html = await render(() => <Content />, { onHead: h => heads.push(h) });
    expect(heads).toEqual([CHARSET + TITLE]);
    expect(html).toContain(DATA);
  });

  test("the content is unchanged without onHead", async () => {
    expect(await render(() => <Content />, {})).toContain(DATA);
  });

  test("a document gets the head tags in its own <head>, and onHead isn't called", async () => {
    const heads: string[] = [];
    const html = await render(
      () => [
        ssr(`<!DOCTYPE html>\n<!-- a <head> comment -->`),
        <html lang="en" data-arrow="a > b">
          <head>
            <meta name="own" />
          </head>
          <body>
            <Content />
          </body>
        </html>
      ],
      { onHead: h => heads.push(h) }
    );
    expect(heads).toEqual([]);
    expect(html).toMatch(/<head>.*<meta name="own">.*<\/head>.*<body/s);
    const head = html.slice(html.indexOf("<html"), html.indexOf("<body"));
    expect(head).toContain(`<head>${CHARSET}`);
    expect(head).toContain(`${TITLE}</head>`);
    expect(html).toContain(DATA);
  });
});
