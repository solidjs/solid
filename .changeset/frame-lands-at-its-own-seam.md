---
"@solidjs/signals": patch
---

Fix three problems when an optimistic guess overlaps another change. A reader of `isPending`, a guess and `latest` together could make `flush()` never return. Content on screen could be left without its answer when a guess around it was replacing it. And a waiting write inside a guess's content could clean that content up while it was still on screen.
