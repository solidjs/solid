---
"@solidjs/signals": patch
---

Exclude writes performed inside `reconcile()` from the `IMMUTABLE_UPDATE_IN_STORE` spread-copy census so merging external data with `reconcile(data, key)` does not false-positive on nested unkeyed objects.
