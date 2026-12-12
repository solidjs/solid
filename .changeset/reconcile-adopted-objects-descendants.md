---
"@solidjs/signals": patch
---

Reconcile previously adopted objects with written descendants when the same raw object is re-sent to a store slot, so nested values written by an intervening reconcile are not left stale.
