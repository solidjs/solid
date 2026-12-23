---
"@solidjs/signals": patch
---

A branch opened by `latest()` whose content is still loading keeps its fallback until the pending write lands, while other `latest()` reads beside it update at once. `<Show>` now gives the same screen whether or not the compiler lowers it (#5092).
