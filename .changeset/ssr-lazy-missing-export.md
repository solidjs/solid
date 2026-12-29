---
"solid-js": patch
---

Server `lazy()` renders nothing when its loaded module lacks the `default` (or named) export, as on the client, instead of re-throwing `NotReadyError` until `<Loading>` discovery gives up after 10,001 passes
