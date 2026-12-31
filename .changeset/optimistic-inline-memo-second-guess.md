---
"@solidjs/signals": patch
---

Fix a render effect already on screen missing a second optimistic update when reading a newly created inline memo (such as a compiled `&&` condition) while its previous run was held by the same action's hold (#5861).
