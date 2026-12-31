---
"@solidjs/signals": patch
---

Fix `flush()` throwing in `laneSeams` when a newly created render effect reads `latest(x)` and `x` under a held creator, and skip disposed or unattached readers when draining `entered` (#5718).
