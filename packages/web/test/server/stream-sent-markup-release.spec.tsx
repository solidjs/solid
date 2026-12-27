/**
 * @jsxImportSource @solidjs/web
 */
import { Session } from "node:inspector/promises";
import { getHeapStatistics } from "node:v8";
import { beforeAll, describe, expect, test } from "vitest";
import { renderToStream } from "@solidjs/web";
import { createMemo, Loading } from "solid-js";

const SIZE = 8_000_000;
const turn = () => new Promise<void>(r => setTimeout(r, 0));

async function heapUsed() {
  await turn();
  const inspector = new Session();
  inspector.connect();
  try {
    await inspector.post("HeapProfiler.collectGarbage");
    await inspector.post("HeapProfiler.collectGarbage");
  } finally {
    inspector.disconnect();
  }
  return getHeapStatistics().used_heap_size;
}

// Many small texts: V8 keeps the last string a regex matched.
const Big = () => Array.from({ length: 100 }, () => <p>{"<".repeat(SIZE / 400)}</p>);

function Section(props: { on: Promise<string>; children?: any }) {
  const value = createMemo(() => props.on);
  return (
    <section>
      {value()}
      {props.children}
    </section>
  );
}

const consumers = {
  pipe: (stream: any, write: (chunk: string) => void) =>
    new Promise<void>(resolve => stream.pipe({ write, end: resolve })),
  pipeTo: (stream: any, write: (chunk: string) => void) => {
    const decoder = new TextDecoder();
    return stream.pipeTo(new WritableStream({ write: c => write(decoder.decode(c)) }));
  }
};

// The first render also loads code, which is not what these tests measure.
beforeAll(async () => void (await renderToStream(() => <Big />)));

describe.each(Object.entries(consumers))("markup already sent is released (%s)", (_, consume) => {
  async function openStream(page: (last: Promise<string>) => any, before?: () => void) {
    const last = Promise.withResolvers<string>();
    let length = 0;
    // The runtime still refers to the latest render: make that a small one.
    await renderToStream(() => <p />);
    const baseline = await heapUsed();
    const ended = consume(
      renderToStream(() => page(last.promise)),
      chunk => void (length += chunk.length)
    );
    for (let i = 0; i < 5; i++) await turn();
    before?.();
    for (let i = 0; i < 5; i++) await turn();
    expect(length).toBeGreaterThan(SIZE);
    const kept = (await heapUsed()) - baseline;
    last.resolve("last");
    await ended;
    return kept;
  }

  test("the shell", async () => {
    const kept = await openStream(last => (
      <main>
        <Big />
        <Loading fallback="wait">
          <Section on={last} />
        </Loading>
      </main>
    ));
    expect(kept).toBeLessThan(SIZE / 2);
  });

  test("a section that was ready with the shell", async () => {
    const kept = await openStream(last => (
      <main>
        <Loading fallback="wait">
          <Big />
        </Loading>
        <Loading fallback="wait">
          <Section on={last} />
        </Loading>
      </main>
    ));
    expect(kept).toBeLessThan(SIZE / 2);
  });

  test("a section that arrived after the shell", async () => {
    const first = Promise.withResolvers<string>();
    const kept = await openStream(
      last => (
        <main>
          <Loading fallback="wait">
            <Section on={first.promise}>
              <Big />
            </Section>
          </Loading>
          <Loading fallback="wait">
            <Section on={last} />
          </Loading>
        </main>
      ),
      () => first.resolve("first")
    );
    expect(kept).toBeLessThan(SIZE / 2);
  });
});

test("a piped stream that is also awaited still resolves with the shell", async () => {
  const last = Promise.withResolvers<string>();
  const chunks: string[] = [];
  const stream = renderToStream(() => (
    <main>
      <p>shell</p>
      <Loading fallback="wait">
        <Section on={last.promise} />
      </Loading>
    </main>
  ));
  stream.pipe({ write: (c: string) => void chunks.push(c), end() {} });
  const html = stream.then((h: string) => h);
  for (let i = 0; i < 5; i++) await turn();
  const shell = chunks[0];
  last.resolve("last");
  expect(shell).toContain("<p");
  expect(await html).toBe(shell);
});
