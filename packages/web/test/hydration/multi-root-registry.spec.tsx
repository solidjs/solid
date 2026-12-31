/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 *
 * #2917 follow-up: per-root registry/gather isolation.
 *
 * Each hydrate() call installs sharedConfig.registry and sharedConfig.gather
 * globally. When root A still has a pending streamed <Loading> boundary and
 * root B starts (and finishes) hydrating, B's registry/gather replace A's.
 * A's late boundary resume then gathered against B's container and claimed
 * from B's registry: the server-streamed fragment was never claimed, the
 * boundary's reactive holes bound to orphaned fresh client nodes, and
 * post-hydration updates went nowhere visible.
 *
 * The fix captures the current root's { registry, gather } pair at boundary
 * registration time, keyed by the full boundary id (no prefix parsing — root
 * id and counter path have no delimiter), and the resume path swaps the
 * captured pair in for its synchronous window.
 *
 * The streamed chunks in multi-root-registry.chunks.ts were captured from
 * renderToStream({ renderId: "a" | "b" }) rendering exactly the component in
 * makeApp() below (ssr generate), with the data promise resolved after the
 * shell flushed so each root streams its content fragment late.
 */
import { describe, expect, test, vi, beforeEach, afterEach } from "vitest";
import { createMemo, createRenderEffect, createSignal, flush, Loading, Show } from "solid-js";
import { hydrate, render } from "@solidjs/web";
import { A_SHELL, A_REST, B_SHELL, B_REST } from "./multi-root-registry.chunks.js";

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

// Split a chunk into markup and inline scripts, apply the markup, then eval
// the scripts — mirroring what a streaming browser parse does.
function applyChunk(container: HTMLDivElement, chunk: string, first: boolean) {
  const scriptRe = /<script(?:[^>]*)>([\s\S]*?)<\/script>/g;
  const scripts = [...chunk.matchAll(scriptRe)].map(m => m[1]);
  const stripped = chunk.replace(scriptRe, "");
  if (first) container.innerHTML = stripped;
  else container.insertAdjacentHTML("beforeend", stripped);
  for (const s of scripts) (0, eval)(s);
}

function makeApp(label: string) {
  const [text, setText] = createSignal("tick0");
  function App() {
    const data = createMemo(async () => {
      await sleep(5);
      return "content " + label;
    });
    return (
      <Loading fallback={<div>loading {label}</div>}>
        <div>
          {data()}
          <span>{text()}</span>
        </div>
      </Loading>
    );
  }
  return { App, setText };
}

describe("multi-root hydration — per-root registry/gather (#2917)", () => {
  let disposers: (() => void)[] = [];

  beforeEach(() => {
    (globalThis as any)._$HY = { events: [], completed: new WeakSet(), r: {}, fe() {} };
  });

  afterEach(async () => {
    for (const d of disposers) d();
    disposers = [];
    await sleep(10);
  });

  test("root A's late resume claims against A's registry after root B hydrated", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const containerA = document.createElement("div");
    const containerB = document.createElement("div");
    document.body.appendChild(containerA);
    document.body.appendChild(containerB);

    const A = makeApp("A");
    const B = makeApp("B");

    // Root A: shell only — its content fragment is still streaming.
    applyChunk(containerA, A_SHELL, true);
    disposers.push(hydrate(() => <A.App />, containerA, { renderId: "a" }));
    flush();
    await sleep(10);
    flush();
    expect(containerA.textContent).toContain("loading A");

    // Root B: starts while A is pending and completes fully. Its hydrate()
    // replaces the global registry/gather.
    applyChunk(containerB, B_SHELL, true);
    disposers.push(hydrate(() => <B.App />, containerB, { renderId: "b" }));
    flush();
    applyChunk(containerB, B_REST, false);
    await sleep(20);
    flush();
    expect(containerB.textContent).toBe("content Btick0");

    // A's fragment finally lands; the resume must gather from A's container
    // and claim from A's registry, not B's.
    applyChunk(containerA, A_REST, false);
    await sleep(20);
    flush();

    expect(containerA.textContent).toBe("content Atick0");
    // Exactly the server-streamed div, claimed — no duplicate client DOM.
    expect(containerA.querySelectorAll("div").length).toBe(1);

    // The reactive hole must be bound to the live claimed span: pre-fix the
    // claim missed (B's registry), the effect bound to an orphaned fresh
    // node, and this update was invisible.
    A.setText("tick1");
    flush();
    expect(containerA.textContent).toBe("content Atick1");

    // Root B's binding must be unaffected.
    B.setText("tock1");
    flush();
    expect(containerB.textContent).toBe("content Btock1");

    // Let hydration fully drain (verifyHydration runs on a timeout).
    await sleep(20);
    flush();
    const orphanWarns = warn.mock.calls.filter(
      (c: unknown[]) => typeof c[0] === "string" && c[0].includes("unclaimed server-rendered node")
    );
    expect(orphanWarns).toHaveLength(0);

    warn.mockRestore();
    containerA.remove();
    containerB.remove();
  });
});

