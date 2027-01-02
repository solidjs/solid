---
"@solidjs/signals": patch
---

Content that calls `isPending()` is no longer cleaned up while it is still on screen, when its replacement has to wait, whether an effect or a memo built it.
