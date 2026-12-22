/** @jsxImportSource @solidjs/web */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, expect, test } from "vitest";
import { hydrate } from "@solidjs/web";
import { applyChunk, quiesce } from "../consistency/generic/support.js";
import { createApp, shapes } from "../harness/empty-loading-5502.jsx";
import { bootstrapHydrationGlobal } from "../harness/hydration-bootstrap.js";

afterEach(() => {
  delete (globalThis as any)._$HY;
});

for (const shape of shapes)
  test(`claims streamed Loading text with ${shape} exactly once`, async () => {
    const { shell, chunks } = JSON.parse(
      readFileSync(
        resolve(
          dirname(fileURLToPath(import.meta.url)),
          `../harness/__artifacts__/empty-loading-5502-${shape}.json`
        ),
        "utf-8"
      )
    ) as { shell: string; chunks: string[] };
    const { App, next } = createApp(shape);
    const container = document.body.appendChild(document.createElement("div"));
    const text = () => container.querySelector("main")!.textContent;
    bootstrapHydrationGlobal();
    applyChunk(container, shell, true);
    const dispose = hydrate(() => <App />, container);
    try {
      await quiesce();
      expect(text()).toBe(
        shape === "sole" ? "" : shape === "fallback" ? "ProfileloadingEnd" : "ProfileEnd"
      );

      for (const chunk of chunks) applyChunk(container, chunk);
      await quiesce();
      expect(text()).toBe(shape === "sole" ? "Hello Ada1!" : "ProfileAda1End");

      next();
      await quiesce();
      expect(text()).toBe(shape === "sole" ? "Hello Ada2!" : "ProfileAda2End");
    } finally {
      dispose();
      container.remove();
    }
  });
