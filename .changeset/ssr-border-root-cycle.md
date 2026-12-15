---
"@solidjs/web": patch
---

Avoid repeatedly walking earlier subtrees when a value being serialized during SSR contains a reference back to its root.
