---
"@solidjs/signals": patch
---

Fix an `<Errored>` section staying on its error after a retry succeeded, when a held refresh failed first and `<Show>` or `<For>` content inside it was replaced (#5579).
