---
"@solidjs/signals": patch
---

Fix held updates and `isPending()` getting stuck when a pending memo or derived store is disposed while still observed (#5709).
