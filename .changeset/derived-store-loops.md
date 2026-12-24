---
"@solidjs/signals": patch
---

A derived store over a store whose objects point back at each other, such as a tree with parent links, follows the loop to the same object again. Since 2.0.5 each lap made new objects: `deep()` overflowed the stack, and a write through the link did not show on the parent.
