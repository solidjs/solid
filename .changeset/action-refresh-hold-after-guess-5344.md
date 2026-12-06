---
"@solidjs/signals": patch
---

Hold an action's `refresh()` answer until that action settles even when another action's optimistic guess on the same `createOptimistic` value came first. Merging the refreshing hold with the guess's hold keeps the guess on screen and delivers the staged answer consistently regardless of whether the guess or the refresh started first.
