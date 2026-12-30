---
"@solidjs/signals": patch
---

Memoize downstream dependency traversal per mark/unmark epoch so `affects()` and `isPending()` scale linearly with derived store row count (#5815).
