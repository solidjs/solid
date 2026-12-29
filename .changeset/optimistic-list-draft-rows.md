---
"@solidjs/signals": patch
---

Three `createOptimisticStore` list regressions from 2.0.5 are fixed. An async derive that moves its draft's rows after an `await` (`reverse()`, `unshift()`, `sort()`, a swap) no longer duplicates or loses rows. A row the derive puts back in its slot under a pending guess keeps the field values it just wrote. A row moved in from another optimistic store no longer shows twice when an older action's answer lands.
