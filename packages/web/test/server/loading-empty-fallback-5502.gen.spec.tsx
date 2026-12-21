/**
 * @jsxImportSource @solidjs/web
 *
 * Server half of test/hydration/loading-empty-fallback-5502.spec.tsx: renders
 * each shape and writes its shell plus each later chunk.
 */
import { expect, test } from "vitest";
import {
  artifactName,
  createApp,
  emptyFallbacks,
  shapes,
  type EmptyFallback,
  type Shape
} from "../harness/loading-empty-fallback-5502.jsx";
import { recordStream, writeArtifact } from "./artifact-recorder.js";

function cases(): { shape: Shape; fallbackName: string; fallback: EmptyFallback }[] {
  const out: { shape: Shape; fallbackName: string; fallback: EmptyFallback }[] = [];
  for (const shape of shapes) {
    if (shape === "text-fallback") {
      out.push({ shape, fallbackName: "loading", fallback: undefined });
      continue;
    }
    for (const f of emptyFallbacks) out.push({ shape, fallbackName: f.name, fallback: f.fallback });
  }
  return out;
}

for (const c of cases()) {
  const name = artifactName(c.shape, c.fallbackName);
  test(`render ${name} chunks`, async () => {
    const { App } = createApp(c.shape, c.fallback);
    const { shell, chunks } = await recordStream(() => <App />);
    expect(shell).toContain('<template id="pl-');
    if (c.shape === "text-fallback") expect(shell).toContain("loading");
    const rest = chunks.join("");
    expect(rest).toContain("Ada1");
    writeArtifact(name, { shell, chunks });
  });
}
