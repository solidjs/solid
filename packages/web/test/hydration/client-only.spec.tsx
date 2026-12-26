/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 *
 * Hydration safety for `clientOnly`: the server renders only the fallback
 * (via the built server bundle, like the other hydration parity specs), the
 * client hydrates the same fallback with no mismatch — the mounted gate
 * keeps the wrapped component out of the hydration pass — and the real
 * component swaps in only after settle + module load.
 */
import { describe, expect, test, vi, beforeEach, afterEach } from "vitest";
import { flush, type Component } from "solid-js";
import { hydrate, clientOnly } from "@solidjs/web";
import type * as WebServer from "../../types/server.js";

function setupHydration() {
  (globalThis as any)._$HY = { events: [], completed: new WeakSet(), r: {}, fe() {} };
}

async function serverModule() {
  const serverEntry = new URL("./dist/server.js", `file://${process.cwd()}/`).href;
  return (await import(/* @vite-ignore */ serverEntry)) as typeof WebServer & {
    clientOnly: typeof clientOnly;
  };
}

function streamHtml(renderToStream: typeof WebServer.renderToStream, code: () => any) {
  return new Promise<string>(resolve => {
    const chunks: string[] = [];
    renderToStream(code).pipe({
      write(chunk: string) {
        chunks.push(String(chunk));
      },
      end() {
        resolve(chunks.join(""));
      }
    });
  });
}

function mountStreamHtml(container: HTMLDivElement, html: string) {
  const scriptRe = /<script(?:[^>]*)>([\s\S]*?)<\/script>/g;
  const scripts = [...html.matchAll(scriptRe)].map(match => match[1]);
  container.innerHTML = html.replace(scriptRe, "");
  for (const script of scripts) (0, eval)(script);
}

async function settleHydration() {
  await Promise.resolve();
  await Promise.resolve();
  flush();
  await new Promise(r => setTimeout(r, 50));
}

function expectNoHydrationWarnings(warn: ReturnType<typeof vi.spyOn>) {
  const bad = warn.mock.calls.filter(
    (c: unknown[]) =>
      typeof c[0] === "string" &&
      (c[0].includes("unclaimed server-rendered node") || c[0].includes("expected <"))
  );
  expect(bad).toHaveLength(0);
}

/** The server-rendered fallback's text node — captured pre-hydrate so tests
 * can assert the hydration pass ADOPTED it (same node object) rather than
 * leaving it orphaned and rendering a fresh copy. */
function findText(root: Node, text: string): Text {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node: Node | null;
  while ((node = walker.nextNode())) {
    if (node.textContent === text) return node as Text;
  }
  throw new Error(`text node "${text}" not found`);
}

/** #5592: the clientOnly chunk resolves before the hydration walk reaches its
 * parent. The layout renders through a hole (the router/layout outlet shape),
 * so the early read belongs to the enclosing pass around `<main>`. Server
 * markup captured from the identical components (ssr generate, hydratable). */
function earlyChunkApp(importer: () => Promise<{ default: Component<{}> }>) {
  const Widget = clientOnly(importer);
  function Layout() {
    return (
      <main>
        <Widget fallback={<p>fallback-content</p>} />
        <article>page</article>
      </main>
    );
  }
  function App() {
    return <>{() => <Layout />}</>;
  }
  return App;
}
const EARLY_CHUNK_HTML =
  "<main _hk=0><!--$--><p _hk=10>fallback-content</p><!--/--><article>page</article></main>";

