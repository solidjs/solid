---
"@solidjs/web": patch
---

`renderToStream` fills in the pending values read outside a `<Loading>` in one pass over the page, instead of copying the whole page once per value. A large page with many such reads renders faster.
