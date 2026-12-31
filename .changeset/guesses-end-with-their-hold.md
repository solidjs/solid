---
"@solidjs/signals": patch
---

Optimistic updates no longer stay on screen after everything has answered, when a row beside them was removed during a refresh (#5844) or when saves overlap in two lists (#5846). A row moved by an optimistic update keeps its own content in an open detail while other data refreshes (#5845).
