---
"@solidjs/signals": patch
---

A computation raised as it is queued now takes what it owns with it, so a removed row's binding no longer runs before the memo that removes it and halts reactivity
