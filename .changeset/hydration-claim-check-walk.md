---
"solid-js": patch
---

Hydration no longer walks the owner chain on every check. Since 2.0.0-rc.20 each hydrated node searched all its ancestors for an error boundary showing its server fallback; it now does so only once a page has one. Deep trees hydrate with less script.
