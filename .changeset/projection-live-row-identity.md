---
"@solidjs/signals": patch
---

Keep a projection's row when its derive returns rows of another store and the source replaces the record. The row matched by key keeps its proxy, and so do the objects and keyed rows below it, so `<For>` no longer remounts it (#5707).
