---
"@solidjs/signals": patch
---

The `StoreNode` type comment no longer points at `store[$TARGET]`: detect a store with `value?.[$PROXY] === value` and compare proxies for identity (#5512).
