---
"@solidjs/signals": patch
---

Fix a `<For>` row removed by a held update running its `onCleanup` while the row was still on screen (#5459): an owner disposed by its parent's running pass now parks like the rest of that pass's old frame and is torn down when the pass commits.
