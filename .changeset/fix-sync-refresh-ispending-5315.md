---
"@solidjs/signals": patch
---

Keep `refresh()` on a memo that answers synchronously inside a hold (such as an `action`) classified as a quiet re-ask so `isPending()` stays `false` while the fresh value is staged (#5315).
