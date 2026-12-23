---
"@solidjs/web": minor
---

New experimental entry `@solidjs/web/frames/on-demand` with `installServerComponentsOnDemand()`: a client entry calls it in place of `installServerComponents()`, so a page that never shows a server component no longer downloads the frames client (#5528). On a document that already renders a server component it imports and installs the client and returns a promise to `await` before `hydrate()`; otherwise the import starts at the first server component reference streamed in later, or the first server function response that carries a frame stream. `installServerComponents()` now returns the response handler it installs, and `frameTransformDirectResult`'s `tierUrls` takes a `client` key: the frames client chunk, preloaded with the document's first server component.
