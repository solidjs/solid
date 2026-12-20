---
"@solidjs/signals": patch
---

Optimistic lanes: a lane no longer stays tied to a held frame after the pass that tied them re-ran without waiting on it, so a later guess on a shown optimistic store shows at once (#5484). A branch mounted by one hold's pass that reads another hold's guess stays with its own hold instead of showing early beside the committed selection (#5485).
