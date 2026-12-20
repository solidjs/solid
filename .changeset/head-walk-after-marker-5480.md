---
"@solidjs/web": patch
"@solidjs/compiler": patch
"@solidjs/babel-plugin": patch
---

Hydrating a whole document no longer crashes when a browser extension (such as Dark Reader) adds nodes to the front of `<head>` before hydration. The server marks where the shell's head children start, and the client's head walk starts there. The `useHead` charset/base prelude also sits ahead of the marker.
