/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 *
 * #5502: a streamed `<Loading>` with an empty fallback, whose content is text
 * outside any element. Hydrated from the shell or after the fragment is in,
 * the page shows the server's text once and a later write replaces it.
 * Replays the chunks test/server/loading-empty-fallback-5502.gen.spec.tsx
 * renders.
 */
import { afterEach, describe, expect, test, vi } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { flush } from "solid-js";
import { hydrate } from "@solidjs/web";
import {
  artifactName,
  contentText,
  createApp,
  emptyFallbacks,
  servedText,
  shapes,
  type EmptyFallback,
  type Shape
} from "../harness/loading-empty-fallback-5502.jsx";
import { bootstrapHydrationGlobal } from "../harness/hydration-bootstrap.js";

const load = (name: string) =>
  JSON.parse(
    readFileSync(
      resolve(dirname(fileURLToPath(import.meta.url)), `../harness/__artifacts__/${name}.json`),
      "utf-8"
    )
  ) as { shell: string; chunks: string[] };

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
async function settle() {
  for (let i = 0; i < 4; i++) {
    await sleep(10);
    flush();
  }
}

function applyChunk(container: HTMLElement, chunk: string, first: boolean) {
  const scriptRe = /<script(?:[^>]*)>([\s\S]*?)<\/script>/g;
  const scripts = [...chunk.matchAll(scriptRe)].map(m => m[1]);
  const stripped = chunk.replace(scriptRe, "");
  if (first) container.innerHTML = stripped;
  else container.insertAdjacentHTML("beforeend", stripped);
  for (const s of scripts) (0, eval)(s);
}

afterEach(async () => {
  await sleep(0);
  delete (globalThis as any)._$HY;
});

const texts = (el: Element): Text[] =>
  [...el.childNodes].flatMap(n =>
    n.nodeType === 3
      ? (n as Text).data
        ? [n as Text]
        : []
      : n.nodeType === 1
        ? texts(n as Element)
        : []
  );

async function run(
  shape: Shape,
  fallbackName: string,
  fallback: EmptyFallback,
  mode: "loaded" | "streamed"
) {
  const name = artifactName(shape, fallbackName);
  const { shell, chunks } = load(name);
  bootstrapHydrationGlobal();
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  const container = document.createElement("div");
  document.body.appendChild(container);
  const { App, write, asks } = createApp(shape, fallback);
  const main = () => container.querySelector("main")!;
  let dispose: (() => void) | undefined;
  try {
    applyChunk(container, shell, true);
    if (mode === "loaded") for (const c of chunks) applyChunk(container, c, false);
    let serverTexts = texts(main());
    dispose = hydrate(() => <App />, container);
    await settle();
    if (mode === "streamed") {
      expect(main().textContent).toBe(servedText(shape));
      for (const c of chunks) applyChunk(container, c, false);
      serverTexts = texts(main());
      await settle();
    }
    expect(main().textContent).toBe(contentText(shape, 1));
    const now = texts(main());
    expect(now.map(n => n.data).join("|")).toBe(serverTexts.map(n => n.data).join("|"));
    if (shape !== "sole") now.forEach((n, i) => expect(n).toBe(serverTexts[i]));
    expect(asks()).toBe(0);

    write(2);
    await settle();
    expect(main().textContent).toBe(contentText(shape, 2));
    expect(asks()).toBe(1);
    const diagnostics = [...warn.mock.calls, ...error.mock.calls].map(c => String(c[0]));
    expect(diagnostics).toEqual([]);
  } finally {
    dispose?.();
    container.remove();
    warn.mockRestore();
    error.mockRestore();
  }
}

describe("#5502: a streamed Loading with an empty fallback", () => {
  for (const shape of shapes) {
    if (shape === "text-fallback") {
      for (const mode of ["loaded", "streamed"] as const)
        test(`${shape}: ${mode}`, () => run(shape, "loading", undefined, mode));
      continue;
    }
    for (const f of emptyFallbacks)
      for (const mode of ["loaded", "streamed"] as const)
        test(`${shape} fallback=${f.name}: ${mode}`, () => run(shape, f.name, f.fallback, mode));
  }
});
