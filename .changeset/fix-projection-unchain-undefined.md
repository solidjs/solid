---
"@solidjs/signals": patch
---

Fix a crash when a projection or derived store that returned another store returns a plain object while the store holds an unread key set to `undefined`. The key now keeps `undefined` instead of reading through the store it left.
