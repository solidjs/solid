/** @jsxImportSource @solidjs/web */
import { expect, test } from "vitest";
import { createApp, shapes } from "../harness/empty-loading-5502.jsx";
import { recordStream, writeArtifact } from "./artifact-recorder.js";

for (const shape of shapes)
  test(`record a streamed Loading with ${shape}`, async () => {
    const { App } = createApp(shape);
    const { shell, chunks } = await recordStream(() => <App />);
    expect(shell).toContain('id="pl-');
    expect(chunks.join("")).toContain("Ada1");
    writeArtifact(`empty-loading-5502-${shape}`, { shell, chunks });
  });
