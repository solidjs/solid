---
"@solidjs/signals": patch
---

A `createOptimisticStore` with a fetch function is freed after it unmounts. Once it had been edited and refetched, it stayed in memory, and every later write checked its leftover nodes again.
