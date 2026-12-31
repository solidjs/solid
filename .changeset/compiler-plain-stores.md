---
"@solidjs/compiler": minor
---

Add `transformPlainStores(code, { filename, sourceMap })`, a pass for production builds. It rewrites `createStore(value)` to an internal export of `solid-js` where the value cannot be a function, so a bundle without a derived store leaves the projection engine out: 4.9 KB brotli of a 28.4 KB todo app, built as Vite 8 does. The output needs the `solid-js` released with this compiler.
