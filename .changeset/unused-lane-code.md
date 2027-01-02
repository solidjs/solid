---
"@solidjs/signals": patch
---

Apps that use optimistic state without `isPending` or `latest`, or those two without optimistic state, no longer ship the code only the other needs.
