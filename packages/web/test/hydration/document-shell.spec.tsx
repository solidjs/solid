/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 *
 * Client half of the document-shell pattern tests (#3000) — see
 * test/harness/document-shell.tsx. The server rendered the full document
 * with the shell under <NoHydration> and the app re-entered via <Hydration>;
 * the client hydrates only the app subtree into #app-root. Everything must
 * wire up live: nodes claimed, events firing, effects updating the DOM.
 *
 * The markup is pinned by test/server/document-shell.spec.tsx against the
 * same shared source, so this cannot drift from real server output.
 */
import { describe, expect, test, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { flush } from "solid-js";
import { hydrate } from "@solidjs/web";
import {
  App,
  AsyncApp,
  HeadShellApp,
  RegistryOnlyHeadApp,
  StyledIsland,
  computeRuns,
  setHeadShellStarted,
  SplitBodyApp,
  setSplitBodyStatus,
  APP_ROOT_MARKUP,
  STYLED_LATE_CSS
} from "../harness/document-shell.jsx";

const artifactsDir = resolve(dirname(fileURLToPath(import.meta.url)), "../harness/__artifacts__");

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

// Apply a server chunk the way a streaming browser parse would: markup into
// the DOM, inline scripts evaluated (they populate _$HY.r).
function applyChunk(container: HTMLElement, chunk: string, first: boolean) {
  const scriptRe = /<script(?:[^>]*)>([\s\S]*?)<\/script>/g;
  const scripts = [...chunk.matchAll(scriptRe)].map(m => m[1]);
  const stripped = chunk.replace(scriptRe, "");
  if (first) container.innerHTML = stripped;
  else container.insertAdjacentHTML("beforeend", stripped);
  for (const s of scripts) (0, eval)(s);
}

describe("document-shell pattern — client hydrate (#3000)", () => {
  test("hydrating the island subtree claims nodes and stays reactive", async () => {
    (globalThis as any)._$HY = { events: [], completed: new WeakSet(), r: {}, fe() {} };
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    document.body.innerHTML = `<div id="app-root">${APP_ROOT_MARKUP}</div>`;
    const root = document.getElementById("app-root")!;
    const serverButton = document.getElementById("counter")!;

    const dispose = hydrate(() => <App />, root);
    flush();
    await sleep(20);
    flush();

    // Claimed, not recreated.
    expect(document.getElementById("counter")).toBe(serverButton);

    // The hydrated effects are live: a delegated click updates the claimed
    // node (#3000's symptom was this staying frozen at "count: 0").
    serverButton.click();
    flush();
    expect(root.textContent).toBe("count: 1");
    serverButton.click();
    flush();
    expect(root.textContent).toBe("count: 2");

    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
    dispose();
  });

  test("async island: serialized reactive values adopt by id under the island namespace", async () => {
    (globalThis as any)._$HY = { events: [], completed: new WeakSet(), r: {}, fe() {} };
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { chunks } = JSON.parse(
      readFileSync(resolve(artifactsDir, "document-shell-async.json"), "utf-8")
    ) as { chunks: string[] };

    const container = document.createElement("div");
    document.body.appendChild(container);
    chunks.forEach((c, i) => applyChunk(container, c, i === 0));

    const root = container.querySelector("#app-root") as HTMLElement;
    const serverSpan = root.querySelector("#data");
    const serverButton = root.querySelector("#bump") as HTMLElement;

    computeRuns.client = 0;
    const dispose = hydrate(() => <AsyncApp />, root);
    flush();
    await sleep(30);
    flush();
    await sleep(30);
    flush();

    // Claimed, and the serialized async record was adopted BY ID: the DOM
    // shows the server's value (the client compute would produce
    // "client-data") and the compute never ran. This is what breaks when
    // only element keys — not reactive ids — share the namespace.
    expect(root.querySelector("#data")).toBe(serverSpan);
    expect(root.querySelector("#data")!.textContent).toBe("server-data");
    expect(computeRuns.client).toBe(0);

    serverButton.click();
    flush();
    expect(root.querySelector("#bump")!.textContent).toBe("n: 1");

    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
    dispose();
    container.remove();
  });

  test("useHead prelude ahead of shell-authored head children hydrates whole document (#3081)", async () => {
    (globalThis as any)._$HY = { events: [], completed: new WeakSet(), r: {}, fe() {} };
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { html } = JSON.parse(
      readFileSync(resolve(artifactsDir, "document-shell-usehead.json"), "utf-8")
    ) as { html: string };

    // Whole-document hydration: the server bytes replace the jsdom document.
    document.open();
    document.write(html);
    document.close();

    const shellMeta = document.head.querySelector('meta[name="shell-owned"]');
    const dynamicMeta = document.head.querySelector('meta[name="shell-owned-dynamic"]');
    const titleEl = document.head.querySelector("title");

    const dispose = hydrate(() => <HeadShellApp />, document);
    flush();
    await sleep(20);
    flush();

    // The registry-inserted charset prelude no longer sits ahead of the
    // shell's authored children — the positional walk saw exactly what the
    // shell compiled. Everything claimed, nothing recreated.
    expect(document.head.querySelector('meta[name="shell-owned"]')).toBe(shellMeta);
    expect(document.head.querySelector('meta[name="shell-owned-dynamic"]')).toBe(dynamicMeta);
    // The in-place rewritten title (data-dh + data-dhf) kept its authored
    // position and was claimed as the shell's own node.
    expect(document.head.querySelector("title")).toBe(titleEl);
    expect(titleEl!.textContent).toBe("managed title");
    // The charset tag survives, registry-findable, just out of the walk.
    expect(document.head.querySelector("meta[charset]")).not.toBeNull();

    // Hydration is alive: a post-hydration write reaches its binding
    // (#3081's symptom was the whole document dead — reactivity halted).
    setHeadShellStarted(true);
    flush();
    expect(document.getElementById("status")!.textContent).toBe("started");

    // The single expected dev notice: charset registrations are shell-only,
    // so the client registry declines to manage the re-registered tag. No
    // hydration-mismatch or unclaimed-node warnings.
    expect(warn.mock.calls.map(c => c.join(" "))).toEqual([
      "useHead: <meta> (charset) is shell-only and ignored on the client"
    ]);
    warn.mockRestore();
    dispose();
    setHeadShellStarted(false);
  });

  test("browser extension <style> tags prepended to <head> do not break whole-document hydration (#5480)", async () => {
    (globalThis as any)._$HY = { events: [], completed: new WeakSet(), r: {}, fe() {} };
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { html } = JSON.parse(
      readFileSync(resolve(artifactsDir, "document-shell-usehead.json"), "utf-8")
    ) as { html: string };

    document.open();
    document.write(html);
    document.close();

    // Simulate Dark Reader prepending multiple <style> elements to <head>
    // before client hydration runs.
    const injected: HTMLStyleElement[] = [];
    for (let i = 3; i >= 0; i--) {
      const style = document.createElement("style");
      style.className = `darkreader darkreader--${i}`;
      style.textContent = `/* layer ${i} */`;
      document.head.prepend(style);
      injected.unshift(style);
    }

    const dynamicMeta = document.head.querySelector('meta[name="shell-owned-dynamic"]');
    const titleEl = document.head.querySelector("title");

    const dispose = hydrate(() => <HeadShellApp />, document);
    flush();
    await sleep(20);
    flush();

    // Extension <style> tags remain at the start of <head> (CSS cascade preserved).
    expect([...document.head.childNodes].slice(0, injected.length)).toEqual(injected);
    // Dynamic head content and shell title are claimed and intact.
    expect(document.head.querySelector('meta[name="shell-owned-dynamic"]')).toBe(dynamicMeta);
    expect(document.head.querySelector("title")).toBe(titleEl);
    expect(titleEl!.textContent).toBe("managed title");

    // <body> hydrated cleanly and reactive updates work.
    setHeadShellStarted(true);
    flush();
    expect(document.getElementById("status")!.textContent).toBe("started");

    warn.mockRestore();
    dispose();
    setHeadShellStarted(false);
  });

  test("head of only registry-inserted tags: the prelude move stops after one pass", async () => {
    (globalThis as any)._$HY = { events: [], completed: new WeakSet(), r: {}, fe() {} };
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { html } = JSON.parse(
      readFileSync(resolve(artifactsDir, "document-shell-registry-only-head.json"), "utf-8")
    ) as { html: string };

    document.open();
    document.write(html);
    document.close();

    const before = [...document.head.children];
    expect(before.map(n => n.tagName)).toEqual(["TITLE", "META"]);

    // Every head child is a leading registry tag: moving the run to the end
    // used to rotate the head forever and hang hydrate().
    const dispose = hydrate(() => <RegistryOnlyHeadApp />, document);
    flush();
    await sleep(20);
    flush();

    expect([...document.head.children]).toEqual(before);
    expect(document.title).toBe("registry title");

    setHeadShellStarted(true);
    flush();
    expect(document.getElementById("status")!.textContent).toBe("started");

    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
    dispose();
    setHeadShellStarted(false);
  });

  test("a slot after a component's <body> hydrates as a sibling of <body>", async () => {
    (globalThis as any)._$HY = { events: [], completed: new WeakSet(), r: {}, fe() {} };
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { html } = JSON.parse(
      readFileSync(resolve(artifactsDir, "document-split-body.json"), "utf-8")
    ) as { html: string };

    document.open();
    document.write(html);
    document.close();
    const body = document.body;

    const dispose = hydrate(() => <SplitBodyApp />, document);
    flush();

    expect(document.body).toBe(body);
    setSplitBodyStatus("started");
    flush();
    expect(document.getElementById("split-status")!.textContent).toBe("started");

    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
    dispose();
    setSplitBodyStatus("waiting");
  });

  test("useHead stylesheets: loading sheets neither halt hydration nor resume a gated fragment early", async () => {
    (globalThis as any)._$HY = { events: [], completed: new WeakSet(), r: {}, fe() {} };
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { chunks } = JSON.parse(
      readFileSync(resolve(artifactsDir, "document-shell-styled.json"), "utf-8")
    ) as { chunks: string[] };

    const container = document.createElement("div");
    document.body.appendChild(container);
    applyChunk(container, chunks[0], true);
    const root = container.querySelector("#app-root") as HTMLElement;

    // jsdom never loads sheets: the shell's sheet is pending for all of hydration.
    const dispose = hydrate(() => <StyledIsland />, root);
    flush();
    await sleep(20);
    flush();
    root.querySelector<HTMLElement>("#shell")!.click();
    flush();
    expect(root.querySelector("#shell")!.textContent).toBe("shell 1");

    // The late chunk settles the boundary's `_fr` record while `$dfs` holds
    // the swap on the boundary's own sheet.
    applyChunk(container, chunks[1], false);
    const serverLate = container
      .querySelector<HTMLTemplateElement>('template:not([id^="pl-"])')!
      .content.querySelector("#late");
    await sleep(30);
    flush();
    expect(root.querySelector("#waiting")).not.toBeNull();
    expect(root.querySelector("#late")).toBeNull();

    const link = container.querySelector(`link[href="${STYLED_LATE_CSS}"]`)!;
    // The stream's helpers count the sheet down from a capture-phase listener
    // on the document, so the event alone releases the gate.
    link.dispatchEvent(new Event("load"));
    await sleep(20);
    flush();

    expect(root.querySelectorAll("#late")).toHaveLength(1);
    expect(root.querySelector("#late")).toBe(serverLate);
    root.querySelector<HTMLElement>("#late")!.click();
    flush();
    expect(root.textContent).toBe("shell 1late 1");

    expect(error).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
    error.mockRestore();
    dispose();
    container.remove();
  });
});
