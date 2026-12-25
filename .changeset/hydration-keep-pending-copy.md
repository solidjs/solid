---
"@solidjs/web": patch
---

Hydrating a page with a pending `<Loading>` or `lazy()` boundary no longer copies every inserted list to look for server nodes to keep. It now copies one only where such a node exists.
