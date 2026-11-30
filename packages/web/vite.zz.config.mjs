// Scratch: run web specs against signals SOURCE (no build) — for tracing only.
import base from "./vite.config.mjs";
import { mergeConfig } from "vitest/config";
export default mergeConfig(base, {
  define: { __DEV__: "true", __OBSERVE__: "true", __TEST__: "false" },
  resolve: { alias: [{ find: /^@solidjs\/signals$/, replacement: "/workspace/solid-rw4/packages/signals/src/index.ts" }] },
  test: { server: { deps: { inline: [/solid-js/, /@solidjs\//, /packages\/solid\//, /packages\/signals\//] } } }
});
