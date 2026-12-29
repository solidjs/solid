---
"@solidjs/signals": patch
---

`onSettled` callbacks and effects at the end of an action run after the screen shows that end. A `refresh()` made there no longer keeps the old screen over the new values, which drew blank rows at the next optimistic change
