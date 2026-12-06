---
"@solidjs/signals": minor
---

An app can now leave out async support by defining `__SOLID_ASYNC__` as `false` in its bundler, for example `define: { __SOLID_ASYNC__: "false" }` in Vite. A promise or async iterable returned from a computation is then stored as a plain value, and the development build throws when one is returned. Without the define, async works as before.
