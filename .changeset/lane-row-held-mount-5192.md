---
"@solidjs/signals": patch
---

Fix a `<For>` row rendering blank when an optimistic guess shows a row that a held update had just mounted (#5192): the guess now mounts its own row instead of reusing one whose bindings wait for the held update.
