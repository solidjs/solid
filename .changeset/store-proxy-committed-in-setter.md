---
"@solidjs/signals": patch
---

A store proxy read inside an open setter now shows the last committed value until flush. The setter's draft still sees the writes it has staged.
