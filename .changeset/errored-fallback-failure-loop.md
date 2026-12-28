---
"solid-js": patch
---

When an `<Errored>` fallback fails while the server draws it for a failed `<Loading>`, the failure now goes to the next `<Errored>` up, or to the client if there is none. If the fallback returned a function or a nested `<Errored>`, the failure used to go back to the same `<Loading>`, which rendered the fallback again and again. A function returned by the fallback also now reads context from around the `<Errored>`, not from inside its content.
