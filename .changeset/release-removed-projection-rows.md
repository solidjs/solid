---
"@solidjs/signals": patch
---

A row that changed while in a projection or derived store is garbage collected once it is removed. Since 2.0.5 the store kept it for as long as the store itself lived (#5669).
