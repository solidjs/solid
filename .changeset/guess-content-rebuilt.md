---
"@solidjs/signals": patch
---

Fix content an optimistic guess is waiting to show being rebuilt once more as it shows. When a write or a second guess changes that content first, it no longer appears with an older request's answer or with an empty inner part, and some pages that never stopped updating now settle.
