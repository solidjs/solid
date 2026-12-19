---
"@solidjs/web": patch
---

Fill the `<Loading>` boundaries that settle before the shell in one pass over the page, not one pass per boundary. A 600 KB page with 100 of them renders in about 5 ms, down from 27 ms.
