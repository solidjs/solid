/**
 * @jsxImportSource @solidjs/web
 */
import { describe, expect, test } from "vitest";
import { HydrationScript, renderToStream, ssr } from "@solidjs/web";
import { createMemo, Loading } from "solid-js";

const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

function viaPipe(code: () => any, options?: any): Promise<string[]> {
  return new Promise(resolve => {
    const chunks: string[] = [];
    renderToStream(code, options).pipe({
      write: (c: string) => chunks.push(c),
      end: () => resolve(chunks)
    });
  });
}

async function viaPipeTo(code: () => any, options?: any): Promise<string[]> {
  const chunks: string[] = [];
  const dec = new TextDecoder();
  await renderToStream(code, options).pipeTo(
    new WritableStream({ write: c => void chunks.push(dec.decode(c)) })
  );
  return chunks;
}

const modes: Record<string, (code: () => any, options?: any) => Promise<string>> = {
  awaited: async (code, options) => await renderToStream(code, options),
  pipe: async (code, options) => (await viaPipe(code, options)).join("")
};

const MARKER = `<script>_$HY.s[""]=1,_$HY.sw&&_$HY.sw("")</script>`;
const TAIL = "</body></html>";
const all = { onCompleteAll: ({ write }: any) => write("<!--all-->") };
const count = (s: string, needle: string) => s.split(needle).length - 1;

function expectClosedLast(html: string) {
  expect(html.endsWith(TAIL)).toBe(true);
  expect(count(html, "</body>")).toBe(1);
  expect(count(html, "</html>")).toBe(1);
}

const Late = (props: { value?: Promise<string> }) => {
  const v = createMemo(() => props.value ?? sleep(10).then(() => "late"));
  return <span>{v()}</span>;
};

const Pending = (props: { value?: Promise<string> }) => (
  <Loading fallback={<i>wait</i>}>
    <Late value={props.value} />
  </Loading>
);

const Doc = (props: { children: any }) => (
  <html>
    <head>
      <HydrationScript />
    </head>
    <body>{props.children}</body>
  </html>
);

describe("document closing tags", () => {
  for (const [name, consume] of [
    ["pipe", viaPipe],
    ["pipeTo", viaPipeTo]
  ] as const) {
    test(`the shell streams first, its closing tags last (${name})`, async () => {
      const chunks = await consume(
        () => (
          <Doc>
            <Pending />
          </Doc>
        ),
        all
      );
      expect(chunks[0]).toMatch(/<i[^>]*>wait<\/i>/);
      expect(chunks[0].endsWith(MARKER)).toBe(true);
      expect(chunks[0]).not.toContain("</body>");

      const html = chunks.join("");
      expect(html).toContain(">late<");
      expect(html.endsWith("<!--all-->" + TAIL)).toBe(true);
      expectClosedLast(html);
    });
  }

  for (const [mode, render] of Object.entries(modes)) {
    test(`records stay in <body> without <HydrationScript /> (${mode})`, async () => {
      const html = await render(() => (
        <html>
          <head />
          <body>
            <Pending />
          </body>
        </html>
      ));
      expectClosedLast(html);
      expect(html).toContain("_$HY.r[");
      expect(html.lastIndexOf("</script>")).toBeLessThan(html.indexOf(TAIL));
    });

    test(`content that spells the closing tags is left alone (${mode})`, async () => {
      const json = '{"tag":"</body></html>"}';
      const html = await render(() => (
        <Doc>
          <script type="application/json" innerHTML={json} />
        </Doc>
      ));
      expect(html).toContain(json + "</script>");
      expect(html.endsWith(MARKER + TAIL)).toBe(true);
    });
  }

  // Hydration can start at the shell marker, so the slots' markers precede it.
  test("a <body> from a component closes beside its markers; only </html> waits", async () => {
    const Body = () => (
      <body>
        <Pending />
      </body>
    );
    const chunks = await viaPipe(() => (
      <html>
        <head>
          <HydrationScript />
        </head>
        <Body />
        {false}
      </html>
    ));
    const html = chunks.join("");
    expect(chunks[0].endsWith("</body><!--/--><!--$--><!--/-->" + MARKER)).toBe(true);
    expect(html).toContain(">late<");
    expect(html.endsWith("</html>")).toBe(true);
    expect(count(html, "</body>")).toBe(1);
    expect(count(html, "</html>")).toBe(1);
  });

  test("spread <html> and <body> close last", async () => {
    const attrs = { class: "page" };
    const html = await modes.pipe(
      () => (
        <html {...attrs}>
          <head />
          <body {...attrs}>
            <Pending />
          </body>
        </html>
      ),
      all
    );
    expect(html).toContain(">late<");
    expect(html.endsWith("<!--all-->" + TAIL)).toBe(true);
    expectClosedLast(html);
  });

  for (const raw of ["<main>ok</main>", "<body>ok</body>"]) {
    test(`${raw} has no closing tags to hold`, async () => {
      expect(await modes.pipe(() => ssr(raw), all)).toBe(raw + "<!--all-->");
    });
  }

  test("an abort after the shell writes nothing more, closing tags included", async () => {
    const abort = new AbortController();
    let resolve!: (v: string) => void;
    const value = new Promise<string>(r => (resolve = r));
    const writes: string[] = [];
    await new Promise<void>(ended => {
      renderToStream(
        () => (
          <Doc>
            <Pending value={value} />
          </Doc>
        ),
        { signal: abort.signal }
      ).pipe({
        write(c: string) {
          writes.push(c);
          queueMicrotask(() => abort.abort(new Error("client disconnected")));
        },
        end: ended
      });
    });
    resolve("late");
    await sleep(20);
    expect(writes.length).toBe(1);
    expect(writes[0]).not.toContain("</body>");
  });
});
