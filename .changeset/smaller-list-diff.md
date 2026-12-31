---
"@solidjs/signals": patch
"@solidjs/web": patch
---

`<For>` ships less code: one short walk replaces the separate list diffs that paired rows and placed their nodes, which saves about 1.2 kB brotli in an app with a list. A list now leaves a node that other code moved out of it where it is for as long as the list keeps that node in order.
