---
"solid-js": patch
---

On the server, function-form `createSignal` and `createOptimistic` now honor the `transparent` and `id` options like `createMemo`. They took a child hydration id slot the client does not, so every later `createUniqueId()` and hydration key in the subtree differed between server and client.
