---
"@solidjs/web": patch
---

Frames: a server component whose async read rejects before the first flush, with no server `<Errored>` around it, now answers the frame's `:error` record instead of a bare `:complete` (#5283).
