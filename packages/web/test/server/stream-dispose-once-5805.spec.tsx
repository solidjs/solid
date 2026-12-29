/**
 * @jsxImportSource @solidjs/web
 *
 * solidjs/solid#5805: a finished render's root goes back to the owner pool
 * and the next render takes it, so a second dispose of the finished render
 * tears down another request's render while it waits for data.
 */
import { describe, expect, test } from "vitest";
import { renderToStream } from "@solidjs/web";
import { createContext, createMemo, onCleanup, useContext } from "solid-js";

const Name = createContext("no context");

function Title() {
  return <h1>{useContext(Name)}</h1>;
}

function start(name: string, ran: string[]) {
  const data = Promise.withResolvers<string>();
  const cleaned = Promise.withResolvers<void>();
  function Page() {
    onCleanup(() => {
      ran.push(name);
      cleaned.resolve();
    });
    const value = createMemo(() => data.promise);
    return <main>{value() && <Title />}</main>;
  }
  const stream = renderToStream(() => (
    <Name value={name}>
      <Page />
    </Name>
  ));
  return { stream, sendData: () => data.resolve("data"), cleaned: cleaned.promise };
}

type Render = ReturnType<typeof start>;

async function expectWhole(b: Render, ran: string[]) {
  expect(ran).toEqual(["A"]);
  b.sendData();
  expect(await b.stream).toMatch(/<h1[^>]*>B<\/h1>/);
  expect(ran).toEqual(["A", "B"]);
}

const consumers: [string, (stream: Render["stream"]) => Promise<unknown>][] = [
  ["pipe", stream => new Promise<void>(end => stream.pipe({ write() {}, end }))],
  ["pipeTo", stream => stream.pipeTo(new WritableStream())],
  ["readable", stream => new Response(stream.readable).text()]
];

describe("renderToStream: a finished render leaves the next one alone (#5805)", () => {
  test.each(consumers)("awaited, then consumed through %s", async (_, consume) => {
    const ran: string[] = [];
    const a = start("A", ran);
    a.sendData();
    await a.stream;
    const b = start("B", ran);
    await consume(a.stream);
    await expectWhole(b, ran);
  });

  test("the consumer fails after the render ended", async () => {
    const ran: string[] = [];
    const a = start("A", ran);
    a.sendData();
    let b!: Render;
    await a.stream.pipeTo(
      new WritableStream({
        async write() {
          await a.cleaned;
          b = start("B", ran);
          throw new Error("socket closed");
        }
      })
    );
    await expectWhole(b, ran);
  });
});
