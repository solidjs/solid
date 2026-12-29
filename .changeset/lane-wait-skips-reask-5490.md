---
"@solidjs/signals": patch
---

A guess on an optimistic store no longer stays hidden when its lane's only wait is an outstanding `refresh()` re-ask: a re-ask holds nothing new, so the lane no longer waits for it.
