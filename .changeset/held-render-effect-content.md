---
"@solidjs/signals": patch
---

Content that a pending change opens now stays with that change when an optimistic update re-runs part of it. Before, a newly picked item could show early, with the previous item's details.
