---
"@solidjs/signals": patch
"solid-js": patch
---

Fix the `reconcile` callback's declared return type to `void`, matching its runtime behavior of mutating the given state in place and returning nothing. The server `reconcile` now returns nothing too, so a nested `reconcile(value)(draft.field)` behaves the same on the server and the client (#5379).
