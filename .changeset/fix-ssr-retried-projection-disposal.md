---
"solid-js": patch
---

A component retried under a `<Loading>` boundary keeps its chained async `createProjection` stores alive: the pass that joins a pending projection slot now owns the instance's disposal, so the shared projections settle and `renderToStream` ends with the resolved content instead of hanging after the fallback (#5602).
