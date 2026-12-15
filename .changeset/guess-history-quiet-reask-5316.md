---
"@solidjs/signals": patch
---

A `refresh()` stays quiet (`isPending` is `false`) after an optimistic write elsewhere in the app. Before, the first guess anywhere stopped every later re-ask from counting as quiet, in any root, so refreshes reported pending and later guesses warned `OPTIMISTIC_WRITE_WHILE_LOADING`.
