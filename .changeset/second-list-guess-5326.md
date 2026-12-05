---
"@solidjs/signals": patch
---

Show a second whole-list guess on a keyed `createOptimisticStore` that rewrites a row back to the value its truth holds while an earlier guess on that row is still out. The list used to treat the rewritten row as the truth's own row, which is the row already shown, so it wrote nothing and the first guess stayed on screen.
