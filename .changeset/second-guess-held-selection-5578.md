---
"@solidjs/signals": patch
---

An optimistic update now shows at once when a reader of the same list is also waiting on another change's request (#5578). It used to stay hidden until that request answered.
