---
"@solidjs/signals": patch
---

A change to the input of a sync `createOptimistic(() => …)` memo that carries a live guess is now held with the guess's hold, as it already was for an async memo: the screen no longer shows the new input beside a guess written over the old one (D-34, #5314).
