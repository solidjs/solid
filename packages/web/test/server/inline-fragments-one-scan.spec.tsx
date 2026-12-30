/**
 * @jsxImportSource @solidjs/web
 */
import { afterEach, describe, expect, test, vi } from "vitest";
import { createMemo, Errored, For, Loading } from "solid-js";
import { renderToStream } from "@solidjs/web";

const ids = (n: number) => Array.from({ length: n }, (_, i) => i);

function Cell(props: { id: number; children?: any }) {
  const value = createMemo(() => Promise.resolve(`cell ${props.id}`));
  return (
    <Loading fallback={<u>wait</u>}>
      <b>{value()}</b>
      {props.children}
    </Loading>
  );
}

const render = async (code: () => any) => await renderToStream(code);
const cells = (html: string) =>
  [...html.matchAll(/<b[^>]*>(?:<!--.*?-->)*(cell \d+)/g)].map(m => m[1]);

afterEach(() => vi.restoreAllMocks());

describe("fragments that settle before the shell", () => {
  test("copy the page a fixed number of times, however many there are", async () => {
    const copies = async (n: number) => {
      let copied = 0;
      const slice = String.prototype.slice;
      const spy = vi.spyOn(String.prototype, "slice").mockImplementation(function (
        this: string,
        ...args: any[]
      ) {
        const out = slice.apply(this, args as any);
        copied += out.length;
        return out;
      });
      const html = await render(() => (
        <main>
          <For each={ids(1000)}>{i => <p>paragraph {i} of a page with some text</p>}</For>
          <For each={ids(n)}>{i => <Cell id={i} />}</For>
        </main>
      ));
      spy.mockRestore();
      expect(cells(html)).toEqual(ids(n).map(i => `cell ${i}`));
      return copied / html.length;
    };
    expect(await copies(40)).toBeLessThan((await copies(4)) + 2);
  });

  test("nested ones land inside their parents", async () => {
    const html = await render(() => (
      <For each={ids(3)}>
        {i => (
          <Cell id={i * 10}>
            <Cell id={i * 10 + 1}>
              <Cell id={i * 10 + 2} />
            </Cell>
          </Cell>
        )}
      </For>
    ));
    expect(cells(html)).toEqual([0, 1, 2, 10, 11, 12, 20, 21, 22].map(i => `cell ${i}`));
    expect(html).not.toContain("wait");
    expect(html).not.toContain('<template id="pl-');
  });

  test("ones an <Errored> holds back land with it", async () => {
    function Held() {
      const value = createMemo(() => new Promise<string>(r => setTimeout(() => r("held"), 5)));
      return <i>{value()}</i>;
    }
    const html = await render(() => (
      <main>
        <Cell id={0} />
        <Errored fallback="failed">
          <Cell id={1} />
          <Held />
          <Cell id={2} />
        </Errored>
        <Cell id={3} />
      </main>
    ));
    expect(cells(html)).toEqual(["cell 0", "cell 1", "cell 2", "cell 3"]);
    expect(html).toContain("held");
    expect(html).not.toContain('<template id="pl-');
  });
});
