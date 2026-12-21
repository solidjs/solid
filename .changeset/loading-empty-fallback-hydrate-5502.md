---
"@solidjs/web": patch
---

Hydration now claims streamed text from a `<Loading>` whose fallback renders nothing, so the text shows once and later updates replace it in place.
