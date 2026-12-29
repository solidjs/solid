---
"@solidjs/signals": patch
---

`createReaction`'s tracking effect no longer takes a hydration id. The server's reaction creates no node, so calling `track()` while hydrating shifted every later sibling's id.
