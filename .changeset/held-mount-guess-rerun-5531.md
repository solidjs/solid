---
"@solidjs/signals": patch
---

A component mounted under one action's held change no longer shows early when another action's optimistic guess re-runs one of its memos; it stays with the change that mounted it (#5531, a regression from #5521).
