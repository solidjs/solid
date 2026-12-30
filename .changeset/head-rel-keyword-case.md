---
"@solidjs/web": patch
---

`useHead` link `rel` keywords are matched the way HTML matches them: `StyleSheet`, ` stylesheet ` and `stylesheet` are one resource, and a `shortcut icon` registration swaps with a plain `icon` one instead of coexisting with it.
