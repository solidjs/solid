---
"@solidjs/signals": patch
---

`latest()` of an optimistic value keeps the guess until its action's changes show. Before, when the action had finished and its data had answered, a new branch that asked for more data kept those changes back, but a label reading `latest(saving)` already dropped the flag beside the old content.
