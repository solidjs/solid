---
"@solidjs/signals": patch
---

Preserve `REACTIVE_OWNER_READS` across recomputes and check `REACTIVE_CHECK` ancestors sitting below a computation before running it, preventing lowered `<Show>` and fragment ternary siblings from running before their owning branch closes and halting reactivity (#5869).
