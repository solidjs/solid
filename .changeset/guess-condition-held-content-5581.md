---
"@solidjs/signals": patch
---

A guess read by a `<Show>` or `<Switch>` condition no longer opens a panel before its content is ready: the guess shows at once, and the panel opens when its content arrives (#5581).
