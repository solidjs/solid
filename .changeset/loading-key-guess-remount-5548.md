---
"@solidjs/signals": patch
---

Content mounted for a new key waits for that key's answer while a guess is still out on one of the previous key's rows, so a `<Loading on={key}>` around it shows its fallback. It read the optimistic store's previous value instead (#5548).
