---
"@solidjs/signals": patch
---

A newly created render effect that reads an optimistic store whose async source another action still holds now waits under its `Loading` instead of showing the store's stale contents (#5532).
