---
"@solidjs/signals": patch
---

`reconcile` looks up each row's store target once per pass and reads an unwritten row's own keys straight from its source object, so keyed reconciles over fresh, unchanged rows do less work.
