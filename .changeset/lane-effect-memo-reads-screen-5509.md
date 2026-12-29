---
"@solidjs/signals": patch
---

A memo created inside a render effect that a guess mounts now reads another hold's flight the way the effect does, so a compiled `a() ? x : y` prop no longer leaves the new element without its attributes (#5509).
