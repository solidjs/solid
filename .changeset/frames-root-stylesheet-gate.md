---
"@solidjs/web": patch
---

Frames: a server component's root-level stylesheets (registered with `useHead` or as a module's CSS before its first flush) are now inserted into the head when the component mounts from a frame stream, such as on client navigation, and the root content waits for them before it shows, as a `<Loading>` segment's content already does (#5282).
