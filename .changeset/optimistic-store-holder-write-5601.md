---
"@solidjs/signals": patch
---

Fix a write to an optimistic store being ignored when it was made inside the setter of a store that holds it (#5601).
