---
"@solidjs/signals": patch
---

A `createStore` setter that returns an object the store was given shows exactly that object: writes made below it since are undone also when nothing was reading them, in a plain store and in one derived from a seed. One row's nested object is no longer merged into the object another row lent it.
