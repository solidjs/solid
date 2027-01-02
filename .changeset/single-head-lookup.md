---
"@solidjs/web": patch
---

`assembleDocument()` looks up the opening `<head>` once instead of once per use. The rendered output doesn't change.
