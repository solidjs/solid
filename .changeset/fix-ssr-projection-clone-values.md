---
"solid-js": patch
---

During SSR, stores derived from an async generator or created with `seedLoadingValue` keep `Date`, `Map`, `Set`, `URL`, bigint, `Infinity`, `NaN` and cyclic values, instead of turning them into strings, `null` or empty objects, or throwing.
