---
"solid-js": patch
"@solidjs/signals": patch
---

`createTrackedEffect` and `onSettled` no longer take a hydration id, on the client or the server. They are leaves the server never runs and that serialize nothing, so a primitive can call them after an `isServer` early return without shifting later hydration ids. Signals created inside a tracked-effect body are left out of deferred hydration's signal naming. Hydration keys after these calls shift by one slot on both sides.
