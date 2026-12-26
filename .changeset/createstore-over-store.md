---
"@solidjs/signals": patch
---

`createStore(x)` gives back `x` when `x` is a derived, async or optimistic store, with a setter that writes it, as it does for a plain store. Since 2.0.5 it made an unconnected copy of `x`'s seed. Over a projection it gives back the projection, whose setter cannot write it.
