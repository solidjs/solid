---
"@solidjs/signals": patch
---

Fix an optimistic guess over a value whose earlier write is still loading: when the write's answer arrived, the content built for the guess showed at once, before its own answer. It now waits for that answer, and what else the write changes waits with it.
