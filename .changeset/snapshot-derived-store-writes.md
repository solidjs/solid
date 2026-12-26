---
"@solidjs/signals": patch
---

`snapshot()` and `deep()` include writes made through a derived store to another store it reads: one held in its initial value, or a list in one its function returns. They were missing from the copy since 2.0.5.
