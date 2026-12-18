---
"@solidjs/web": patch
---

fix(web): stop adding the entry `Link: rel=preload` response header (#5417)

The header added in 2.0.5 (#5230) only helped where a CDN turns response `Link` headers into 103 Early Hints, and `as=script` made Chrome compile the entry on the main thread on every load (about 2 ms on a small app). Apps that want Early Hints can set their own `Link` header; values the app or host sets are still kept.
