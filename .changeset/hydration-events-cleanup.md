---
"@solidjs/web": patch
---

Guard the global `_$HY` when `runHydrationEvents` clears the hydration event queue, so a client render after a hydration with no delegated events does not throw once `_$HY` is removed.
