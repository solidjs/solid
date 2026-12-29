---
"@solidjs/signals": patch
---

A memo created while an optimistic store's `refresh()` is out, before any guess on that store, now re-runs when a later guess lands on it, so it agrees with the lists that already show that guess (#5514).
