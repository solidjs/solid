---
"@solidjs/signals": patch
"solid-js": patch
---

New dev diagnostic `RUN_WITH_ANCESTOR_OWNER` (#5280). A running computation that uses `runWithOwner` to create a node on one of its own ancestors gets a warning. A typical case is a memo created lazily on first read under the component's captured owner. That node outlives the code that made it, and it takes the ancestor's next child slot at the moment of the read, which shifts hydration ids so later siblings miss their claims. The fix is to make the owner up front (`const scope = createRoot(() => getOwner())`) and create lazily under it, as `mapArray` does. Re-entries from event handlers, timers and async continuations, re-entries that only read context, and nodes created with an `id` option or `transparent` are not reported. Dev only, with no production bytes.
