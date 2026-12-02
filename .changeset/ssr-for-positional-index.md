---
"solid-js": patch
---

Pass the numeric row index to every `<For keyed={false}>` callback during server rendering, including callbacks that use a default or rest parameter.
