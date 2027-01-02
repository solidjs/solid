import { defineConfig } from "vitest/config";
const A = "/home/user/solid/packages/signals/proto/turns/adapter/index.js";
const T = "/home/user/solid/packages/signals/tests";
export default defineConfig({
  root: "/home/user/solid/packages/signals",
  cacheDir: "/tmp/vt/.cache",
  resolve: { alias: [
    { find: /^(\.\.\/)+src\/index\.js$/, replacement: A },
    { find: /^vitest$/, replacement: "/tmp/vt/node_modules/vitest/dist/index.js" },
  ] },
  define: { __DEV__: "true", __TEST__: "true", __OBSERVE__: "false", __ATTR__: "false" },
  test: { globals: true, include: (process.env.FILES ? process.env.FILES.split(",") : ["tests/**/*.test.ts"]), testTimeout: 3000, hookTimeout: 3000, pool: "forks", reporters: process.env.REP ? [process.env.REP] : ["default"], outputFile: process.env.OUT, teardownTimeout: 1000, dangerouslyIgnoreUnhandledErrors: true },
  server: { fs: { strict: false } },
});
