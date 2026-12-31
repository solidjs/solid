---
"@solidjs/signals": patch
---

`isPending` of a `createDeferred` stays false while something it reads is only refreshed, and turns true when a write lands in the same tick as its own `refresh()`.
