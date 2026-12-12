---
"@solidjs/signals": patch
---

Allow an `onSettled` write after hydration to land while a newly mounted `Loading` boundary catches a client-only read, keeping the server-rendered content visible.
