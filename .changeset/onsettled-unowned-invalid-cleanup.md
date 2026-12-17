---
"@solidjs/signals": patch
---

Report a non-function value returned from an unowned `onSettled` callback (such as the Promise from `scrollTo()`) as an invalid cleanup value instead of `SETTLED_CLEANUP_UNOWNED`.
