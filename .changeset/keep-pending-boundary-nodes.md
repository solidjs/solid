---
"@solidjs/web": patch
---

Keep a pending `<Loading>` boundary's server nodes when something beside it re-renders before it resumes. Since 2.0.5 the shared insert tracks those nodes, and a client update next to a boundary still waiting on its module (in dev, the devtools toolbar did this on load) removed them. The boundary then hydrated detached nodes, so its text bindings wrote a second copy (`Clicks: 00`) and dev warned "Hydration structure mismatch". The claim pass now marks the region's unclaimed server nodes, text included, and a client pass keeps them in place while a boundary still waits, so its resume claims them and a failed preload still replaces them (#5166). A sibling boundary's text-only output also survives the other boundary's resume now.