describe("a client-rendered root beside a hydrating one (#5858)", () => {
  let client: HTMLElement, server: HTMLElement;
  let disposers: (() => void)[];

  function setup(html: string, preload?: Promise<unknown>) {
    (globalThis as any)._$HY = {
      events: [],
      completed: new WeakSet(),
      r: preload ? { i1_assets: { k1: "/assets/never-fetched.js" } } : {},
      modules: {},
      loading: preload ? { k1: preload } : {},
      fe() {}
    };
    document.body.innerHTML = `<div id="client"></div><div id="server">${html}</div>`;
    client = document.getElementById("client")!;
    server = document.getElementById("server")!;
    const [count, setCount] = createSignal(0);
    disposers.push(
      render(
        () => (
          <Show when={count()} keyed>
            {value => <p>{value}</p>}
          </Show>
        ),
        client
      )
    );
    return setCount;
  }
  const hydrateButton = () =>
    disposers.push(hydrate(() => <button>server</button>, server, { renderId: "i1" }));

  beforeEach(() => (disposers = []));
  afterEach(() => disposers.forEach(dispose => dispose()));

  test("a client root updates while hydrate() waits for a module", async () => {
    let loaded!: () => void;
    const setCount = setup(
      `<button _hk="i10">server</button>`,
      new Promise<void>(r => (loaded = r))
    );
    const button = server.firstChild;
    hydrateButton();

    setCount(1);
    flush();
    expect(client.innerHTML).toBe("<p>1</p>");

    loaded();
    await sleep(0);
    flush();
    expect(server.firstChild).toBe(button);
  });

  test("render() mounts a new root while hydrate() waits for a module", () => {
    setup(`<button _hk="i10">server</button>`, new Promise<void>(() => {}));
    hydrateButton();

    disposers.push(render(() => <p>fresh</p>, client));
    expect(client.innerHTML).toContain("<p>fresh</p>");
  });

  const hops = [0, 1, 2, 3, 4, 5, 6, 7];

  test.each(hops)("a write %i hops after the awaited module arrives", async hop => {
    let loaded!: () => void;
    const preload = new Promise<void>(r => (loaded = r));
    const setCount = setup(`<button _hk="i10">server</button>`, preload);
    const button = server.firstChild;
    hydrateButton();

    loaded();
    for (let i = 0; i < hop; i++) await null;
    setCount(1);
    await sleep(0);
    flush();
    expect(client.innerHTML).toBe("<p>1</p>");
    expect(server.firstChild).toBe(button);
  });

  test("a client root's queued update renders when hydrate() starts", () => {
    const setCount = setup(`<button _hk="i10">server</button>`);
    const button = server.firstChild;

    setCount(1);
    hydrateButton();
    flush();
    expect(client.innerHTML).toBe("<p>1</p>");
    expect(server.firstChild).toBe(button);
  });

  test("a client root's queued update renders when a streamed boundary resumes", async () => {
    const setCount = setup(
      `<template id="pl-i10"></template><i _hk="i100">loading</i><!--pl-i10-->`
    );
    let resolve!: (value: boolean) => void;
    (globalThis as any)._$HY.r["i10_fr"] = new Promise<boolean>(r => (resolve = r));
    disposers.push(
      hydrate(
        () => (
          <Loading fallback={<i>loading</i>}>
            <b>content</b>
          </Loading>
        ),
        server,
        { renderId: "i1" }
      )
    );
    await sleep(0);
    server.innerHTML = `<b _hk="i10000">content</b>`;
    const content = server.firstChild;

    resolve(true);
    for (let value = 1; value <= 10; value++) {
      setCount(value);
      await null;
    }
    flush();
    expect(client.innerHTML).toBe("<p>10</p>");
    expect(server.firstChild).toBe(content);
  });

  test.each(hops)(
    "a root disposed by a write %i hops after its module never runs late",
    async hop => {
      let loaded!: () => void;
      const preload = new Promise<void>(r => (loaded = r));
      setup(`<button _hk="i10">server</button>`, preload);
      let disposed = false;
      let ranDisposed = false;
      const [count, setCount] = createSignal(0);
      disposers.push(
        render(() => {
          createRenderEffect(count, value => {
            if (!value) return;
            disposed = true;
            dispose();
          });
          return null;
        }, client)
      );
      const dispose = hydrate(
        () => {
          ranDisposed = disposed;
          return <button>server</button>;
        },
        server,
        { renderId: "i1" }
      );

      loaded();
      for (let i = 0; i < hop; i++) await null;
      setCount(1);
      await sleep(0);
      flush();
      expect(ranDisposed).toBe(false);
    }
  );
});
