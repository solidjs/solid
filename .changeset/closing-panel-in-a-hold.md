---
"@solidjs/signals": patch
---

A change that reaches a panel which is waiting to close now waits for that panel's answer. Before, the rest of the page showed the new value beside the panel's old data, or the panel showed new content that was not ready.
