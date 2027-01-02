---
"@solidjs/signals": patch
---

A shown error no longer disappears when a dependency loads again and settles to an equal value; the failed computation asks again when its input settles (#5833)
