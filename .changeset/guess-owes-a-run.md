---
"@solidjs/signals": patch
---

An optimistic update now waits for content that switches on `isPending` to run with it. Before, a heading could show the optimistic value while the panel beside it still showed the old one, sometimes already cleaned up.
