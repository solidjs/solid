/**
 * @jsxImportSource @solidjs/web
 */
import { describe, expect, test } from "vitest";
import {
  Errored,
  Loading,
  escape,
  renderToStream,
  renderToString,
  ssr,
  ssrElement,
  ssrGroup
} from "@solidjs/web";
import { For, createMemo, createSignal } from "solid-js";
import { renderServerComponent } from "../../frames/src/frame-sink.js";
import { record, values } from "./wire.js";

const strip = (html: string) => html.replace(/ _hk=[^\s>]+/g, "").replace(/\s+>/g, ">");
const render = (code: () => any) => strip(renderToString(code));
const stream = async (code: () => any) =>
  strip(await new Promise<string>(resolve => renderToStream(code).then(resolve as any)));
const later = <T,>(value: T, ms = 5) =>
  createMemo(async () => {
    await new Promise(r => setTimeout(r, ms));
    return value;
  });

const Title = (props: { children?: any }) => <title>{props.children}</title>;
const Textarea = (props: { children?: any }) => <textarea>{props.children}</textarea>;
const Style = (props: { children?: any }) => <style>{props.children}</style>;
const Script = (props: { children?: any }) => <script>{props.children}</script>;

// The parser reads a comment inside these elements as text, so a separator
// between two text items would show up in the page title, the field's value,
// the CSS or the script.
describe("SSR text separators in text-only elements", () => {
  test("mixed text children passed through a component", () => {
    const [n] = createSignal(3);
    expect(render(() => <Title>Inbox ({n()}) - Mail</Title>)).toBe(
      "<title>Inbox (3) - Mail</title>"
    );
    expect(render(() => <Textarea>Dear {n()}, hi</Textarea>)).toBe(
      "<textarea>Dear 3, hi</textarea>"
    );
    expect(
      render(() => (
        <Style>
          a{"{"}color:{n()}
          {"}"}
        </Style>
      ))
    ).toBe("<style>a{color:3}</style>");
    expect(render(() => <Script>var a={n()};</Script>)).toBe("<script>var a=3;</script>");
  });

  test("arrays, lists and nested functions, still escaped", () => {
    expect(render(() => <textarea>{["a<", ["b", null], 1].map(x => x)}</textarea>)).toBe(
      "<textarea>a&lt;b1</textarea>"
    );
    expect(
      render(() => (
        <textarea>
          <For each={["a", "b"]}>{line => line}</For>
        </textarea>
      ))
    ).toBe("<textarea>ab</textarea>");
    expect(render(() => <Title>{[() => "a", () => ["b", () => "c"]]}</Title>)).toBe(
      "<title>abc</title>"
    );
  });

  test("a spread element", () => {
    const lines = ["a", "b"];
    const rest = { id: "x" };
    expect(render(() => <textarea {...rest}>{lines.map(l => l)}</textarea>)).toBe(
      '<textarea id="x">ab</textarea>'
    );
    expect(render(() => ssrElement("title", {}, () => [lines, () => lines], false))).toBe(
      "<title>abab</title>"
    );
  });

  test("a grouped hole", () => {
    const template = ['<title lang="', '">', "</title>"];
    const group = ssrGroup(() => ["en", ["a", "b"]], 2);
    expect(render(() => ssr(template, group, group))).toBe('<title lang="en">ab</title>');
  });

  test("several holes in one element", () => {
    const template = ["<title>", " and ", "", "</title><p>", "</p>"];
    const ab = () => escape(["a", "b"]);
    expect(render(() => ssr(template, ab, ab, ab, ab))).toBe(
      "<title>ab and abab</title><p>a<!--!$-->b</p>"
    );
  });

  test("elements beside or around one keep their separators", () => {
    const ab = ["a", "b"];
    expect(
      render(() => (
        <div>
          <p>{ab}</p>
          <textarea>{ab}</textarea>
          <p>{ab}</p>
        </div>
      ))
    ).toBe("<div><p>a<!--!$-->b</p><textarea>ab</textarea><p>a<!--!$-->b</p></div>");
  });

  test("async text at the top of a render", async () => {
    const App = () => {
      const first = later("Ann");
      const second = later("Bob", 15);
      return (
        <Textarea>
          Dear {first()} and {second()}, hi
        </Textarea>
      );
    };
    expect(await stream(() => <App />)).toContain("<textarea>Dear Ann and Bob, hi</textarea>");
  });

  test("an async array at the top of a render", async () => {
    const App = () => {
      const lines = later(["a", "b"]);
      return <textarea>{lines()}</textarea>;
    };
    expect(await stream(() => <App />)).toContain("<textarea>ab</textarea>");
  });

  test("async text under a boundary", async () => {
    const App = () => {
      const name = later("Bob");
      const lines = later(["a", "b"], 15);
      return (
        <div>
          <Loading fallback="wait">
            <Textarea>Dear {name()}, hi</Textarea>
            <textarea>{lines()}</textarea>
          </Loading>
        </div>
      );
    };
    const html = await stream(() => <App />);
    expect(html).toContain("<textarea>Dear Bob, hi</textarea>");
    expect(html).toContain("<textarea>ab</textarea>");
  });

  test("a boundary's content", async () => {
    const [n] = createSignal(3);
    const App = () => (
      <div>
        <Title>
          <Loading fallback="wait">Inbox ({n()}) x</Loading>
        </Title>
        <Textarea>
          <Errored fallback="oops">Dear {n()}, hi</Errored>
        </Textarea>
      </div>
    );
    for (const html of [render(() => <App />), await stream(() => <App />)]) {
      expect(html).toContain("<title>Inbox (3) x</title>");
      expect(html).toContain("<textarea>Dear 3, hi</textarea>");
    }
    const spread = { id: "x" };
    expect(
      render(() => (
        <title {...spread}>
          <Loading fallback="wait">Inbox ({n()}) x</Loading>
        </title>
      ))
    ).toBe('<title id="x">Inbox (3) x</title>');
  });

  test("a boundary's async content, once the whole render is awaited", async () => {
    const attrs = { id: "x" };
    const App = () => {
      const a = later("A");
      const b = later("B", 15);
      return (
        <div>
          <Title>
            x
            <Loading fallback="wait">
              i {a()} j<Loading fallback="wait">k {b()} l</Loading>
            </Loading>
            y
          </Title>
          <Textarea>
            <Loading fallback="wait">Hi {a()}, x</Loading>
            <Loading fallback="wait">Hi {b()}, x</Loading>
          </Textarea>
          <title {...attrs}>
            <Loading fallback="wait">Hi {a()}, x</Loading>
          </title>
          <p>
            <Loading fallback="wait">
              {a()}
              {b()}
            </Loading>
          </p>
        </div>
      );
    };
    const html = await stream(() => <App />);
    expect(html).toContain("<title>xi A jk B ly</title>");
    expect(html).toContain("<textarea>Hi A, xHi B, x</textarea>");
    expect(html).toContain('<title id="x">Hi A, x</title>');
    expect(html).toMatch(/<p>.*A<!--!\$-->B.*<\/p>/);
  });

  describe.each([false, true])("a server component's frame, live: %s", live => {
    const frame = async (App: () => any) => {
      const chunks: any[] = [];
      await new Promise<void>(end =>
        renderServerComponent(App, { frame: { id: "f" }, live }).pipe({
          write: (c: any) => chunks.push(c),
          end
        } as any)
      );
      return chunks;
    };
    const root = async (App: () => any) =>
      record(await frame(App), "").value.replace(/<!--(\$|\/)-->/g, "");

    test("a textarea holds its text alone", async () => {
      const [n] = createSignal(3);
      expect(await root(() => <Textarea>Dear {n()}, hi</Textarea>)).toBe(
        "<textarea>Dear 3, hi</textarea>"
      );
      const spread = { id: "x" };
      expect(
        await root(() => {
          const name = later("Bob");
          const lines = later(["a", "b"], 15);
          return (
            <div>
              <textarea>{name()}</textarea>
              <Textarea>Dear {name()}, hi</Textarea>
              <textarea>{lines()}</textarea>
              <textarea {...spread}>{lines()}</textarea>
            </div>
          );
        })
      ).toBe(
        "<div><textarea>Bob</textarea><textarea>Dear Bob, hi</textarea>" +
          '<textarea>ab</textarea><textarea id="x">ab</textarea></div>'
      );
    });

    // An SVG <title> looks the same here, and there the client updates through
    // the live-hole markers: they stay, the separators do not.
    test("a title has no separators", async () => {
      const html = await root(() => {
        const name = later("Bob");
        const lines = later(["a", "b"], 15);
        return (
          <div>
            <title>{name()}</title>
            <Title>Dear {name()}, hi</Title>
            <title>{lines()}</title>
          </div>
        );
      });
      expect(html.replace(/<!--lh:\/?\d+-->/g, "")).toBe(
        "<div><title>Bob</title><title>Dear Bob, hi</title><title>ab</title></div>"
      );
    });

    test("an svg title keeps its live updates", async () => {
      const chunks = await frame(() => {
        const v = createMemo(async function* () {
          yield 1;
          await new Promise(r => setTimeout(r, 10));
          yield 2;
        } as any) as any;
        return (
          <svg>
            <title>{v()}</title>
          </svg>
        );
      });
      expect(record(chunks, "").value).toBe("<svg><title><!--lh:0-->1<!--lh:/0--></title></svg>");
      expect(values(chunks, "hole:lh:0")).toEqual(["2"]);
    });
  });
});
