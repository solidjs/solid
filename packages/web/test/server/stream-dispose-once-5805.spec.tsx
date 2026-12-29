/**
 * @jsxImportSource @solidjs/web
 *
 * solidjs/solid#5805: a finished render's root goes back to the owner pool
 * and the next render takes it, so a second dispose of the finished render
 * tears down another request's render while it waits for data.
 */
import { describe, expect, test, vi } from "vitest";
import { renderToStream } from "@solidjs/web";
import { createContext, createMemo, onCleanup, useContext } from "solid-js";

const Name = createContext("no context");
const delay = (ms: number) => new Promise(r => setTimeout(r, ms));

function Title() {
  return <h1>{useContext(Name)}</h1>;
}

function render(name: string, ms: number, ran: string[]) {
  function Page() {
    onCleanup(() => ran.push(name));
    const data = createMemo(() => delay(ms).then(() => "data"));
    return <main>{data() && <Title />}</main>;
  }
  return renderToStream(() => (
    <Name value={name}>
      <Page />
    </Name>
  ));
}

type Stream = ReturnType<typeof renderToStream>;

const consumers: [string, (stream: Stream) => Promise<unknown>][] = [
  ["pipe", stream => new Promise<void>(end => stream.pipe({ write() {}, end }))],
  ["pipeTo", stream => stream.pipeTo(new WritableStream())],
  ["readable", stream => new Response(stream.readable).text()]
];

describe("renderToStream: a finished render leaves the next one alone (#5805)", () => {
  test.each(consumers)("awaited, then consumed through %s", async (_, consume) => {
    const ran: string[] = [];
    const a = render("A", 1, ran);
    await a;
    const b = render("B", 30, ran).then(html => html);
    await consume(a);
    expect(ran).toEqual(["A"]);
    expect(await b).toMatch(/<h1[^>]*>B<\/h1>/);
    expect(ran).toEqual(["A", "B"]);
  });

  test("the consumer fails after the render ended", async () => {
    const ran: string[] = [];
    let b!: Promise<string>;
    await render("A", 1, ran).pipeTo(
      new WritableStream({
        async write() {
          await vi.waitFor(() => expect(ran).toEqual(["A"]));
          b = render("B", 30, ran).then(html => html);
          throw new Error("socket closed");
        }
      })
    );
    expect(ran).toEqual(["A"]);
    expect(await b).toMatch(/<h1[^>]*>B<\/h1>/);
    expect(ran).toEqual(["A", "B"]);
  });
});
