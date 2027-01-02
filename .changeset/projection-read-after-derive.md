---
"@solidjs/signals": patch
---

A read that is the first to run a projection in an update sees what that run left. When the run made the projection mirror another store's list, such a read got an internal marker in place of the value and stayed stale; when the run stopped mirroring one, it threw.
