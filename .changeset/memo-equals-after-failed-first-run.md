---
"@solidjs/signals": patch
---

A memo whose earlier runs only threw no longer calls its `equals` comparator with `undefined` when its first value lands.
