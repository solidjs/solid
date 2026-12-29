---
"@solidjs/signals": patch
---

Avoid remounting a `Show` child that writes an async memo's dependency during error recovery when the memo's staged value has not changed.
