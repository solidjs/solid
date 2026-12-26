---
"@solidjs/babel-plugin": patch
"@solidjs/compiler": patch
"@solidjs/web": patch
---

Match client DOM truthiness when server rendering `checked`, `selected`, and `muted`, so falsy values such as `0` do not emit those attributes.
