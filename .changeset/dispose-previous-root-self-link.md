---
"@solidjs/signals": patch
---

Disposing the previous run's child root from an effect's compute cleans it up once and returns from the flush instead of hanging (#5649).
