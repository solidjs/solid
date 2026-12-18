---
"@solidjs/signals": patch
---

Keep optimistic store derivations standing in across subsequent reads in a pass and re-runs while linked as a stale reader of a foreign action's `refresh()`, and keep untracked `peek()` consistent with `frameRead()` during a standing pass.
