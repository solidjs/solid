---
"@solidjs/web": patch
---

In dev, `hydrate()` warns at hydration end when the page has server-rendered elements but nothing was hydratable: no hydration keys in the markup and no key ever asked for by the client. That is what a build without `solid({ ssr: true })` produces, and it used to fail silently.
