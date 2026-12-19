---
"@solidjs/signals": patch
---

Unmounting a `createOptimistic` or `createOptimisticStore` while it refetches no longer holds the action that edited it open forever. Other signals that action wrote stayed on their old value, and later writes to them never showed.
