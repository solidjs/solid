---
"@solidjs/web": patch
---

`pipe()` now tears the render down when a Node writable emits `close` before the render finishes. A destroyed Node writable does not throw on `write`, so a client that disconnected used to leave the render running to the end unless the host passed a `signal`. `SSR_STREAM_ABANDONED` is now an `info` finding: it is still recorded for devtools and metrics, but a client disconnecting no longer prints a console warning in dev.
