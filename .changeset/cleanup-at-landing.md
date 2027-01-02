---
"@solidjs/signals": patch
---

Content that is still on screen is no longer cleaned up early when an optimistic update ends beside a pending change. This affected panels that check `isPending` in a memo, and list rows shown beside rows that load again.
