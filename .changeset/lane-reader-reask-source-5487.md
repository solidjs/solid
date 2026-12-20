---
"@solidjs/signals": patch
---

Optimistic lanes: a render effect that reads a node not yet shown, which waits only on a `refresh()` re-ask, no longer holds its lane back, so a later guess (a row moved from one optimistic store into another) reaches the screen (#5487).
