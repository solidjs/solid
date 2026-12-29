---
"@solidjs/signals": patch
---

Rows read beside an answer now show an optimistic change like every other reader when that answer's refresh failed or another write came first. Before, rows from a projection or an optimistic store could keep the old rows until the action ended.
