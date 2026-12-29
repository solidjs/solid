---
"@solidjs/signals": patch
---

A list that is being refreshed now keeps the changes waiting with it off the screen for every reader. Before, an optimistic update could let part of a held selection show early: a detail before its selection, or an id beside the old title.
