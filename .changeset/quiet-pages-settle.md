---
"@solidjs/signals": patch
---

Fix an endless loop when a component that calls `isPending` also creates a memo that reads an optimistic value, and a signal changes while that value is still waiting for a request
