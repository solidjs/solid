---
"@solidjs/compiler": patch
---

Compile an element with many sibling children in time linear in the sibling count. The DOM transform derived three facts per child by rescanning its siblings: whether the child needs a walk id (`detectExpressions`), whether a dynamic slot is boxed by text, and whether the parent has more than one child. It now computes them once per element. Output is unchanged.
