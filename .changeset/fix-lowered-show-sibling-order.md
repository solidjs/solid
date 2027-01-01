---
"@solidjs/signals": patch
---

Fix a crash when a lowered `<Show>` closes and a sibling memo triggers a binding that reads the outgoing branch's value.
