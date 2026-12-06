---
"@solidjs/web": patch
---

Cancel a root's deferred render when it is disposed before its module preload lands. The root rendered anyway once the module arrived and stayed live with no way to dispose it, and its wait kept hydration open.
