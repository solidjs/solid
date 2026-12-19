---
"@solidjs/signals": patch
---

fix(signals): a held pass's previous reads no longer lift heights against current ones, which could grow the scheduler heap until `RangeError: Invalid array length` (#5468)
