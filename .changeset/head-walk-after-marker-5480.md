---
"@solidjs/web": patch
"@solidjs/compiler": patch
"@solidjs/babel-plugin": patch
---

Hydrating a whole document no longer crashes when a browser extension (such as Dark Reader) adds nodes to the front of `<head>` before hydration. The server marks where the shell's head children start, and the client's head walk starts there. This also covers the `useHead` charset/base prelude, so hydrate no longer moves those tags.
