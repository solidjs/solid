---
"@solidjs/signals": patch
---

Refreshing a value that many rows read under one `<Loading>` that shows its content takes less work. Each row no longer checks every other row when the new answer lands.
