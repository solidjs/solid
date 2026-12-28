---
"@solidjs/signals": patch
---

Fixes a group of problems with changes that wait for a request, mostly beside `createOptimistic`, `latest()`, `isPending()` and `refresh()`. Updates that froze the page now finish, and an effect in a new row no longer gets `undefined` for a value that has one. Content that stayed closed, blank or on an old answer after every request had answered now shows the final values. Content no longer opens before the data it reads, or beside an older value of the same signal.

A write is no longer lost when it follows two writes in one tick that cancel each other out while an earlier write is still waiting.