describe("clientOnly hydration", () => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  let dispose: (() => void) | undefined;

  beforeEach(async () => {
    if (dispose) dispose();
    await new Promise(r => setTimeout(r, 0));
    setupHydration();
    container.innerHTML = "";
  });

  afterEach(() => {
    if (dispose) {
      dispose();
      dispose = undefined;
    }
  });

  test("hydrates the fallback without mismatch, then swaps the loaded component in", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const server = await serverModule();

    // Server side: the import must never start; only the fallback renders.
    const serverImporter = vi.fn(() =>
      Promise.resolve({ default: (() => "widget") as Component<{}> })
    );
    const ServerWidget = server.clientOnly(serverImporter);
    const html = await streamHtml(server.renderToStream, () =>
      ServerWidget({ fallback: "fallback-content" })
    );
    expect(html).toContain("fallback-content");
    expect(serverImporter).not.toHaveBeenCalled();

    setupHydration();
    mountStreamHtml(container, html);
    expect(container.textContent).toContain("fallback-content");
    const serverFallbackNode = findText(container, "fallback-content");

    // Client side: module load is gated behind a deferred we control.
    let resolveModule!: () => void;
    const modulePromise = new Promise<{ default: Component<{}> }>(r => {
      resolveModule = () => r({ default: () => "widget" as any });
    });
    const Widget = clientOnly(() => modulePromise);

    dispose = hydrate(() => Widget({ fallback: "fallback-content" } as any), container);

    // Still the fallback during the hydration pass (mounted gate) — and the
    // SAME server-rendered node, adopted, not a fresh client copy beside an
    // orphan (exact equality catches duplication).
    expect(container.textContent).toBe("fallback-content");
    expect(serverFallbackNode.isConnected).toBe(true);

    resolveModule();
    await settleHydration();

    expect(container.textContent).toContain("widget");
    expect(container.textContent).not.toContain("fallback-content");
    expectNoHydrationWarnings(warn);
    warn.mockRestore();
  });

  test("stays on the fallback (no mismatch) while the module is still loading after settle", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const server = await serverModule();

    const ServerWidget = server.clientOnly(() =>
      Promise.resolve({ default: (() => "widget") as Component<{}> })
    );
    const html = await streamHtml(server.renderToStream, () =>
      ServerWidget({ fallback: "fallback-content" })
    );

    setupHydration();
    mountStreamHtml(container, html);
    const serverFallbackNode = findText(container, "fallback-content");

    // Never resolves during the test.
    const Widget = clientOnly(() => new Promise<{ default: Component<{}> }>(() => {}));
    dispose = hydrate(() => Widget({ fallback: "fallback-content" } as any), container);

    await settleHydration();

    // Post-settle the fallback must still be the ADOPTED server node — not an
    // orphaned server copy sitting next to freshly created client DOM.
    expect(container.textContent).toBe("fallback-content");
    expect(serverFallbackNode.isConnected).toBe(true);
    expectNoHydrationWarnings(warn);
    warn.mockRestore();
  });

  test("keeps the server-rendered main when the module resolves during hydration preload", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    let resolveModule!: () => void;
    const modulePromise = new Promise<{ default: Component<{}> }>(r => {
      resolveModule = () => r({ default: (() => "widget") as Component<{}> });
    });
    const App = earlyChunkApp(() => modulePromise);

    setupHydration();
    // A pending module-asset preload holds the hydration walk open, as a lazy
    // route chunk does, while the eagerly imported clientOnly chunk settles.
    (globalThis as any)._$HY.r._assets = {
      page: "data:text/javascript,export default 1"
    };
    container.innerHTML = EARLY_CHUNK_HTML;
    const serverMain = container.querySelector("main")!;
    const serverArticle = container.querySelector("article")!;

    dispose = hydrate(() => <App />, container);
    // Resolves during the preload window, before the hydration walk mounts.
    resolveModule();
    await settleHydration();
    await new Promise(r => setTimeout(r, 50));
    flush();

    expect(container.querySelector("main")).toBe(serverMain);
    expect(serverMain.isConnected).toBe(true);
    expect(container.querySelector("article")).toBe(serverArticle);
    expect(container.textContent).toBe("widgetpage");
    expect(container.querySelectorAll("main")).toHaveLength(1);
    expectNoHydrationWarnings(warn);
    warn.mockRestore();
  });
});
