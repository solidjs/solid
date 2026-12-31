---
"@solidjs/web": patch
---

`onHead` is now called when the page's content contains the text `</head>`, e.g. in a JSON script, and the head tags are no longer written into that content. A render counts as a document only when its output starts with `<html><head>` or `<head>`, after an optional doctype and comments.
