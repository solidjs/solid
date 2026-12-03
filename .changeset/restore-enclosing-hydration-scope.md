---
"@solidjs/web": patch
---

Give a hydration root its registry and gather back, and keep it hydrating, when a `hydrate()` call made during its render returns. The rest of the root claimed fresh nodes instead of its server-rendered ones.
