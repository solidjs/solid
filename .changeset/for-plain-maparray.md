---
"solid-js": patch
---

`<For>` returns its `mapArray` directly again. It had been creating the map lazily on first read, under the component's owner, for a list driver that has since been removed (#3079). That left a closure and a hydration-only special case (#3161) behind for no benefit. Every `<For>` page is about 60 B smaller minified.
