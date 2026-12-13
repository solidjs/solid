---
"@solidjs/web": patch
---

Keep a pending `<Loading>` boundary's server nodes when something beside it re-renders before it resumes. Since 2.0.5 the shared insert tracks those nodes, and a client update next to a boundary still waiting on its module (in dev, the devtools toolbar did this on load) removed them. The boundary then hydrated detached nodes, so its text bindings wrote a second copy (`Clicks: 00`) and dev warned "Hydration structure mismatch". The update now keeps every server element a still-pending boundary will claim, in place and tracked, so a failed preload still replaces them (#5166). This also covers the sibling-boundary case #5320 handled, and the text-only sibling case when the text boundary lands first.
