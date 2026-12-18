---
"@solidjs/web": patch
---

Avoid a second serialization walk when a payload refers back to its root and needs no replacements.
