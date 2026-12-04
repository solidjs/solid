---
"solid-js": patch
---

On the server, `createSignal(fn, { lazy: true })` now runs `fn` on the first read.
