---
"@solidjs/web": patch
---

Frames: a server component whose async read rejects before the first flush, with no server `<Loading>` or `<Errored>` around it, now answers the frame's `:error` record instead of a bare `:complete` (#5283). `serverComponentResponse` now resolves its `Response` at the shell, as `createSSRResponse` does, so that failure also marks the response `no-store`. It returns `Promise<Response>` (experimental API); responses made through `frameTransformResult` are unaffected.
