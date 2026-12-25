---
"@solidjs/signals": patch
---

A memo that reads a request and an optimistic value now shows the optimistic value while another change waits on that request; it used to keep the old one when it read the request first. Content written as a function in a template that reads both also shows the request's new answer as soon as it lands, instead of when the optimistic update ends.
