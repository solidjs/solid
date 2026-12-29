---
"@solidjs/signals": patch
---

An `Errored` fallback always receives the error it shows. When several loads failed under an optimistic action, `error()` could return `undefined` or the fallback could fail to appear.
