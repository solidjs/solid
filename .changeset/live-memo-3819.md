---
"@solidjs/signals": patch
"solid-js": patch
---

A live memo now connects as soon as Solid commits its server value, even if another `<Loading>` boundary still waits. A late boundary reads the server value first, then the live update or error (#3819).
