/**
 * @jsxImportSource @solidjs/web
 *
 * `ssrHoles` runs a template's holes from one function. It must render what
 * `ssr()` renders for one closure per hole: same markup, same order, same ids,
 * including across async retries.
 */
import { describe, expect, test } from "vitest";
import { createMemo, createUniqueId, Errored, For, Loading, NoHydration } from "solid-js";
import {
  createComponent,
  escape,
  renderToStream,
  renderToString,
  scope,
  ssr,
  ssrHoles,
  ssrHydrationKey
} from "@solidjs/web";

type Hole = () => any;
type Render = (t: string[], scopes: number, holes: Hole[]) => any;

const closures: Render = (t, scopes, holes) =>
  (ssr as any)(
    t,
    ssrHydrationKey(),
    ...holes.map((hole, i) => ((scopes >> i) & 1 ? scope(hole) : hole))
  );
const merged: Render = (t, scopes, holes) =>
  ssrHoles(t, scopes, ssrHydrationKey(), i => holes[i]());

const stream = (code: () => any) =>
  new Promise<string>(done => {
    const out: string[] = [];
    renderToStream(code, { onError() {} } as any).pipe({
      write: (chunk: string) => void out.push(chunk),
      end: () => done(out.join(""))
    } as any);
  });

const tick = async <T,>(value: T, turns = 1) => {
  for (let i = 0; i < turns; i++) await new Promise(done => setImmediate(done));
  return value;
};

const four = ["<p", ' class="', '">', "|", "|", "</p>"];
const Leaf = (props: { x: any }) => <i id={createUniqueId()}>{props.x}</i>;

async function same(build: (render: Render, log: string[]) => () => any) {
  const logs: string[][] = [[], []];
  const expected = await stream(build(closures, logs[0]));
  const actual = await stream(build(merged, logs[1]));
  expect(actual).toBe(expected);
  expect(logs[1]).toEqual(logs[0]);
  return actual;
}

describe("ssrHoles", () => {
  test("primitive, nullish, function, array and element values", async () => {
    const html = await same((render, log) => () => {
      const read = (name: string, value: any) => () => (log.push(name), escape(value));
      return render(four, 0b1110, [
        () => (log.push("class"), escape('a"b', true)),
        read("text", "<&"),
        read("fn", () => () => [1, "x", null, <b>{"y"}</b>]),
        read("none", false)
      ]);
    });
    expect(html).toContain("&lt;&amp;");
  });

  test("ids taken inside scoped and unscoped holes", async () => {
    const html = await same(render => () => [
      render(four, 0b1010, [
        () => createUniqueId(),
        () => createUniqueId(),
        () => createUniqueId() + createUniqueId(),
        () => escape(createComponent(Leaf, { x: createUniqueId() }))
      ]),
      <Leaf x="after" />
    ]);
    const ids = [...html.matchAll(/ id="([^"]+)"/g)].map(m => m[1]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  test("a hole that suspends resumes at its own ids, and later holes still run in order", async () => {
    await same((render, log) => () => (
      <Loading fallback="...">
        {(() => {
          const slow = createMemo(() => tick("slow", 3));
          const quick = createMemo(() => tick("quick"));
          return render(four, 0b1110, [
            () => (log.push("class"), quick()),
            () => (log.push("a"), escape(() => [createComponent(Leaf, { x: 1 }), slow()])),
            () => (log.push("b"), escape(createComponent(Leaf, { x: 2 }))),
            () => (log.push("c"), escape(quick()))
          ]);
        })()}
      </Loading>
    ));
  });

  test("errors, thrown and rejected", async () => {
    for (const fail of [
      () => {
        throw new Error("sync");
      },
      () => createMemo(() => tick(0).then(() => Promise.reject(new Error("async"))))()
    ])
      for (const at of [0, 1, 3])
        await same(render => () => (
          <Errored fallback={err => <b>{String(err())}</b>}>
            <Loading fallback="...">
              {(() =>
                render(
                  four,
                  0b1110,
                  [0, 1, 2, 3].map(i => (i === at ? fail : () => escape("v" + i)))
                ))()}
            </Loading>
          </Errored>
        ));
  });

  test("without hydration ids", async () => {
    await same(render => () => (
      <NoHydration>
        {render(four, 0b1110, [() => "k", () => "a", () => () => "b", () => 3])}
      </NoHydration>
    ));
  });

  test("compiled rows read each value after the markup before it", () => {
    const log: string[] = [];
    const Rows = () => (
      <For each={[1, 2]}>
        {row => {
          const read = (name: string) => (log.push(name + row), name);
          return (
            <p class={read("class")}>
              {read("a")}
              <b>{read("b")}</b>
            </p>
          );
        }}
      </For>
    );
    const html = renderToString(() => <Rows />);
    expect(html).toContain(">a<b>b</b>".replace(">a<", "><!--$-->a<!--/--><"));
    expect(log).toEqual(["class1", "a1", "b1", "class2", "a2", "b2"]);
  });
});
