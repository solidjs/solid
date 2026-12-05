---
"@solidjs/web": patch
---

`renderToStream` now inserts the content of a root hole as written. It was passed to `String.prototype.replace` as a replacement string, so `` $` ``, `$&`, `$'` and `$$` in rendered text were expanded instead of output (#5275).
