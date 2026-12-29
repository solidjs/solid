---
"@solidjs/signals": patch
---

An `Errored` fallback now stays up when its reader recovers by reading an answer that an action still holds, until that hold commits, instead of showing the content before its effects apply (#5517).
