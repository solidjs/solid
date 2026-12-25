---
"@solidjs/diagnostics": patch
---

`expectNoSilentHolds`, `toHaveNoSilentHolds` and `maxSilentHoldMs: 0` fail on a silent hold measured at 0ms, as under fake timers, instead of passing it.
