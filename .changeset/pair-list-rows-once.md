---
"@solidjs/signals": patch
---

Reverting an optimistic list edit costs linear work in the number of rows. Each row read scanned the whole list again for rows to pair, so one reverted push onto 10,000 rows took over a second.
