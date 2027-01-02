---
"solid-js": patch
---

A hydrated page now creates elements, memos and effects with less script. The first `hydrate()` call used to put `sharedConfig`, an internal object that each of them reads, into V8's slow dictionary mode for the life of the page.
