---
"solid-js": patch
---

`dynamic` no longer throws in dev mode when its source resolves to a frozen or non-extensible component function. The `$DEVCOMP` brand is now skipped for such a function in the reactive path, as it already was for `{ static: true }` and `createComponent`.
