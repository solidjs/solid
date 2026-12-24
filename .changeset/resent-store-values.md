---
"@solidjs/signals": patch
---

Show a value that a projection, derived store or `reconcile()` had shown before when it is sent again. Going from A to B and back to A kept B's nested values since 2.0.5. A `markRaw` value replaced by an async answer updates again too.
