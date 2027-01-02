---
"@solidjs/signals": patch
---

Content that calls `isPending()` beside an optimistic value that is still waiting on data is no longer rebuilt when its `isPending()` answer has not changed. The rebuild replaced live content with a copy, and the copy could show empty.
