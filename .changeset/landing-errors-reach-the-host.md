---
"@solidjs/signals": patch
---

An error thrown by the update an async answer triggers is no longer treated as that answer's own failure. The error reaches the host, and data whose update ran a throwing `onCleanup` stays loaded.
