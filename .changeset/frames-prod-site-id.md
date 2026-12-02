---
"@solidjs/web": patch
---

Frames: in production, sibling mounts of one server component (and `<For>` rows) get their own `data-fid` site again instead of all sharing the first one (#5281).
