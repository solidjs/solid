---
"@solidjs/signals": patch
---

An action's write can now land after refreshing an async memo when a derived value drops its dependency on a projection and another derived value stays unchanged (#5547).
