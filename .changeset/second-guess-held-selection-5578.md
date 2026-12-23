---
"@solidjs/signals": patch
---

An optimistic update now shows at once when a reader of the same list is also waiting on another change's request (#5578); it used to stay hidden until that request answered. That other change also no longer lands before its request answers when the only reader of the request also reads the optimistic value.
