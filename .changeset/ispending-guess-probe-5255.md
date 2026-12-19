---
"@solidjs/signals": patch
---

A tracked `isPending()` probe of an optimistic value now reads `true` while the request for a changed input is out under a guess (#5255). The new question re-runs only the readers whose last pass probed that value inside `isPending()`. The screen stays held, `latest()`-only readers keep their existing work, and a bare `refresh()` stays quiet.
