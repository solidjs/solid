---
"@solidjs/signals": patch
---

A hydration claim now reads the server's snapshot even while a client write is held, instead of joining that hold and rendering next to the server-rendered page (#5614).
