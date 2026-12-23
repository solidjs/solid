/** @jsxImportSource @solidjs/web */
import { expect, test } from "vitest";
import { App } from "../harness/onsettled-client-loading-5108.jsx";
import { recordStream, writeArtifact } from "./artifact-recorder.js";

test("#5108: the server renders the overview before the client-only read mounts", async () => {
  const { shell, chunks, rest } = await recordStream(() => <App />);
  expect(shell + rest).toContain('<i id="hydrated">no</i>');
  expect(shell + rest).toMatch(/<b[^>]*id="overview"[^>]*>5<\/b>/);
  writeArtifact("onsettled-client-loading-5108", { shell, chunks });
});
