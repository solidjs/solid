---
"@solidjs/web": patch
---

Send `live` and `broadcast` requests with `cache: "no-store"`. A live answer is never cacheable, and without it Firefox held a second tab's request to the same address for about 20 seconds while the first tab's connection was open.
