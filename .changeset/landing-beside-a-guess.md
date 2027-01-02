---
"@solidjs/signals": patch
---

A change that finishes while an optimistic update is also changing the same results now shows together with those results. Before, a label could switch to the new value while the results beside it still showed the old one.
