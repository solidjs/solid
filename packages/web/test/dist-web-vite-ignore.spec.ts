// @vitest-environment node
// The browser bundles keep loadModuleAssets' @vite-ignore directive (#5694);
// rollup-plugin-cleanup strips comments its filter does not keep.
import { readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";

const PKG_ROOT = realpathSync(fileURLToPath(new URL("../", import.meta.url)));
const BROWSER_BUNDLES = ["web.js", "web.dev.js", "web.observe.js"];

describe("@solidjs/web browser dist keeps the @vite-ignore directive", () => {
  for (const file of BROWSER_BUNDLES) {
    test(`${file} keeps @vite-ignore on the module import`, () => {
      const code = readFileSync(join(PKG_ROOT, "dist", file), "utf8");
      expect(code).toMatch(/import\(\s*\/\*\s*@vite-ignore\s*\*\/\s*entryUrl\s*\)/);
      expect(code).not.toMatch(/import\(\s*entryUrl\s*\)/);
    });
  }
});
