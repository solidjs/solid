/**
 * @jsxImportSource @solidjs/web
 */
import { Session } from "node:inspector/promises";
import { getHeapStatistics } from "node:v8";
import { beforeAll, describe, expect, test, vi } from "vitest";
import { renderToStream } from "@solidjs/web";
import { createMemo, Errored, Loading } from "solid-js";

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

  test("a shell inside an <Errored>", async () => {
    const kept = await openStream(last => (
      <Errored fallback="failed">
        <main>
          <Big />
          <Loading fallback="wait">
            <Section on={last} />
          </Loading>
        </main>
      </Errored>
    ));
    expect(kept).toBeLessThan(SIZE / 2);
  });

  test("an <Errored> inside a section that arrived after the shell", async () => {
    const first = Promise.withResolvers<string>();
    const kept = await openStream(
      last => (
        <main>
          <Loading fallback="wait">
            <Section on={first.promise}>
              <Errored fallback="failed">
                <div>
                  <Big />
                  <Loading fallback="wait">
                    <Section on={last} />
                  </Loading>
                </div>
              </Errored>
            </Section>
          </Loading>
        </main>
      ),
      () => first.resolve("first")
    );
    expect(kept).toBeLessThan(SIZE / 2);
  });

  test("an <Errored> inside a section that was ready with the shell", async () => {
    const kept = await openStream(last => (
      <main>
        <Loading fallback="wait">
          <Errored fallback="failed">
            <div>
              <Big />
            </div>
          </Errored>
        </Loading>
        <Loading fallback="wait">
          <Section on={last} />
        </Loading>
      </main>
    ));
    expect(kept).toBeLessThan(SIZE / 2);
  });

  test("a fallback inside the fallbacks of other <Errored> boundaries", async () => {
    const Nested = (props: { depth: number; last: Promise<string> }) => (
      <Errored fallback="failed">
        <Loading
          fallback={
            <div>
              {props.depth ? (
                <Nested depth={props.depth - 1} last={props.last} />
              ) : (
                "x".repeat(SIZE + 1)
              )}
            </div>
          }
        >
          <Section on={props.last} />
        </Loading>
      </Errored>
    );
    const kept = await openStream(last => <Nested depth={5} last={last} />);
    expect(kept).toBeLessThan(SIZE * 3);
  });

  test("an <Errored> that waited, beside a fallback that waited", async () => {
    const kept = await openStream(last => (
      <main>
        <Errored fallback="failed">
          <Section on={Promise.resolve("ready")}>
            <Big />
          </Section>
        </Errored>
        <Loading fallback={<Section on={Promise.resolve("wait")} />}>
          <Section on={last} />
        </Loading>
      </main>
    ));
    expect(kept).toBeLessThan(SIZE / 2);
  });

  test("an <Errored> in a response only its data keeps open", async () => {
    const kept = await openStream(last => {
      createMemo(() => last);
      return (
        <Errored fallback="failed">
          <main>
            <Big />
          </main>
        </Errored>
      );
    });
    expect(kept).toBeLessThan(SIZE / 2);
  });
});

test("an <Errored> that a re-run replaced is not kept until the shell is sent", async () => {
  async function heapBeforeLast(count: number) {
    const steps = Array.from({ length: count }, () => Promise.withResolvers<string>());
    let length = 0;
    await renderToStream(() => <p />);
    const baseline = await heapUsed();
    function Page() {
      const values = steps.map(step => createMemo(() => step.promise));
      const Title = () => {
        values.forEach(value => value());
        return <h1>title</h1>;
      };
      return (
        <Errored fallback="failed">
          <main>
            <Loading fallback="wait">
              <Errored fallback="failed">
                <div>
                  <Big />
                </div>
              </Errored>
            </Loading>
            <Title />
          </main>
        </Errored>
      );
    }
    const ended = consumers.pipe(
      renderToStream(() => <Page />),
      chunk => void (length += chunk.length)
    );
    for (const step of steps.slice(0, -1)) {
      step.resolve("ready");
      for (let i = 0; i < 3; i++) await turn();
    }
    const held = (await heapUsed()) - baseline;
    expect(length).toBe(0);
    steps[count - 1].resolve("ready");
    await ended;
    expect(length).toBeGreaterThan(SIZE);
    return held;
  }
  const once = await heapBeforeLast(1);
  expect((await heapBeforeLast(5)) - once).toBeLessThan(SIZE);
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

test("sent markup is released without reading it", async () => {
  const last = Promise.withResolvers<string>();
  const startsWith = vi.spyOn(String.prototype, "startsWith");
  let longest = 0;
  try {
    const ended = consumers.pipe(
      renderToStream(() => (
        <Errored fallback="failed">
          <main>
            <Errored fallback="failed">
              <div>
                <Big />
              </div>
            </Errored>
            <Loading fallback="wait">
              <Section on={last.promise} />
            </Loading>
          </main>
        </Errored>
      )),
      () => {}
    );
    for (let i = 0; i < 5; i++) await turn();
    last.resolve("last");
    await ended;
    for (const text of startsWith.mock.contexts) longest = Math.max(longest, String(text).length);
  } finally {
    startsWith.mockRestore();
  }
  expect(longest).toBeLessThan(SIZE / 2);
});

test("a second pipe on an open response does not throw", async () => {
  const last = Promise.withResolvers<string>();
  const stream = renderToStream(() => (
    <main>
      <Loading fallback="wait">
        <Section on={last.promise} />
      </Loading>
    </main>
  ));
  consumers.pipe(stream, () => {});
  for (let i = 0; i < 5; i++) await turn();
  let html = "";
  const ended = consumers.pipe(stream, chunk => void (html += chunk));
  for (let i = 0; i < 5; i++) await turn();
  last.resolve("last");
  await ended;
  expect(html).toContain("last");
});
