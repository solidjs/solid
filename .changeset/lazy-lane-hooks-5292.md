---
"@solidjs/signals": patch
---

Importing `isPending`, `latest` or `createOptimistic` no longer slows plain updates as much before any of them is used. The lane hooks now install with the first lane or the first `isPending`/`latest` read instead of at import, so an app that bundles them keeps the plain update paths until it uses them (#5292).
