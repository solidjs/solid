---
"@solidjs/signals": patch
---

`isPending` turns `true` when a refresh and a new query, or another write the result waits with, happen in the same tick (#5909).
