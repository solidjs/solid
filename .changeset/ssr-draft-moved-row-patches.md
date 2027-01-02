---
"solid-js": patch
---

During SSR, a store streamed from an async generator now patches only the row that was written after its draft moved rows (`sort`, `reverse`, a swap by assignment, `splice` with `unshift`). A write to a moved row used to send a second patch for the index the row had before the move, so the hydrated store changed another row that the server never touched.
