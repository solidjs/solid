/**
 * @jsxImportSource @solidjs/web
 *
 * Server half of test/hydration/client-only-dismiss.spec.tsx: renders the
 * page and writes its shell plus the preview's later chunk.
 */
import { expect, test } from "vitest";
import { createDismissApp } from "../harness/client-only-dismiss.jsx";
import { recordStream, writeArtifact } from "./artifact-recorder.js";

test("render client-only-dismiss chunks", async () => {
  const { App } = createDismissApp();
  const { shell, chunks } = await recordStream(() => <App />);
  expect(shell).toContain("preview-loading");
  expect(shell).toContain("widget-fallback");
  expect(chunks).toHaveLength(1);
  expect(chunks[0]).toContain("preview-data");
  writeArtifact("client-only-dismiss", { shell, chunks });
});
