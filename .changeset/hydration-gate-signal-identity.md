---
"solid-js": patch
"@solidjs/signals": patch
---

Client-source hydration gates (`ssrSource: "client"` memos, stores and effects) no longer shift the identities of later plain signals under deferred hydration, and `createTrackedEffect` now types its `transparent` option.
