---
"@solidjs/babel-plugin": patch
"@solidjs/compiler": patch
---

Static `textContent`, `innerHTML`, `innerText`, `prop:*`, `<select value>` and `<option value>` strings no longer show raw entities such as `&amp;`, fail to build on a line break, or leave the matching option unselected in server-rendered HTML.
