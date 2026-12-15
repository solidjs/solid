Existing signals tests run against the prototype through `adapter.js` (main's API
over the prototype engine). Setup: a directory with `src/index.js` = adapter.js,
`tests/` = copies of packages/signals/tests/*.test.ts, `vitest.config.mjs`, and
packages/signals' node_modules linked; `npx vitest run`. `PROTO=/path/base.js`
selects the stripped build.
