---
"@solidjs/signals": patch
---

`snapshot()` looks inside objects the app never read. A write to something they share or point back to, or a store they hold, was missing from the copy since 2.0.5.
