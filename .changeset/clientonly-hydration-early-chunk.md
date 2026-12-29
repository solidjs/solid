---
"@solidjs/web": patch
---

`clientOnly` keeps the server-rendered layout when its module resolves during hydration before a lazy page chunk: the unused fast-path read no longer marks the enclosing pass stale and replays it over the claimed DOM (#5592).
