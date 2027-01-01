---
"@solidjs/signals": patch
---

An optimistic update to items on screen inside a `<Loading>` shows at once while the next selection loads, and an inline condition such as `disabled={full() && ready}` follows a second optimistic update.
