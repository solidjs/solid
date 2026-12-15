---
"@solidjs/signals": patch
---

Do not re-run a pending or errored optimistic guess's truth pass during non-dirty dependency checks, preventing unrelated flushes from entangling with the guess's hold
