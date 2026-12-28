---
"@solidjs/signals": patch
---

After a failed first load is retried, a child directly under an inlined condition (`<Show>`, a ternary or `&&`) mounts once instead of endlessly when mounting it makes the async memo ask again (#5691).
