---
"@solidjs/signals": patch
---

`setSignal`, `recompute` and `read` test the node's own flags before loading a lane or verdict hook, so plain signals and memos no longer pay for engines they do not use once `isPending`, `latest` or `createOptimistic` is bundled. With one `isPending` read at startup, a Node microbench of `propagation:diamond` runs at the speed of a build without the engines, where it was 83 to 100% slower.
