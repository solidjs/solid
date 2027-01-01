---
"@solidjs/signals": patch
---

A boundary's output no longer holds a change when its only readers probe it with `isPending` or `latest`, or have stopped reading it.
