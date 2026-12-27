---
"@solidjs/signals": patch
---

A projection whose derive returns rows of another store keeps each row when the source replaces its record (#5707). The row matched by key keeps its proxy and reads the new record, and so do the objects and keyed list rows below it, so `<For>` no longer disposes and remounts it. A switch of record or store that a pending update holds also no longer shows early in untracked reads.
