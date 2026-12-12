---
"@solidjs/web": patch
"solid-js": patch
---

Fix dev hydration ending in a pending streamed boundary's cleanup (the boundary is removed before its fragment arrives): `clientOnly` stayed on its fallback, `onHydrationEnd` callbacks registered after it were lost, and a parked container trace backlog or a Fast Refresh swap deferred to hydration's end threw `REACTIVE_WRITE_IN_OWNED_SCOPE`.
