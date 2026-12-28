---
"@solidjs/signals": patch
---

Content on screen is no longer cleaned up when an optimistic value that was still waiting for a request ends before it was ever shown. The content stays live until what replaces it is ready.
