---
"solid-js": patch
"@solidjs/web": patch
---

Fail a streamed fragment whose content rejects after the shell with a falsy reason (`reject()`, `null`, `0`, `""`, `false`, `NaN`) the way an `Error` does: the `<Loading>` fallback stays until the client renders the enclosing `<Errored>` fallback, a bare `<Loading>{read()}</Loading>` child no longer leaves the response open, and hydration draws a server-drawn error fallback once.
