---
"@solidjs/signals": patch
---

Changing a selection inside an action no longer waits for the new selection's request when the content is behind an `isPending` check that covers it: it shows the pending state at once, as a plain setter does. Content behind an `isPending` check that does not cover its request again shows together with the selection.
