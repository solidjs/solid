---
"@solidjs/signals": patch
---

An `onCleanup` that runs when its content is replaced reads what the screen shows, as it did in 2.0.4: a memo that is waiting for a refetch answers its last value instead of throwing `NotReadyError`, and a change that is still waiting is not visible to it (#5884).
