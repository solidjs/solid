---
"@solidjs/web": patch
"solid-js": patch
---

A client-rendered root no longer throws `Cannot get child id from owner without an id` when it renders while another root's `hydrate()` waits for modules, or when its update is still queued as a hydration pass starts (#5858).
