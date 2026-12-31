---
"@solidjs/web": patch
---

Tear down `renderToStream` when the first render pass throws so pending `<Loading>` boundaries cannot crash the server after the caller catches the error.
