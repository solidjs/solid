---
"@solidjs/web": patch
---

The development build (`web.dev.js`) keeps the `@vite-ignore` comment on its dynamic import, so a Vite dev server that loads it from a `cacheDir` outside `node_modules` no longer warns about it.
