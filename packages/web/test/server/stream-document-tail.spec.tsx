/**
 * @jsxImportSource @solidjs/web
 */
import { describe, expect, test } from "vitest";
import {
  createRequestEvent,
  createSSRResponse,
  HydrationScript,
  renderToStream,
  ssr
} from "@solidjs/web";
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

// A response whose `Location` is set once the shell has been sent.
async function redirectLate(
  code: (value: Promise<string>) => any,
  { transformChunk, ...options }: any = {},
  location: string | null = "/next"
) {
  let resolve!: (v: string) => void;
  const value = new Promise<string>(r => (resolve = r));
  const event = createRequestEvent(new Request("http://localhost/"));
  const { headers } = event.response;
  const response = await createSSRResponse(
    renderToStream(() => code(value)),
    event,
    {
      ...options,
      transformChunk: transformChunk && ((chunk: string) => transformChunk(chunk, headers))
    }
  );
  if (location) headers.set("Location", location);
  resolve("late");
  return response.text();
}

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

  test("a late Location's script goes before the closing tags", async () => {
    const html = await redirectLate(
      value => (
        <Doc>
          <Pending value={value} />
        </Doc>
      ),
      { nonce: "abc" }
    );
    expect(html).toContain(">late<");
    expect(html.endsWith('<script nonce="abc">window.location="/next"</script>' + TAIL)).toBe(true);
    expectClosedLast(html);
  });

  test("a late Location's script goes before </html> when a component renders <body>", async () => {
    const Body = (props: { value: Promise<string> }) => (
      <body>
        <Pending value={props.value} />
      </body>
    );
    const html = await redirectLate(value => (
      <html>
        <head />
        <Body value={value} />
        {false}
      </html>
    ));
    expect(html).toContain(">late<");
    expect(html.endsWith('<script>window.location="/next"</script></html>')).toBe(true);
    expect(count(html, "</html>")).toBe(1);
  });

  test("transformChunk gets the same chunks as before, and not a late Location's script", async () => {
    const chunks: string[] = [];
    const html = await redirectLate(
      value => (
        <Doc>
          <Pending value={value} />
        </Doc>
      ),
      {
        transformChunk: (chunk: string) => {
          chunks.push(chunk);
          return chunk.replace("</body>", "<!--entry--></body>");
        }
      }
    );
    const script = '<script>window.location="/next"</script>';
    expect(html.endsWith("<!--entry-->" + script + TAIL)).toBe(true);
    expect(chunks.length).toBe(2);
    expect(chunks[1]).toContain(">late<");
    expect(chunks.join("")).toBe(html.replace(script, "").replace("<!--entry-->", ""));
  });

  test.each([
    ["replaces", "/provisional", "/final"],
    ["clears", "/provisional", ""],
    ["is the first to set", null, "/final"]
  ])("transformChunk %s a late Location on the last chunk", async (_, before, after) => {
    const html = await redirectLate(
      value => (
        <Doc>
          <Pending value={value} />
        </Doc>
      ),
      {
        transformChunk: (chunk: string, headers: Headers) => {
          if (chunk.includes(">late<")) headers.set("Location", after);
          return chunk;
        }
      },
      before
    );
    const script = after && `<script>window.location="${after}"</script>`;
    expect(html.endsWith(script + TAIL)).toBe(true);
    expect(count(html, "window.location=")).toBe(after ? 1 : 0);
    expectClosedLast(html);
  });

  test.each(["mailto:help@example.test", "javascript:alert(1)", ""])(
    "a late Location that gets no script (%j) does not delay the closing tags",
    async location => {
      const event = createRequestEvent(new Request("http://localhost/"));
      let sink!: { write(chunk: string): void; end(): void };
      const response = await createSSRResponse(
        {
          pipe(target) {
            sink = target;
            sink.write("<html><body>");
          }
        },
        event
      );
      const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
      expect((await reader.read()).value).toBe("<html><body>");
      event.response.headers.set("Location", location);
      sink.write("a" + TAIL);
      expect((await reader.read()).value).toBe("a" + TAIL);
      sink.end();
      expect((await reader.read()).done).toBe(true);
    }
  );

  test("a chunk written after the closing tags follows them", async () => {
    const event = createRequestEvent(new Request("http://localhost/"));
    const response = await createSSRResponse(
      {
        pipe(sink) {
          sink.write("<html><body>");
          event.response.headers.set("Location", "/next");
          sink.write("a" + TAIL);
          sink.write("<!--b-->");
          sink.end();
        }
      },
      event
    );
    expect(await response.text()).toBe(
      `<html><body>a${TAIL}<!--b--><script>window.location="/next"</script>`
    );
  });
});
