---
"@solidjs/signals": patch
---

Changing a selection no longer waits for a request that only an `isPending()` check reads when the request passes through an error boundary (#5822).
