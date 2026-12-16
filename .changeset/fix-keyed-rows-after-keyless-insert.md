---
"@solidjs/signals": patch
---

Preserve the store proxies of surviving keyed rows when `reconcile` or `createProjection` inserts an item without a key before them.
