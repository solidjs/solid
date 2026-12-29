---
"@solidjs/signals": patch
---

Fix nested arrays in `createOptimisticStore` showing an empty first result and keeping stale rows after a refresh overlaps the initial load. Nested arrays in derived `createStore` and `createProjection` also report the correct length on that first result.
