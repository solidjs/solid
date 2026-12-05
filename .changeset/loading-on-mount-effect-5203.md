---
"@solidjs/signals": patch
---

Defer mid-flush `ASYNC_OUTSIDE_LOADING_BOUNDARY` diagnostics until after `settle()`, so pending reads inside a `<Loading on>` boundary whose `on` computation sits higher in the heap run and re-arm the boundary before the warning is evaluated.
