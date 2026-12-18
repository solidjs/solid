---
"@solidjs/signals": patch
---

Keep one dependency link per source when a memo rereads shared sources or changes read order, preventing inflated dependency warnings.
