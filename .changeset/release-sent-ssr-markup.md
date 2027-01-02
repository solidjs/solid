---
"@solidjs/web": patch
"solid-js": patch
---

A streamed page frees its shell and the content of each settled `<Loading>` once they are sent, instead of keeping them until the last section arrives. Markup inside an `<Errored>` is still kept.
