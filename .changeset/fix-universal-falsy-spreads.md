---
"@solidjs/universal": patch
---

Treat a falsy JSX spread, such as `{...(cond() && props)}`, as empty in custom renderers, matching `@solidjs/web`. A lone static or reactive spread and a layered spread no longer throw when the condition is false, and turning it false restores the props from earlier spreads.
