---
"@solidjs/signals": patch
---

A `createEffect` no longer runs with `undefined` when a retry starts before the error of a failed load has shown (#5900).
