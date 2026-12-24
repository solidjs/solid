---
"@solidjs/signals": patch
---

`isPending` of a memo stays `true` when an optimistic update re-runs the memo while its new question is still in flight (#5621).
