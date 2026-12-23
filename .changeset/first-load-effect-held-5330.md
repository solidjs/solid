---
"@solidjs/signals": patch
---

A `createEffect` over an async memo's first answer now waits for the action that changed the memo's input, and runs once when that action ends (#5330). A write made during a first load is held the same way whether the pending value is read directly or through a memo.
