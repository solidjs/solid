---
"@solidjs/signals": patch
---

Large async lists appear and update much faster. Revealing a `<Loading>` boundary, or a held update, with many pending rows no longer checks every remaining row again each time one finishes.
