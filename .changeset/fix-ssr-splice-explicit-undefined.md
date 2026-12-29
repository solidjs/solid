---
"solid-js": patch
---

Server projection and derived store drafts no longer drop the rows after the insertion point when `splice` receives an explicit `undefined` delete count. Like `Array.prototype.splice`, only a call that omits the delete count removes the rest of the array, and the generated patches match the edit.
