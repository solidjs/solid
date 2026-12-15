---
"@solidjs/signals": patch
---

fix(signals): a strict read that wakes a settled unowned async memo returns its committed value in dev instead of throwing `PENDING_ASYNC_UNTRACKED_READ` (#5307)
