---
"@solidjs/signals": patch
---

Park an explicit `dispose()` onto a held pass's pending frame so a `<For>` / `mapArray` / `repeat` row removed by a held change runs `onCleanup` only when the hold commits, not while the row is still on screen (#5459).
