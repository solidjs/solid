---
"solid-js": patch
"@solidjs/web": patch
---

Keep hydration open while a root waits on its module preload. Another root finishing first ended hydration for the page: `onHydrationEnd` fired and early input on the waiting root was lost before it claimed anything. A root that starts in the same tick after another root finished now also cancels that root's queued cleanup, which marked the page done and cleared the new root's registry. The same holds for a root started from an `onHydrationEnd` callback.
