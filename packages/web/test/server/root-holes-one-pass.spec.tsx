/**
 * @jsxImportSource @solidjs/web
 */
import { afterEach, describe, expect, test, vi } from "vitest";
import { createMemo, Errored, For, getOwner, Loading, runWithOwner, Show } from "solid-js";
import { renderToStream } from "@solidjs/web";

const ids = (n: number) => Array.from({ length: n }, (_, i) => i);
const load = (value: string, ms = 0) =>
  createMemo(() => new Promise<string>(r => setTimeout(() => r(value), ms)));
const render = async (code: () => any) => (await renderToStream(code)).split("<script")[0];
const text = (html: string) => html.replace(/<[^>]*>/g, "");

afterEach(() => vi.restoreAllMocks());

describe("reads outside a <Loading>", () => {
  test("copy the page a fixed number of times, however many there are", async () => {
    const copies = async (n: number) => {
      let copied = 0;
      for (const name of ["replace", "slice"] as const) {
        const real = String.prototype[name] as any;
        vi.spyOn(String.prototype, name).mockImplementation(function (this: string) {
          const out = real.apply(this, arguments);
          copied += out.length;
          return out;
        });
      }
      const html = await render(() => {
        const user = load("ann");
        return (
          <main>
            <For each={ids(1000)}>{i => <p>paragraph {i} of a page with some text</p>}</For>
            <For each={ids(n)}>{() => <b>{user()}</b>}</For>
          </main>
        );
      });
      vi.restoreAllMocks();
      expect(html.match(/ann/g)).toHaveLength(n);
      return copied / html.length;
    };
    expect(await copies(40)).toBeLessThan((await copies(4)) + 2);
  });

  test("land in place, with the reads they open", async () => {
    function Nested(props: { id: number }) {
      const value = load(` $$${props.id}`);
      return (
        <i>
          {value()}
          {value() && props.id % 10 < 2 ? <Nested id={props.id + 1} /> : null}
        </i>
      );
    }
    const html = await render(() => {
      const fast = load("fast");
      const slow = load(" slow", 5);
      return (
        <main>
          <Loading fallback={<u>{slow()}</u>}>{fast()}</Loading>
          <Nested id={10} />
          {slow()}
          {fast() && null}
          <Nested id={20} />
        </main>
      );
    });
    expect(text(html)).toBe("fast $$10 $$11 $$12 slow $$20 $$21 $$22");
    expect(html).not.toContain("<!--rh");
  });

  test("land before a later one fails inside an <Errored> they brought", async () => {
    let inner: any;
    const Slow = () => ((inner = getOwner()), load("slow", 50)());
    const fail = () => {
      throw new Error("no");
    };
    const html = await render(() => {
      const user = load("ann");
      return (
        <main>
          <Show when={user()}>
            <Errored fallback="failed ">
              <h1>title</h1>
              <Loading fallback="wait">
                <Slow />
              </Loading>
            </Errored>
          </Show>
          <Errored fallback="none ">{user() && runWithOwner(inner, () => <b>{fail()}</b>)}</Errored>
          {user()}
        </main>
      );
    });
    expect(text(html)).toBe("failed none ann");
  });
});
