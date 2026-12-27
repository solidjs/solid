---
"@solidjs/signals": patch
---

perf(signals): skip the separate getter check on untracked store reads, so `store.byId[id]` in an event handler looks the key up twice instead of three times
