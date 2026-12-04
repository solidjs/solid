---
"@solidjs/web": patch
---

Keep a `<Loading>` fallback on the page when its content fails after the shell is sent and no server `<Errored>` drew a fallback at that position (for example `<Errored><b><Loading>…</Loading></b></Errored>`). The server used to swap in a blank there until the client hydrated. Now the fallback stays until the client renders the `<Errored>` fallback over it.
