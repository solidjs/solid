/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 *
 * Removing the last pending streamed boundary before its fragment arrives
 * ends hydration from inside that boundary's cleanup. `clientOnly` must still
 * swap its component in, and `onHydrationEnd` callbacks registered after it
 * must still run. Replays the chunks test/server/client-only-dismiss.gen.spec.tsx
 * renders.
 */
import { afterEach, expect, test, vi } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { flush, onHydrationEnd } from "solid-js";
import { sharedConfig } from "solid-js/internal";
import { hydrate } from "@solidjs/web";
import { createDismissApp } from "../harness/client-only-dismiss.jsx";

const artifact = JSON.parse(
  readFileSync(
    resolve(
      dirname(fileURLToPath(import.meta.url)),
      "../harness/__artifacts__/client-only-dismiss.json"
    ),
    "utf-8"
  )
) as { shell: string; chunks: string[] };

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

afterEach(async () => {
  await sleep(0);
  delete (globalThis as any)._$HY;
});

test("clientOnly mounts and onHydrationEnd runs after a pending boundary is removed", async () => {
  (globalThis as any)._$HY = { events: [], completed: new WeakSet(), r: {}, fe() {} };
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  const container = document.createElement("div");
  document.body.appendChild(container);
  const scriptRe = /<script(?:[^>]*)>([\s\S]*?)<\/script>/g;
  container.innerHTML = artifact.shell.replace(scriptRe, "");
  for (const [, s] of artifact.shell.matchAll(scriptRe)) (0, eval)(s);

  const { App, dismiss } = createDismissApp();
  const dispose = hydrate(() => <App />, container);
  let ended = 0;
  onHydrationEnd(() => ended++);
  await sleep(5);
  flush();
  expect(sharedConfig.isHydrationInProgress!()).toBe(true);
  expect(container.textContent).toBe("preview-loadingwidget-fallback");

  dismiss();
  flush();
  await sleep(10);
  flush();

  expect(container.textContent).toBe("widget");
  expect(ended).toBe(1);
  expect(sharedConfig.isHydrationInProgress!()).toBe(false);
  expect([...warn.mock.calls, ...error.mock.calls]).toEqual([]);
  dispose();
  container.remove();
  warn.mockRestore();
  error.mockRestore();
});
