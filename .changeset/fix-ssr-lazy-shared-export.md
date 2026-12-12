---
"solid-js": patch
---

Fix server rendering of `lazy()` wrappers that select different exports from one cached import promise. Each wrapper now renders its own component, including after preload.
