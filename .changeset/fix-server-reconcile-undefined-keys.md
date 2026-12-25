---
"solid-js": patch
---

Server `reconcile` now matches the client transform for `undefined` keys: a key present in the incoming object with value `undefined` stays present, and a key absent from the incoming object is removed even when its current value is `undefined`.
