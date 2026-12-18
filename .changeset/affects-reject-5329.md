---
"@solidjs/signals": patch
---

fix(signals): a declared reload (`affects()` + `refresh()`) whose re-ask rejects no longer leaves `isPending` stuck true (#5329)
