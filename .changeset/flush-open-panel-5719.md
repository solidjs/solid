---
"@solidjs/signals": patch
---

An action that opens a panel with a guess and writes a signal the panel reads no longer leaves `flush()` spinning in a potential infinite loop (#5719).
