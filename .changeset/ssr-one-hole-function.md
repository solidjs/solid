---
"solid-js": patch
"@solidjs/web": patch
"@solidjs/compiler": patch
"@solidjs/babel-plugin": patch
---

Hydratable server templates compile their dynamic holes into one function instead of a closure per hole. When every hole of a template is an attribute or text expression, the compilers emit `ssrHoles(...)`, and a closure is only created for a hole that waits on async data.
