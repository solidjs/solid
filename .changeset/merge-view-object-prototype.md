---
"@solidjs/signals": patch
---

A `merge()` view over plain objects, and an `omit()` over one, now returns an earlier source's own property before a later source's inherited `Object.prototype` method, and keeps `Object.prototype` methods after its key table is built, so `String(props)` no longer throws after a spread (#5559).
