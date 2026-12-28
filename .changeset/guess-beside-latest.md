---
"@solidjs/signals": patch
---

An optimistic write over a value derived through `latest()` no longer drops the other `latest()` readers waiting beside it: a render effect could stay blank for good, and a wrong guess could fall back to an older value than the one written (#5118).
