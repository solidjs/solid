---
"@solidjs/signals": patch
---

The docs for `refresh` say how to read a store's new rows inside an action: `latest(() => store.row)`, since a plain read sees the screen until the action commits.
