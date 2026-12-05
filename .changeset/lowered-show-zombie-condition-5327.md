---
"@solidjs/signals": patch
---

Fix a production-compiled `<Show>` whose condition reads `isPending()` re-running without end while a refetch is in flight. The lowered `<Show>` makes a new condition memo on every pass, and the old one, kept as a zombie during the hold, was re-run at the end of each flush and woke the `<Show>` again. A zombie that only its own owner reads is no longer re-run.
