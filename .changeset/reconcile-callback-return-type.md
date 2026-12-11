---
"@solidjs/signals": patch
---

Fix the `reconcile` callback's declared return type to `void`, matching its runtime behavior of mutating the given state in place and returning nothing.
