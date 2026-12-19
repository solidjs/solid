---
"@solidjs/signals": patch
---

fix(signals): after a landed `refresh()` of an optimistic store, a later input change under a guess is held with the guess's action again (#5253)
