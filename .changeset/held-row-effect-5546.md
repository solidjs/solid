---
"@solidjs/signals": patch
---

A `createEffect` in a list row that an action or a pending read still holds no longer runs when an optimistic write changes what it reads. It runs when the row shows (#5546).
