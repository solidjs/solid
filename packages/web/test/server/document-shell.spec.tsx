/**
 * @jsxImportSource @solidjs/web
 *
 * Server half of the document-shell pattern tests (#3000) — see
 * test/harness/document-shell.tsx. Renders the NoHydration document with the
 * Hydration island and pins the exact app-root markup the client half
 * hydrates against.
 */
import { describe, expect, test } from "vitest";
import {
  App,
  AsyncApp,
  Shell,
  HeadShellApp,
  RegistryOnlyHeadApp,
  SplitBodyApp,
  StyledIsland,
  APP_ROOT_MARKUP,
  STYLED_SHELL_CSS,
  STYLED_LATE_CSS
} from "../harness/document-shell.jsx";
import { hydrationRecordKeys } from "../harness/hydration-records.js";
import { recordStream, writeArtifact } from "./artifact-recorder.js";

// The shell, then each later chunk.
async function collectChunks(code: () => any): Promise<string[]> {
  const { shell, chunks } = await recordStream(code);
  return [shell, ...chunks];
}

describe("document-shell pattern — server render (#3000)", () => {
  test("NoHydration shell + Hydration island gives the app a clean id namespace", async () => {
    const html = (
      await collectChunks(() => (
        <Shell>
          <App />
        </Shell>
      ))
    ).join("");

    // The island's markup is exactly what the client half hydrates against.
    expect(html).toContain(`<div id="app-root">${APP_ROOT_MARKUP}</div>`);
    // The shell itself is out of the hydration namespace: the only _hk on
    // the page belongs to the island (a document-tree id like the plain
    // component shape's _hk=10 would be unclaimable by hydrate(<App/>)).
    expect(html.match(/_hk/g)).toHaveLength(1);
  });

  test("async island: serialized records live in the island namespace", async () => {
    const chunks = await collectChunks(() => (
      <Shell>
        <AsyncApp />
      </Shell>
    ));
    const html = chunks.join("");

    // The async memo's serialized record is keyed under the island's ids —
    // "0", not a document-tree id (the plain-component shape serializes the
    // same record as "10", which a subtree hydrate() can never look up).
    const rKeys = hydrationRecordKeys(html);
    expect(rKeys).toContain("0");
    expect(rKeys).not.toContain("10");
    expect(html).toContain("server-data");

    // The client half replays these chunks and must adopt the record by id.
    writeArtifact("document-shell-async", { chunks });
  });

  test("useHead + shell-authored head: prelude splices ahead of authored children (#3081)", async () => {
    const html = (await collectChunks(() => <HeadShellApp />)).join("");

    // The charset prelude lands immediately after the <head> open tag —
    // BEFORE the shell's own first child. This placement is deliberate
    // (charset within the first 1024 bytes; base before URL-bearing tags);
    // the client's head walk starts after the compiled `<!--h-->` marker.
    expect(html).toMatch(
      /<head><meta charset="utf-8" data-dh="charset"><!--h--><meta name="shell-owned"/
    );
    // The title winner is a byte rewrite of the shell's static <title> in
    // its authored position: data-dh ownership plus the data-dhf stash of
    // the fallback text. It is NOT an inserted tag.
    expect(html).toContain(
      `<title data-dh="title" data-dhf="shell fallback">managed title</title>`
    );

    // The client half hydrates against exactly these bytes.
    writeArtifact("document-shell-usehead", { html });
  });

  test("useHead with no shell-authored head children: head holds only registry tags", async () => {
    const html = (await collectChunks(() => <RegistryOnlyHeadApp />)).join("");

    expect(html).toMatch(
      /<head><title data-dh="title">registry title<\/title><meta [^>]*data-dh="[^"]*"><\/head>/
    );

    writeArtifact("document-shell-registry-only-head", { html });
  });

  test("a slot after <body> renders after </body>", async () => {
    const html = (await collectChunks(() => <SplitBodyApp />)).join("");
    writeArtifact("document-split-body", { html });

    expect(html).toMatch(/<\/body><!--\/--><!--\$--><!--\/--><\/html>$/);
  });

  test("useHead stylesheets: shell sheet in the head, late sheet gates its fragment swap", async () => {
    const chunks = await collectChunks(() => (
      <Shell>
        <StyledIsland />
      </Shell>
    ));
    const [shell, ...late] = chunks;
    const rest = late.join("");

    writeArtifact("document-shell-styled", { chunks: [shell, rest] });

    expect(shell).toContain(`<link rel="stylesheet" href="${STYLED_SHELL_CSS}">`);
    expect(shell).toContain("waiting");
    // The fragment's swap waits on the sheet's load, but its `_fr` record
    // settles in the same chunk: the client must not resume before the swap.
    expect(rest).toContain(`href="${STYLED_LATE_CSS}" data-dfc="`);
    expect(rest).not.toMatch(/\son(?:load|error)=/);
    expect(rest).toMatch(/\$dfs\("[^"]+",1,0\)/);
    expect(rest).not.toMatch(/\$df\("/);
  });
});
