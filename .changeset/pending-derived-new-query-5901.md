---
"@solidjs/signals": patch
---

`isPending` of something derived from an async memo turns `true` when a new query replaces a running refetch, and stays `false` for a refetch read through a memo over a projection (#5901).
