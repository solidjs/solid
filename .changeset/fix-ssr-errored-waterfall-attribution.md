---
"solid-js": patch
---

Preserve flight-start attribution when a server `<Errored>` boundary aggregates pending reads, so preloaded parallel work is not reported as an `SSR_BOUNDARY_WATERFALL`.
