---
"@solidjs/signals": patch
---

Fix content that depends on `isPending` being cleaned up while it was still on screen, when its request answered before the others a change was waiting for
