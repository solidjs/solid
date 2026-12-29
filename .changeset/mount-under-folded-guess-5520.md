---
"@solidjs/signals": patch
---

A list mounted while an optimistic keyed list's guess is folded over a newer answer now shows the guess, like the rest of the screen, instead of waiting on the action's hold (or, under an `Errored`, showing a blank row from the held answer) (#5520).
