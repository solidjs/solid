---
"@solidjs/signals": patch
---

A guess read by a `<Show>` or `<Switch>` condition no longer opens a panel before its content is ready: when the write that opens it is held on that content, the guess and the panel now show together (#5581).
