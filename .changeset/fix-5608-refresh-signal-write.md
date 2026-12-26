---
"@solidjs/signals": patch
---

Allow plain signal writes to publish immediately when a memo reads both the signal and a source undergoing an unrelated `refresh()`
