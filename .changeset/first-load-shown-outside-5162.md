---
"@solidjs/signals": patch
---

A Loading boundary's first load that an open action's write re-asked no longer reveals at its landing while a render effect outside the boundary still shows the frame before that write (for example a heading showing the old id). It waits for the action's commit instead, so the page never shows the new content beside the old heading. With nothing outside showing that frame, it still reveals at its landing (#2937).
