---
"@solidjs/signals": patch
"solid-js": patch
---

Vite 8 bundles with `createStore` and no optimistic store are 0.8 KB brotli smaller: the optimistic engine's branches are left out of them. Bundles with every kind of store grow by 0.2 KB.
