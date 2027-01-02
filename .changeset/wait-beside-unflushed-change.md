---
"@solidjs/signals": patch
---

`resolve` and `until` called right after a write or a `refresh()` no longer answer from before it. In an action, `refresh(x); yield resolve(x)` gives the new answer, and a write followed by a wait no longer sends an extra request for the old input.
