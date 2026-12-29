---
"@solidjs/signals": patch
---

`setStore(storePath(nextArray))` on a root array store now drops trailing items when `nextArray` is shorter, matching `storePath("items", nextArray)` on a nested array.
