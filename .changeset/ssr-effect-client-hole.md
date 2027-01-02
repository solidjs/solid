---
"solid-js": patch
---

Treat bare `ssrSource: "client"` reads inside a plain `createEffect` compute as pending during SSR instead of throwing `ASYNC_OUTSIDE_LOADING_BOUNDARY` outside `<Loading>`
