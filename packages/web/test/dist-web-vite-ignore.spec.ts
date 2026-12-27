// @vitest-environment node
// Vite's dev server serves web.dev.js and warns about an import() it cannot
// analyze (#5694); rollup-plugin-cleanup strips comments its filter does not keep.
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

test("web.dev.js keeps @vite-ignore on the import() in loadModuleAssets", () => {
  const code = readFileSync(new URL("../dist/web.dev.js", import.meta.url), "utf8");
  expect(code).toMatch(/import\(\s*\/\*\s*@vite-ignore\s*\*\/\s*entryUrl\s*\)/);
});
