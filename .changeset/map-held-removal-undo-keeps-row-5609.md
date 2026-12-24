---
"@solidjs/signals": patch
---

`<For>` no longer rebuilds a row that never left the screen when a held removal is undone (#5609). A row a held pass removes is parked until that pass commits, so putting the item back reuses the row instead of disposing what is still on screen.
