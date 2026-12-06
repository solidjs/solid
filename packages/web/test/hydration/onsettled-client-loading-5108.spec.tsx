/** @jsxImportSource @solidjs/web */
import { afterEach, expect, test, vi } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { flush } from "solid-js";
import { hydrate } from "@solidjs/web";
import { App } from "../harness/onsettled-client-loading-5108.jsx";
import { bootstrapHydrationGlobal } from "../harness/hydration-bootstrap.js";

const artifact = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../harness/__artifacts__/onsettled-client-loading-5108.json"
);
const nextTask = () => new Promise(resolve => setTimeout(resolve, 0));

function applyChunk(container: HTMLElement, chunk: string, first: boolean) {
  const scriptRe = /<script(?:[^>]*)>([\s\S]*?)<\/script>/g;
  const scripts = [...chunk.matchAll(scriptRe)].map(m => m[1]);
  const stripped = chunk.replace(scriptRe, "");
  if (first) container.innerHTML = stripped;
  else container.insertAdjacentHTML("beforeend", stripped);
  for (const s of scripts) (0, eval)(s);
}

afterEach(async () => {
  await nextTask();
  delete (globalThis as any)._$HY;
});

async function settle() {
  await nextTask();
  flush();
}

test("#5108: a fresh Loading catches its first read while the hydrated overview stays visible (F-1, F-4)", async () => {
  const { shell, chunks } = JSON.parse(readFileSync(artifact, "utf8")) as {
    shell: string;
    chunks: string[];
  };
  const list = Promise.withResolvers<void>();
  const overview = Promise.withResolvers<void>();
  const inbox = Promise.withResolvers<string[]>();
  const readInbox = vi.fn(() => inbox.promise);
  bootstrapHydrationGlobal();
  const container = document.createElement("div");
  document.body.appendChild(container);
  let dispose: (() => void) | undefined;
  try {
    applyChunk(container, shell, true);
    for (const chunk of chunks) applyChunk(container, chunk, false);
    const block = container.querySelector("#overview");
    expect(block?.textContent).toBe("5");
    expect(container.querySelector("#hydrated")?.textContent).toBe("no");
    dispose = hydrate(
      () => <App listReady={list.promise} overviewReady={overview.promise} inbox={readInbox} />,
      container
    );
    await settle();
    expect(container.querySelector("#overview")).toBe(block);

    overview.resolve();
    await settle();
    expect(container.querySelector("#overview")?.textContent).toBe("5");

    list.resolve();
    await settle();
    expect(readInbox).toHaveBeenCalled();
    expect(container.querySelector("#overview")?.textContent).toBe("5");
    expect(container.querySelector("#hydrated")?.textContent).toBe("yes");
    expect(container.querySelector("#inbox")).toBeNull();

    inbox.resolve(["message"]);
    await settle();
    expect(container.querySelector("#inbox")?.textContent).toBe("1");
    expect(container.querySelector("#overview")?.textContent).toBe("5");
  } finally {
    dispose?.();
    container.remove();
  }
});
