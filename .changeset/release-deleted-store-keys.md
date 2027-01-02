---
"@solidjs/signals": patch
---

A store key that is deleted while nothing reads it frees its memory. Since 2.0.5 it left about 200 bytes behind, so a lookup by ever-new ids kept growing.
