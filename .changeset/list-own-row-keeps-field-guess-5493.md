---
"@solidjs/signals": patch
---

A field guess on a keyed optimistic store row is no longer lost when a later setter returns a list that moves another row. The setter's carried-over row stays the store's own row, with its fields' guesses, instead of being swapped for the server's copy of that key.
