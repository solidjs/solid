---
"@solidjs/signals": patch
---

A row mounted by a held change no longer shows empty when another action's optimistic guess re-runs its content; the content shows with the row (#5543, a regression from #5533).
