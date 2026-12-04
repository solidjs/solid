---
"solid-js": patch
---

Run the cleanup returned by `createRenderEffect` when its server-side owner is disposed, including when the effect first runs after an async dependency resolves.
