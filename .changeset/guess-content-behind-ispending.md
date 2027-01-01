---
"@solidjs/signals": patch
---

Fix a freeze, and a frame with a removed panel on screen, when an effect builds content behind an `isPending` check and an optimistic guess changes what it shows while an earlier write still waits. The guess now waits for the content it built.
