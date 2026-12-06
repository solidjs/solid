---
"@solidjs/web": patch
---

Set `rel="stylesheet"` before removing `as` when a warmed stylesheet preload link goes live, so the link is never a `rel="preload"` without `as`.
