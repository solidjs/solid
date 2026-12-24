---
"@solidjs/signals": patch
---

A `<Loading>` mounted while an action is out shows its content when the answer it waits on arrives, instead of keeping its fallback until the action ends, when the content reads `latest()` or a guess (#5588).
