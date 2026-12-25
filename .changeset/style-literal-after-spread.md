---
"@solidjs/babel-plugin": patch
"@solidjs/compiler": patch
---

A literal written after a spread in a `style` object overrides the spread in client-rendered elements. `style={{ ...props.style, color: "red" }}` showed the color from `props.style`, while the server rendered red.
