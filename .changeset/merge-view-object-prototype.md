---
"@solidjs/signals": patch
---

A `merge()` view over plain objects, and an `omit()` over one, now returns an earlier source's own property before a later source's inherited `Object.prototype` method and keeps `Object.prototype` members (and `in`, `getOwnPropertyDescriptor` and `getPrototypeOf`) consistent before and after its key table is built (#5559).
