---
"@solidjs/signals": patch
---

Fix stale text in streamed `Loading` boundaries that read a memo created before hydration when its source changed while the boundary was pending
