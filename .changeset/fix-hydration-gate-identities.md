---
"solid-js": patch
"@solidjs/signals": patch
---

Keep deferred hydration identities aligned for plain signals and store roots created after a client source or a hybrid source with a serialized answer. Opening an internal gate after a hybrid retry also leaves unrelated frames deferred.
