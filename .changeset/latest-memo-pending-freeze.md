---
"@solidjs/signals": patch
---

Fix two freezes with `isPending`: an async memo that reads `latest()` through another memo, and a guess read by a mount that is still waiting on its first data
