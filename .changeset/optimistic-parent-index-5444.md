---
"@solidjs/signals": patch
---

Index live optimistic lanes by their resolved parent so `nestedBlocked` no longer scans every lane on each blocked check. Overlapping actions that share a memo over their values no longer take about n^4 time (#5444).
