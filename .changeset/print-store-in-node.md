---
"@solidjs/signals": patch
---

A failed `assert.equal` on a store, or `util.inspect` of one at unlimited depth, no longer prints the whole internal graph in development builds. Under Node it could hang or run out of memory (#5842).
